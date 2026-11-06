import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { ShowcaseCardDto } from './dto/showcase.dto';

/** Больше — это уже каталог, а не витрина на главной */
const MAX_CARDS = 50;

/** Что видит посетитель главной: без служебных полей */
const PUBLIC_SELECT = {
  id: true,
  fullName: true,
  photoUrl: true,
  subjects: true,
  headline: true,
  description: true,
} satisfies Prisma.ShowcaseTeacherSelect;

/**
 * Витрина преподавателей на главной странице. Карточки ведёт руководитель:
 * добавляет, правит, скрывает и расставляет по порядку.
 */
@Injectable()
export class ShowcaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadOwnershipService,
  ) {}

  /** Опубликованные карточки — для главной */
  listPublic() {
    return this.prisma.showcaseTeacher.findMany({
      where: { isPublished: true },
      select: PUBLIC_SELECT,
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      take: MAX_CARDS,
    });
  }

  /** Все карточки, включая скрытые — для кабинета руководителя */
  listAll() {
    return this.prisma.showcaseTeacher.findMany({
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async create(adminUserId: string, dto: ShowcaseCardDto) {
    if ((await this.prisma.showcaseTeacher.count()) >= MAX_CARDS) {
      throw new BadRequestException(
        `На витрине уже ${MAX_CARDS} карточек — удалите лишние`,
      );
    }
    await this.uploads.assertOwned(adminUserId, [dto.photoUrl]);
    const last = await this.prisma.showcaseTeacher.aggregate({
      _max: { position: true },
    });
    return this.prisma.showcaseTeacher.create({
      data: {
        ...this.fields(dto),
        isPublished: dto.isPublished ?? true,
        position: (last._max.position ?? -1) + 1,
      },
    });
  }

  async update(adminUserId: string, id: string, dto: ShowcaseCardDto) {
    const card = await this.prisma.showcaseTeacher.findUnique({
      where: { id },
    });
    if (!card) throw new NotFoundException('Карточка не найдена');
    // Новое фото — только своё; прежнее могло быть загружено другим руководителем
    if (dto.photoUrl && dto.photoUrl !== card.photoUrl) {
      await this.uploads.assertOwned(adminUserId, [dto.photoUrl]);
    }
    return this.prisma.showcaseTeacher.update({
      where: { id },
      data: {
        ...this.fields(dto),
        ...(dto.isPublished !== undefined && { isPublished: dto.isPublished }),
      },
    });
  }

  async remove(id: string) {
    const { count } = await this.prisma.showcaseTeacher.deleteMany({
      where: { id },
    });
    if (!count) throw new NotFoundException('Карточка не найдена');
    return { ok: true };
  }

  /** Новый порядок: передаётся полный список id сверху вниз */
  async reorder(ids: string[]) {
    const existing = await this.prisma.showcaseTeacher.findMany({
      select: { id: true },
    });
    const known = new Set(existing.map((c) => c.id));
    if (ids.length !== known.size || ids.some((id) => !known.has(id))) {
      throw new BadRequestException(
        'Список карточек изменился — обновите страницу',
      );
    }
    await this.prisma.$transaction(
      ids.map((id, position) =>
        this.prisma.showcaseTeacher.update({
          where: { id },
          data: { position },
        }),
      ),
    );
    return { ok: true };
  }

  private fields(dto: ShowcaseCardDto) {
    return {
      fullName: dto.fullName,
      photoUrl: dto.photoUrl ?? null,
      subjects: dto.subjects,
      headline: dto.headline || null,
      description: dto.description,
    };
  }
}
