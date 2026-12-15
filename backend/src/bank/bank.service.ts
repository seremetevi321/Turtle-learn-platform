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
import { BankListQueryDto, BankTaskDto } from './dto/bank-task.dto';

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

  async list(userId: string, query: BankListQueryDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    this.assertExam(query.examCode);
    const q = query.q?.trim();
    const where: Prisma.BankTaskWhereInput = {
      ...this.visibleWhere(teacherId, query.scope),
      examCode: query.examCode,
      number: query.number,
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { condition: { contains: q, mode: 'insensitive' } },
                  { topic: { contains: q, mode: 'insensitive' } },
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
  async counts(userId: string, examCode: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    this.assertExam(examCode);
    const [rows, builtin] = await Promise.all([
      this.prisma.bankTask.groupBy({
        by: ['number', 'ownerTeacherId'],
        where: { ...this.visibleWhere(teacherId), examCode },
        _count: { _all: true },
      }),
      this.prisma.bankTask.groupBy({
        by: ['number'],
        where: { ...this.visibleWhere(teacherId, 'builtin'), examCode },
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
    });
    if (!task) throw new NotFoundException('Задание не найдено');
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
    const updated = await this.prisma.bankTask.update({
      where: { id },
      data: {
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
    await this.editable(userId, id);
    await this.prisma.bankTask.update({
      where: { id },
      data: { archivedAt: new Date() },
    });
    return { ok: true };
  }
}
