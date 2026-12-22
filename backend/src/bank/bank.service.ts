import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { AccessService } from '../common/access.service';
import { EXAMS, examNumber, findExam } from './exams';
import { answerError, formulaError, fingerprints } from './task-validation';
import {
  BankListQueryDto,
  BankTaskDto,
  CollectionActionDto,
} from './dto/bank-task.dto';

export type BankScope = 'all' | 'base' | 'own' | 'builtin';

const PAGE = 30;

/**
 * Банк заданий: базовый (общий для всех преподавателей) и личный у каждого.
 *
 * Базовый банк пополняет только руководитель (см. AccessService.isAdmin).
 * Личные задания видит только автор.
 */
@Injectable()
export class BankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly uploads: UploadOwnershipService,
    private readonly access: AccessService,
  ) {}

  exams() {
    return EXAMS;
  }

  /** Базовый банк пополняет руководитель */
  isBankAdmin(userId: string): Promise<boolean> {
    return this.access.isAdmin(userId);
  }

  /** Условие «задание видно этому преподавателю» */
  visibleWhere(teacherId: string, scope: BankScope = 'all') {
    const owner: Prisma.BankTaskWhereInput =
      scope === 'builtin'
        ? { ownerTeacherId: null, id: { startsWith: 'tlmath27-' } }
        : scope === 'base'
          ? { ownerTeacherId: null }
          : scope === 'own'
            ? { ownerTeacherId: teacherId }
            : { OR: [{ ownerTeacherId: null }, { ownerTeacherId: teacherId }] };
    return { archivedAt: null, ...owner } satisfies Prisma.BankTaskWhereInput;
  }

  assertExam(examCode: string, number?: number) {
    const exam = findExam(examCode);
    if (!exam) throw new BadRequestException('Неизвестный экзамен');
    if (number !== undefined && !examNumber(examCode, number)) {
      throw new BadRequestException(
        `В банке «${exam.title}» нет задания №${number} с кратким ответом`,
      );
    }
    return exam;
  }

  async me(userId: string) {
    return { isBankAdmin: await this.isBankAdmin(userId) };
  }

  async collections(userId: string) {
    const authorId = await this.profiles.getTeacherProfileId(userId);
    const admin = await this.isBankAdmin(userId);
    const rows = await this.prisma.bankCollection.findMany({
      where: {
        OR: [
          { authorId },
          { state: 'SHARED' },
          ...(admin ? [{ state: 'REVIEW' as const }] : []),
        ],
      },
      include: {
        author: { select: { fullName: true } },
        _count: { select: { tasks: { where: { archivedAt: null } } } },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
    const counts = await this.prisma.bankTask.groupBy({
      by: ['collectionId', 'examCode'],
      where: { archivedAt: null, collectionId: { in: rows.map((r) => r.id) } },
    });
    const exams = new Map<string, string[]>();
    for (const row of counts) {
      if (row.collectionId)
        exams.set(row.collectionId, [
          ...(exams.get(row.collectionId) ?? []),
          row.examCode,
        ]);
    }
    return rows.map(({ authorId: id, ...row }) => ({
      ...row,
      own: id === authorId,
      exams: exams.get(row.id) ?? [],
    }));
  }

  async action(userId: string, id: string, dto: CollectionActionDto) {
    const authorId = await this.profiles.getTeacherProfileId(userId);
    const admin = await this.isBankAdmin(userId);
    const { action } = dto;
    return this.prisma.$transaction(async (tx) => {
      const collection = await tx.bankCollection.findUnique({ where: { id } });
      if (!collection || collection.state === 'ARCHIVED')
        throw new NotFoundException('Сборник не найден');
      const own = collection.authorId === authorId;
      const review = collection.state === 'REVIEW';
      const shared = collection.state === 'SHARED';
      const permitted =
        action === 'archive'
          ? shared
            ? admin
            : own
          : action === 'submit'
            ? own && !review && !shared
            : action === 'withdraw'
              ? own && review
              : admin && review;
      if (!permitted)
        throw new ForbiddenException('Действие недоступно для этого сборника');
      if (action === 'reject' && !dto.note?.trim())
        throw new BadRequestException('Укажите, что нужно исправить');
      const state = (
        {
          submit: 'REVIEW',
          withdraw: 'PRIVATE',
          approve: 'SHARED',
          reject: 'REJECTED',
          archive: 'ARCHIVED',
        } as const
      )[action];
      const changed = await tx.bankCollection.updateMany({
        where: { id, state: collection.state, updatedAt: collection.updatedAt },
        data: { state, note: action === 'reject' ? dto.note!.trim() : null },
      });
      if (!changed.count)
        throw new BadRequestException('Сборник изменился. Обновите страницу');
      const where = { collectionId: id, archivedAt: null };
      if (action === 'approve' || action === 'submit') {
        if (!(await tx.bankTask.count({ where })))
          throw new BadRequestException('В сборнике нет заданий');
      }
      if (action === 'approve')
        await tx.bankTask.updateMany({ where, data: { ownerTeacherId: null } });
      if (action === 'archive')
        await tx.bankTask.updateMany({
          where,
          data: { archivedAt: new Date() },
        });
      return { state };
    });
  }

  async suggest(userId: string, id: string) {
    const authorId = await this.profiles.getTeacherProfileId(userId);
    return this.prisma.$transaction(async (tx) => {
      const task = await tx.bankTask.findFirst({
        where: {
          id,
          archivedAt: null,
          ownerTeacherId: authorId,
          collectionId: null,
        },
      });
      if (!task) throw new NotFoundException('Личное задание не найдено');
      const created = await tx.bankCollection.create({
        data: {
          authorId,
          title:
            task.topic ||
            task.condition.slice(0, 80) ||
            'Задание №' + task.number,
          state: 'REVIEW',
        },
      });
      const r = await tx.bankTask.updateMany({
        where: { id, collectionId: null, updatedAt: task.updatedAt },
        data: { collectionId: created.id },
      });
      if (!r.count) throw new BadRequestException('Задание изменилось');
      return { id: created.id };
    });
  }

  private metadata(dto: BankTaskDto) {
    const issue =
      answerError(dto.answer, dto.answerType) ||
      formulaError(dto.condition, dto.solution, dto.hint);
    if (issue) throw new BadRequestException(issue);
    return {
      subtopic: dto.subtopic?.trim() || null,
      year: dto.year ?? null,
      page: dto.page?.trim() || null,
      bookNumber: dto.bookNumber?.trim() || null,
      hint: dto.hint?.trim() || null,
      tags: dto.tags ?? [],
      difficulty: dto.difficulty || null,
      prototype:
        dto.prototype === undefined ? undefined : dto.prototype?.trim() || null,
      ...fingerprints(dto.examCode, dto.number, dto.condition, [
        ...(dto.images ?? []),
        ...(dto.attachments ?? []),
      ]),
    };
  }

  async list(userId: string, query: BankListQueryDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    this.assertExam(query.examCode);
    const q = query.q?.trim();
    const review = query.collectionId && (await this.isBankAdmin(userId));
    const where: Prisma.BankTaskWhereInput = {
      ...(review
        ? {
            archivedAt: null,
            OR: [
              this.visibleWhere(teacherId, query.scope),
              { collection: { state: 'REVIEW' } },
            ],
          }
        : this.visibleWhere(teacherId, query.scope)),
      collectionId: query.collectionId,
      difficulty: query.difficulty,
      examCode: query.examCode,
      number: query.number,
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { condition: { contains: q, mode: 'insensitive' } },
                  { topic: { contains: q, mode: 'insensitive' } },
                  ...['subtopic', 'bookNumber', 'prototype', 'externalId'].map(
                    (key) => ({ [key]: { contains: q, mode: 'insensitive' } }),
                  ),
                  { tags: { has: q.toLowerCase() } },
                  {
                    collection: { title: { contains: q, mode: 'insensitive' } },
                  },
                  {
                    collection: {
                      author: {
                        fullName: { contains: q, mode: 'insensitive' },
                      },
                    },
                  },
                  { source: { contains: q, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.bankTask.findMany({
        where,
        orderBy: [{ number: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: query.skip ?? 0,
        include: {
          collection: {
            select: {
              title: true,
              state: true,
              author: { select: { fullName: true } },
            },
          },
        },
        take: PAGE,
      }),
      this.prisma.bankTask.count({ where }),
    ]);
    return {
      items: items.map((t) => ({ ...t, own: t.ownerTeacherId === teacherId })),
      total,
      pageSize: PAGE,
    };
  }

  /** Сколько заданий по каждому номеру: в базовом банке и своих */
  async counts(userId: string, examCode: string, collectionId?: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    this.assertExam(examCode);
    const [rows, builtin] = await Promise.all([
      this.prisma.bankTask.groupBy({
        by: ['number', 'ownerTeacherId'],
        where: { ...this.visibleWhere(teacherId), examCode, collectionId },
        _count: { _all: true },
      }),
      this.prisma.bankTask.groupBy({
        by: ['number'],
        where: {
          ...this.visibleWhere(teacherId, 'builtin'),
          examCode,
          collectionId,
        },
        _count: { _all: true },
      }),
    ]);
    const builtByNumber = new Map(
      builtin.map((r) => [r.number, r._count._all]),
    );
    const byNumber = new Map<number, { base: number; own: number }>();
    for (const row of rows) {
      const entry = byNumber.get(row.number) ?? { base: 0, own: 0 };
      if (row.ownerTeacherId === null) entry.base += row._count._all;
      else entry.own += row._count._all;
      byNumber.set(row.number, entry);
    }
    return [...byNumber.entries()].map(([number, c]) => ({
      number,
      ...c,
      builtin: builtByNumber.get(number) ?? 0,
    }));
  }

  async create(userId: string, dto: BankTaskDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    this.assertExam(dto.examCode, dto.number);
    const toBase = dto.target === 'base';
    if (toBase && !(await this.isBankAdmin(userId))) {
      throw new ForbiddenException(
        'Пополнять базовый банк могут только его администраторы',
      );
    }
    await this.uploads.assertOwned(userId, [
      ...(dto.images ?? []),
      ...(dto.attachments ?? []),
    ]);
    const task = await this.prisma.bankTask.create({
      data: {
        ownerTeacherId: toBase ? null : teacherId,
        ...this.metadata(dto),
        examCode: dto.examCode,
        number: dto.number,
        topic: dto.topic || null,
        condition: dto.condition,
        images: dto.images ?? [],
        attachments: dto.attachments ?? [],
        answer: dto.answer,
        answerType: dto.answerType,
        solution: dto.solution || null,
        source: dto.source || null,
      },
    });
    return { ...task, own: !toBase };
  }

  /** Задание, которое этот пользователь может менять: своё или базовое (для админа) */
  private async editable(userId: string, id: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const task = await this.prisma.bankTask.findFirst({
      where: { id, archivedAt: null },
      include: { collection: { select: { state: true } } },
    });
    if (!task) throw new NotFoundException('Задание не найдено');
    if (task.collection?.state === 'REVIEW')
      throw new BadRequestException(
        'Отзовите сборник с проверки перед изменением',
      );
    if (task.ownerTeacherId === teacherId) return { task, teacherId };
    if (task.ownerTeacherId === null && (await this.isBankAdmin(userId))) {
      return { task, teacherId };
    }
    throw new ForbiddenException('Менять можно только свои задания');
  }

  async update(userId: string, id: string, dto: BankTaskDto) {
    const { task, teacherId } = await this.editable(userId, id);
    this.assertExam(dto.examCode, dto.number);
    // Проверяем только новые файлы: старые уже прошли проверку при создании
    // (а у импортированных базовых владелец — тот, кто импортировал)
    const known = new Set([...task.images, ...task.attachments]);
    await this.uploads.assertOwned(
      userId,
      [...(dto.images ?? []), ...(dto.attachments ?? [])].filter(
        (u) => !known.has(u),
      ),
    );
    if (
      task.blockKey &&
      (dto.examCode !== task.examCode || dto.number !== task.number)
    )
      throw new BadRequestException('Номер в общем блоке менять нельзя');
    const updated = await this.prisma.bankTask.update({
      where: {
        id,
        updatedAt: task.updatedAt,
        collectionId: task.collectionId,
        OR: [
          { collectionId: null },
          { collection: { state: { not: 'REVIEW' } } },
        ],
      },
      data: {
        ...this.metadata(dto),
        examCode: dto.examCode,
        number: dto.number,
        topic: dto.topic || null,
        condition: dto.condition,
        // Сгенерированный чертёж относится только к исходному условию.
        diagram: task.condition === dto.condition ? undefined : Prisma.DbNull,
        images: dto.images ?? [],
        attachments: dto.attachments ?? [],
        answer: dto.answer,
        answerType: dto.answerType,
        solution: dto.solution || null,
        source: dto.source || null,
      },
    });
    return { ...updated, own: updated.ownerTeacherId === teacherId };
  }

  /**
   * Удаление — мягкое: задание уже могло попасть в тренировки, и у ученика
   * не должно пропасть условие из сданной работы.
   */
  async remove(userId: string, id: string) {
    const { task } = await this.editable(userId, id);
    await this.prisma.bankTask.update({
      where: {
        id,
        updatedAt: task.updatedAt,
        collectionId: task.collectionId,
        OR: [
          { collectionId: null },
          { collection: { state: { not: 'REVIEW' } } },
        ],
      },
      data: { archivedAt: new Date() },
    });
    return { ok: true };
  }
}
