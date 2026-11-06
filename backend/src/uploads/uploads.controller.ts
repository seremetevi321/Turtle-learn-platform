import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { existsSync, mkdirSync } from 'fs';
import { open, unlink } from 'fs/promises';
import { diskStorage } from 'multer';
import { extname, join, resolve, sep } from 'path';
import { randomUUID } from 'crypto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';
import { verifyUploadSignature } from './signed-url';
import { SIGNATURE_BYTES, matchesSignature } from './file-signature';
import { ALLOWED, UPLOAD_DIR } from './upload-files';

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 МБ — разумный лимит для конспектов/сканов/pdf
/** Видео-разбор на час в нормальном качестве весит сотни мегабайт */
const MAX_VIDEO_SIZE = 500 * 1024 * 1024;
const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.m4v']);

/** Хранилище multer: имя придумывает сервер, тип — из белого списка */
function storage(accept: (ext: string) => boolean, message: string) {
  return diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, callback) => {
      const ext = extname(file.originalname).toLowerCase();
      if (!ALLOWED[ext] || !accept(ext)) {
        return callback(new BadRequestException(message), '');
      }
      callback(null, `${Date.now()}-${randomUUID()}${ext}`);
    },
  });
}

/** Первые байты сохранённого файла — для сверки содержимого с расширением */
async function readHead(path: string): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(SIGNATURE_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, SIGNATURE_BYTES, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

// Каталог создаём заранее: multer сам его не создаёт, и первая загрузка падала бы
if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

@Controller('uploads')
export class UploadsController {
  constructor(private readonly prisma: PrismaService) {}

  // RolesGuard — чтобы неподтверждённый или уволенный преподаватель не загружал файлы
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.TEACHER, Role.STUDENT, Role.PARENT, Role.ADMIN)
  // 30 файлов в минуту — с запасом для живой работы, но не для забивания диска
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: storage(() => true, 'Недопустимый тип файла'),
      limits: { fileSize: MAX_FILE_SIZE, files: 1 },
    }),
  )
  upload(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.record(file, user);
  }

  /**
   * Видео-разборы: отдельный маршрут с большим лимитом размера и только
   * для видеоформатов — чтобы общий лимит 20 МБ не раздувать для всех файлов.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.TEACHER)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('video')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: storage(
        (ext) => VIDEO_EXTENSIONS.has(ext),
        'Загрузите видео в формате MP4, MOV или WEBM',
      ),
      limits: { fileSize: MAX_VIDEO_SIZE, files: 1 },
    }),
  )
  uploadVideo(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.record(file, user);
  }

  /** Владелец файла: прикрепить его к работе или сообщению сможет только он */
  private async record(
    file: Express.Multer.File | undefined,
    user: JwtPayload,
  ) {
    if (!file) {
      throw new BadRequestException('Файл не передан');
    }
    const ext = extname(file.filename);
    if (!matchesSignature(ext, await readHead(file.path))) {
      await unlink(file.path).catch(() => undefined);
      throw new BadRequestException(
        `Файл «${file.originalname.slice(0, 80)}» повреждён или это не ${ext.slice(1).toUpperCase()}`,
      );
    }
    await this.prisma.upload.create({
      data: {
        name: file.filename,
        uploaderUserId: user.sub,
        originalName: file.originalname.slice(0, 255),
        size: file.size,
      },
    });
    // Возвращаем чистый путь — подпись к нему добавит SignedUploadsInterceptor
    return {
      url: `/uploads/${file.filename}`,
      originalName: file.originalname,
    };
  }

  /**
   * Выдача файла по подписанной ссылке. Без валидной свежей подписи — 403,
   * даже если имя файла известно.
   */
  @SkipThrottle()
  @Get(':name')
  download(
    @Param('name') name: string,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Res() res: Response,
  ) {
    if (!verifyUploadSignature(name, exp, sig)) {
      throw new ForbiddenException(
        'Ссылка на файл устарела — обновите страницу',
      );
    }

    const ext = extname(name).toLowerCase();
    const mime = ALLOWED[ext];
    if (!mime) throw new NotFoundException('Файл не найден');

    // Имя уже проверено регуляркой, но путь всё равно сверяем с каталогом:
    // защита от обхода каталога не должна держаться на одной регулярке
    const filePath = resolve(join(UPLOAD_DIR, name));
    if (!filePath.startsWith(UPLOAD_DIR + sep) || !existsSync(filePath)) {
      throw new NotFoundException('Файл не найден');
    }

    res.setHeader('Content-Type', mime);
    // Ссылка подписана на часы вперёд — кэшировать у себя можно, у прокси нельзя
    res.setHeader('Cache-Control', 'private, max-age=3600');
    // Картинки и pdf открываются во вкладке, остальное скачивается
    const inline =
      mime.startsWith('image/') ||
      mime === 'application/pdf' ||
      mime.startsWith('audio/') ||
      mime.startsWith('video/');
    res.setHeader('Content-Disposition', inline ? 'inline' : 'attachment');
    res.sendFile(filePath);
  }
}
