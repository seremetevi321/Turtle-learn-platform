import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const UPLOAD_PREFIX = '/uploads/';

/**
 * Проверка «этот файл загрузили вы».
 *
 * Все сценарии платформы прикрепляют только что загруженный файл: условие
 * ДЗ, решение, вложение в чат, материал в библиотеку. Поэтому правило простое
 * и строгое — прикрепить можно только свой файл. Без него ушедший ученик,
 * помнящий имя файла из старой ссылки, мог бы вложить его в новую работу
 * и снова получить подписанную ссылку на скачивание.
 */
@Injectable()
export class UploadOwnershipService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Принимает пути вида /uploads/<имя> (подпись к этому моменту уже срезана).
   * Внешние ссылки (например, видео с хостинга) пропускает — их проверяют DTO.
   */
  async assertOwned(userId: string, urls: (string | null | undefined)[]) {
    const names = [
      ...new Set(
        urls
          .filter(
            (u): u is string =>
              typeof u === 'string' && u.startsWith(UPLOAD_PREFIX),
          )
          .map((u) => u.slice(UPLOAD_PREFIX.length)),
      ),
    ];
    if (names.length === 0) return;

    const owned = await this.prisma.upload.count({
      where: { name: { in: names }, uploaderUserId: userId },
    });
    if (owned !== names.length) {
      throw new BadRequestException(
        'Прикрепить можно только файл, который вы загрузили сами — загрузите его заново',
      );
    }
  }
}
