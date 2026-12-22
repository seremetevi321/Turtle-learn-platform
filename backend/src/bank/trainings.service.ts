import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  HomeworkStatus,
  Prisma,
  SpecialWorkStatus,
  TrainingStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { outstanding, candidatesFor, type Candidate } from './candidates';
import { prototypesForLevel } from './math/catalog';
import { BankService } from './bank.service';
import { readSnapshot, snapshotTask, studentSnapshot } from './task-snapshot';
import { checkAnswer } from './answer-check';
import { examNumber, findExam } from './exams';
import {
  CreateTrainingDto,
  MAX_TRAINING_ITEMS,
  BankSelectionDto,
  PickTasksDto,
  SaveAnswersDto,
} from './dto/training.dto';

/** Что ученик видит в задании до сдачи — без ответа и решения */
const STUDENT_TASK_SELECT = {
  id: true,
  examCode: true,
  number: true,
  topic: true,
  condition: true,
  diagram: true,
  images: true,
  attachments: true,
  answerType: true,
} satisfies Prisma.BankTaskSelect;

/**
 * Время транзакции с запасом на медленный диск при массовой сдаче.
 */
const SUBMIT_TX_OPTIONS = { timeout: 20_000, maxWait: 5_000 };

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

@Injectable()
export class TrainingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly bank: BankService,
  ) {}

  async repeatPlan(userId: string, dto: BankSelectionDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    if (!dto.linkId) throw new BadRequestException('Выберите ученика');
    await this.profiles.assertLinkParticipant(dto.linkId, teacherId);
    this.bank.assertExam(dto.examCode);
    if (
      dto.level &&
      (dto.scope !== 'builtin' ||
        !prototypesForLevel(dto.examCode, dto.level).length)
    )
      throw new BadRequestException('Недоступный уровень');
    return outstanding(this.prisma, teacherId, dto.linkId, dto);
  }

  /**
   * Подбор заданий по плану «номер × количество».
   *
   * Сначала возвращаем ошибки, затем новые задачи и самые давние повторы.
   */
  async pick(userId: string, dto: PickTasksDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    // Ученик необязателен: вариант пробника можно собрать «вообще»,
    // тогда подбор просто не учитывает, что кто-то уже решал
    const link = dto.linkId
      ? await this.profiles.assertLinkParticipant(dto.linkId, teacherId)
      : null;
    this.bank.assertExam(dto.examCode);
    const total = dto.plan.reduce((sum, p) => sum + p.count, 0);
    if (total > MAX_TRAINING_ITEMS) {
      throw new BadRequestException(
        `В одной тренировке — не больше ${MAX_TRAINING_ITEMS} заданий`,
      );
    }

    const numbers = [...new Set(dto.plan.map((p) => p.number))];
    numbers.forEach((n) => this.bank.assertExam(dto.examCode, n));
    const exclude = new Set(dto.exclude ?? []);

    if (
      dto.level &&
      (dto.scope !== 'builtin' ||
        !prototypesForLevel(dto.examCode, dto.level).length)
    )
      throw new BadRequestException('Уровень доступен для встроенных заданий');
    const visible = {
      ...(dto.level
        ? { prototype: { in: prototypesForLevel(dto.examCode, dto.level) } }
        : {}),
      ...this.bank.visibleWhere(teacherId, dto.scope),
      examCode: dto.examCode,
      number: { in: numbers },
      collectionId: dto.collectionId,
    };
    const practical =
      dto.examCode === 'OGE_MATH' &&
      [1, 2, 3, 4, 5].every((n) =>
        dto.plan.some((p) => p.number === n && p.count === 1),
      );
    const candidates = await candidatesFor(
      this.prisma,
      teacherId,
      link?.id ?? null,
      dto,
      practical,
    );
    const excluded = dto.exclude?.length
      ? await this.prisma.bankTask.findMany({
          where: { AND: [visible, { id: { in: dto.exclude } }] },
          select: { prototype: true, number: true },
        })
      : [];
    const grouped = new Map<number, Candidate[]>();
    const sets = new Map<string, Candidate[]>();
    for (const t of candidates) {
      if (!grouped.has(t.number)) grouped.set(t.number, []);
      grouped.get(t.number)!.push(t);
      if (t.block) {
        if (!sets.has(t.block)) sets.set(t.block, []);
        sets.get(t.block)!.push(t);
      }
    }
    const picked: Candidate[] = [];
    if (practical) {
      const score = (a: Candidate[]) =>
        a.some((t) => t.pending) ? 2 : a.some((t) => t.mistake) ? 0 : 1;
      const age = (a: Candidate[]) =>
        Math.max(...a.map((t) => t.last?.getTime() ?? 0));
      const block = shuffle([...sets.values()])
        .filter(
          (a) => a.length === 5 && new Set(a.map((t) => t.number)).size === 5,
        )
        .sort((a, b) => score(a) - score(b) || age(a) - age(b))[0];
      if (block) picked.push(...block.sort((a, b) => a.number - b.number));
      else if (sets.size || dto.scope === 'builtin')
        throw new BadRequestException(
          'Нет полного блока №1–5. Попробуйте выбрать другой источник.',
        );
    }
    const groupedPractice = picked.length === 5;
    const shortage: { number: number; requested: number; found: number }[] = [];
    for (const entry of dto.plan) {
      if (groupedPractice && entry.number <= 5) continue;
      const group = grouped.get(entry.number) ?? [];
      const pool = shuffle(group.filter((t) => !exclude.has(t.id))).sort(
        (a, b) =>
          Number(a.pending) - Number(b.pending) ||
          (a.last?.getTime() ?? 0) - (b.last?.getTime() ?? 0),
      );
      // Сначала ошибки. Затем новая задача,
      // прототипа которой ещё нет в подборке; затем любая новая для него;
      // затем уже встречавшиеся. Пять аналогов одной задачи с другими
      // числами — это не пять разных заданий.
      const usedPrototypes = new Set(
        excluded
          .filter((t) => t.number === entry.number)
          .map((t) => t.prototype)
          .filter((p): p is string => Boolean(p)),
      );
      const chosen: Candidate[] = [];
      const passes: ((t: Candidate) => boolean)[] = [
        (t) => t.mistake,
        (t) => !t.last && !(t.prototype && usedPrototypes.has(t.prototype)),
        (t) => !t.last,
        () => true,
      ];
      for (const accept of passes) {
        for (const task of pool) {
          if (chosen.length >= entry.count) break;
          if (chosen.includes(task) || !accept(task)) continue;
          chosen.push(task);
          if (task.prototype) usedPrototypes.add(task.prototype);
        }
      }
      chosen.forEach((t) => exclude.add(t.id));
      picked.push(...chosen);
      if (chosen.length < entry.count) {
        shortage.push({
          number: entry.number,
          requested: entry.count,
          found: chosen.length,
        });
      }
    }

    const details = await this.prisma.bankTask.findMany({
      where: { AND: [visible, { id: { in: picked.map((t) => t.id) } }] },
    });
    const byId = new Map(details.map((t) => [t.id, t]));
    if (details.length !== picked.length)
      throw new BadRequestException('Банк изменился. Повторите подбор');
    return {
      tasks: picked.map(({ id, last, mistake }) => {
        const task = byId.get(id)!;
        return {
          ...task,
          own: task.ownerTeacherId === teacherId,
          seenBefore: Boolean(last),
          repeatMistake: mistake,
        };
      }),
      shortage,
    };
  }

  async create(userId: string, dto: CreateTrainingDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const link = await this.profiles.assertLinkParticipant(
      dto.linkId,
      teacherId,
    );
    const exam = this.bank.assertExam(dto.examCode);
    const ids = [...new Set(dto.taskIds)];
    const tasks = await this.prisma.bankTask.findMany({
      where: {
        ...this.bank.visibleWhere(teacherId),
        id: { in: ids },
        examCode: dto.examCode,
      },
    });
    if (tasks.length !== ids.length) {
      throw new BadRequestException(
        'Часть заданий недоступна — подберите задания заново',
      );
    }
    const byId = new Map(tasks.map((t) => [t.id, t]));
    // Порядок как в КИМ: по номеру задания, внутри номера — как подобрали
    const ordered = ids
      .map((id) => byId.get(id)!)
      .sort((a, b) => a.number - b.number);
    const items = ordered.map((task, order) => ({
      taskId: task.id,
      snapshot: snapshotTask(task),
      order,
      number: task.number,
      points: examNumber(task.examCode, task.number)?.points ?? 1,
    }));

    return this.prisma.training.create({
      data: {
        teacher: { connect: { id: teacherId } },
        student: { connect: { id: link.studentId } },
        link: { connect: { id: link.id } },
        title: dto.title,
        examCode: dto.examCode,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        maxScore: items.reduce((sum, i) => sum + i.points, 0),
        items: { createMany: { data: items } },
        ...(dto.asHomework && {
          homework: {
            create: {
              teacherId,
              studentId: link.studentId,
              title: dto.title,
              dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
              description: exam.title + ' · Автопроверка',
              topics: [...new Set(ordered.map((t) => t.topic).filter(Boolean))],
              attachments: [],
              submissionFiles: [],
            },
          },
        }),
      },
      include: { _count: { select: { items: true } } },
    });
  }

  async listForTeacher(userId: string, linkId?: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    return this.prisma.training.findMany({
      // Пробники живут в спецработах, здесь — только тренировки
      where: { teacherId, linkId, specialWorkId: null, homeworkId: null },
      include: {
        student: { select: { fullName: true } },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async getForTeacher(userId: string, id: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const training = await this.prisma.training.findFirst({
      where: { id, teacherId },
      include: {
        student: { select: { fullName: true } },
        items: { orderBy: { order: 'asc' }, include: { task: true } },
      },
    });
    if (!training) throw new NotFoundException('Тренировка не найдена');
    return {
      ...training,
      items: training.items.map(({ snapshot, ...item }) => ({
        ...item,
        task: { ...item.task, ...readSnapshot(snapshot) },
      })),
    };
  }

  async remove(userId: string, id: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const { count } = await this.prisma.training.deleteMany({
      where: { id, teacherId, specialWorkId: null, homeworkId: null },
    });
    if (!count) throw new NotFoundException('Тренировка не найдена');
    return { ok: true };
  }

  async listForStudent(userId: string) {
    const studentId = await this.profiles.getStudentProfileId(userId);
    return this.prisma.training.findMany({
      where: { studentId, specialWorkId: null, homeworkId: null },
      include: {
        teacher: { select: { fullName: true } },
        _count: { select: { items: true } },
        items: { select: { answer: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /**
   * Тренировка для ученика. Правильный ответ и решение отдаются только
   * после сдачи — до этого их нет в ответе API вовсе, а не просто
   * спрятаны в интерфейсе.
   */
  async getForStudent(userId: string, id: string) {
    const studentId = await this.profiles.getStudentProfileId(userId);
    const training = await this.prisma.training.findFirst({
      where: { id, studentId },
      include: {
        teacher: { select: { fullName: true } },
        items: { orderBy: { order: 'asc' } },
      },
    });
    if (!training) throw new NotFoundException('Тренировка не найдена');

    const submitted = training.status === TrainingStatus.SUBMITTED;
    const legacy = training.items.filter((i) => !i.snapshot);
    const tasks = !legacy.length
      ? []
      : await this.prisma.bankTask.findMany({
          where: { id: { in: legacy.map((i) => i.taskId) } },
          select: submitted
            ? { ...STUDENT_TASK_SELECT, answer: true, solution: true }
            : STUDENT_TASK_SELECT,
        });
    const byId = new Map(tasks.map((t) => [t.id, t]));
    return {
      ...training,
      items: training.items.map((item) => ({
        id: item.id,
        order: item.order,
        number: item.number,
        points: item.points,
        answer: item.answer,
        isCorrect: submitted ? item.isCorrect : null,
        task:
          studentSnapshot(item.snapshot, submitted) ?? byId.get(item.taskId),
      })),
    };
  }

  private async ownAssigned(userId: string, id: string) {
    const studentId = await this.profiles.getStudentProfileId(userId);
    const training = await this.prisma.training.findFirst({
      where: { id, studentId },
      include: { items: { select: { id: true } } },
    });
    if (!training) throw new NotFoundException('Тренировка не найдена');
    if (training.status !== TrainingStatus.ASSIGNED) {
      throw new ForbiddenException('Тренировка уже сдана');
    }
    await this.profiles.assertPairActive(training.teacherId, studentId);
    return training;
  }

  private assertItems(
    training: { items: { id: string }[] },
    dto: SaveAnswersDto,
  ) {
    const itemIds = new Set(training.items.map((i) => i.id));
    if (dto.answers.some((a) => !itemIds.has(a.itemId))) {
      throw new BadRequestException('Ответ на задание не из этой тренировки');
    }
  }

  /** Черновик ответов: сохраняется по ходу решения, без проверки */
  async saveAnswers(userId: string, id: string, dto: SaveAnswersDto) {
    const training = await this.ownAssigned(userId, id);
    this.assertItems(training, dto);
    await this.prisma.$transaction(async (tx) => {
      // Берём ту же строку, что и при сдаче. Поздний черновик не
      // перезапишет уже проверенные ответы даже при двух вкладках.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Training" WHERE id = ${id} AND status = 'ASSIGNED' FOR UPDATE`;
      if (!locked.length) throw new ForbiddenException('Тренировка уже сдана');
      await this.writeAnswers(tx, id, dto);
    }, SUBMIT_TX_OPTIONS);
    return { ok: true };
  }

  private async writeAnswers(
    tx: Prisma.TransactionClient,
    id: string,
    dto: SaveAnswersDto,
  ) {
    if (!dto.answers.length) return;
    const values = dto.answers.map(
      (a) => Prisma.sql`(${a.itemId}::text, ${a.answer.trim() || null}::text)`,
    );
    await tx.$executeRaw`
      UPDATE "TrainingItem" AS i SET answer = v.answer
      FROM (VALUES ${Prisma.join(values)}) AS v(id, answer)
      WHERE i.id = v.id AND i."trainingId" = ${id}`;
  }

  async submit(userId: string, id: string, dto: SaveAnswersDto) {
    const training = await this.ownAssigned(userId, id);
    this.assertItems(training, dto);

    await this.prisma.$transaction(async (tx) => {
      // Сдать можно один раз: статус меняется условным UPDATE, и вторая
      // одновременная сдача (двойной клик) не пересчитает результат
      const claimed = await tx.training.updateMany({
        where: { id, status: TrainingStatus.ASSIGNED },
        data: { status: TrainingStatus.SUBMITTED, submittedAt: new Date() },
      });
      if (claimed.count === 0) {
        throw new ForbiddenException('Тренировка уже сдана');
      }
      await this.writeAnswers(tx, id, dto);
      const items = await tx.trainingItem.findMany({
        where: { trainingId: id },
        include: { task: { select: { answer: true, answerType: true } } },
      });
      const correctIds: string[] = [];
      let score = 0;
      for (const item of items) {
        const key = readSnapshot(item.snapshot) ?? item.task;
        if (checkAnswer(item.answer, key.answer, key.answerType)) {
          correctIds.push(item.id);
          score += item.points;
        }
      }
      // Отметки «верно/неверно» — двумя запросами на всю тренировку,
      // а не по запросу на каждое задание
      await tx.trainingItem.updateMany({
        where: { trainingId: id, id: { in: correctIds } },
        data: { isCorrect: true },
      });
      await tx.trainingItem.updateMany({
        where: { trainingId: id, id: { notIn: correctIds } },
        data: { isCorrect: false },
      });
      await tx.training.update({ where: { id }, data: { score } });
      if (training.homeworkId) {
        const now = new Date();
        await tx.homework.update({
          where: { id: training.homeworkId },
          data: {
            status: HomeworkStatus.CHECKED,
            submittedAt: now,
            checkedAt: now,
            grade: score + ' из ' + training.maxScore,
          },
        });
      }
      if (training.specialWorkId) {
        await this.finishMockExam(
          tx,
          training.specialWorkId,
          items,
          new Set(correctIds),
          score,
        );
      }
    }, SUBMIT_TX_OPTIONS);
    return this.getForStudent(userId, id);
  }

  /**
   * Пробник проверен автоматически: баллы по заданиям — в критерии
   * спецработы (критерий i соответствует заданию i), итог — в её балл.
   * Так результат сразу попадает в «Мои пробники» и график прогресса.
   */
  private async finishMockExam(
    tx: Prisma.TransactionClient,
    specialWorkId: string,
    items: { id: string; order: number }[],
    correctIds: Set<string>,
    score: number,
  ) {
    const criteria = await tx.workCriterion.findMany({
      where: { specialWorkId },
      orderBy: { order: 'asc' },
    });
    const byOrder = new Map(items.map((i) => [i.order, i]));
    const solved = criteria.filter((c) => {
      const item = byOrder.get(c.order);
      return !!item && correctIds.has(item.id);
    });
    const solvedIds = solved.map((c) => c.id);
    await tx.$executeRaw`
      UPDATE "WorkCriterion"
      SET "awardedPoints" = CASE WHEN id = ANY(${solvedIds}::text[]) THEN "maxPoints" ELSE 0 END
      WHERE "specialWorkId" = ${specialWorkId}`;
    const now = new Date();
    await tx.specialWork.update({
      where: { id: specialWorkId },
      data: {
        score,
        maxScore: criteria.reduce((sum, c) => sum + c.maxPoints, 0),
        status: SpecialWorkStatus.CHECKED,
        submittedAt: now,
        checkedAt: now,
      },
    });
  }

  /**
   * Точность по номерам: сколько раз задание этого номера было в сданных
   * тренировках и сколько раз решено верно. Это и есть «что повторить».
   */
  private async statsFor(where: { studentId: string; teacherId?: string }) {
    const rows = await this.prisma.$queryRaw<
      { examCode: string; number: number; total: number; correct: number }[]
    >`
      SELECT t."examCode", i.number, count(*)::int AS total,
             count(*) FILTER (WHERE i."isCorrect")::int AS correct
      FROM "TrainingItem" i JOIN "Training" t ON t.id = i."trainingId"
      WHERE t."studentId" = ${where.studentId} AND t.status = 'SUBMITTED'
        ${where.teacherId ? Prisma.sql`AND t."teacherId" = ${where.teacherId}` : Prisma.empty}
      GROUP BY t."examCode", i.number ORDER BY t."examCode", i.number`;
    return rows.filter((row) => findExam(row.examCode));
  }

  async statsForStudent(userId: string) {
    const studentId = await this.profiles.getStudentProfileId(userId);
    return this.statsFor({ studentId });
  }

  async statsForTeacher(userId: string, linkId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const link = await this.profiles.assertLinkParticipant(linkId, teacherId, {
      allowArchived: true,
    });
    return this.statsFor({ teacherId, studentId: link.studentId });
  }
}
