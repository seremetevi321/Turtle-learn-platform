import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BankTask,
  Prisma,
  SpecialWorkStatus,
  TrainingStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { BankService } from './bank.service';
import { checkAnswer } from './answer-check';
import { examNumber, findExam } from './exams';
import {
  CreateTrainingDto,
  MAX_TRAINING_ITEMS,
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
  images: true,
  attachments: true,
  answerType: true,
} satisfies Prisma.BankTaskSelect;

/**
 * Сдача пробника — несколько десятков запросов в одной транзакции.
 * Стандартных 5 секунд Prisma на медленном диске может не хватить.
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

  /**
   * Подбор заданий по плану «номер × количество».
   *
   * Сначала берутся задания, которых у ученика ещё не было ни в одной
   * тренировке; если новых не хватает — те, что попадались давнее всего.
   * Так ребёнок не решает одно и то же, пока банк не исчерпан.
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

    const [candidates, seen] = await Promise.all([
      this.prisma.bankTask.findMany({
        where: {
          ...this.bank.visibleWhere(teacherId, dto.scope),
          examCode: dto.examCode,
          number: { in: numbers },
        },
        take: 5000,
      }),
      link
        ? this.prisma.trainingItem.findMany({
            where: {
              training: { studentId: link.studentId },
              task: { examCode: dto.examCode, number: { in: numbers } },
            },
            select: {
              taskId: true,
              training: { select: { createdAt: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const lastSeen = new Map<string, number>();
    for (const s of seen) {
      const at = s.training.createdAt.getTime();
      lastSeen.set(s.taskId, Math.max(lastSeen.get(s.taskId) ?? 0, at));
    }

    const picked: (BankTask & { seenBefore: boolean })[] = [];
    const shortage: { number: number; requested: number; found: number }[] = [];
    for (const entry of dto.plan) {
      const pool = shuffle(
        candidates.filter(
          (t) => t.number === entry.number && !exclude.has(t.id),
        ),
      ).sort((a, b) => (lastSeen.get(a.id) ?? 0) - (lastSeen.get(b.id) ?? 0));
      // Порядок предпочтений: задача, которой ученик ещё не видел и
      // прототипа которой ещё нет в подборке; затем любая новая для него;
      // затем уже встречавшиеся. Пять аналогов одной задачи с другими
      // числами — это не пять разных заданий.
      const usedPrototypes = new Set(
        candidates
          .filter((t) => t.number === entry.number && exclude.has(t.id))
          .map((t) => t.prototype)
          .filter((p): p is string => Boolean(p)),
      );
      const chosen: BankTask[] = [];
      const passes: ((t: BankTask) => boolean)[] = [
        (t) =>
          !lastSeen.has(t.id) &&
          !(t.prototype && usedPrototypes.has(t.prototype)),
        (t) => !lastSeen.has(t.id),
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
      picked.push(
        ...chosen.map((t) => ({ ...t, seenBefore: lastSeen.has(t.id) })),
      );
      if (chosen.length < entry.count) {
        shortage.push({
          number: entry.number,
          requested: entry.count,
          found: chosen.length,
        });
      }
    }

    return {
      tasks: picked.map((t) => ({ ...t, own: t.ownerTeacherId === teacherId })),
      shortage,
    };
  }

  async create(userId: string, dto: CreateTrainingDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const link = await this.profiles.assertLinkParticipant(
      dto.linkId,
      teacherId,
    );
    this.bank.assertExam(dto.examCode);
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
      order,
      number: task.number,
      points: examNumber(task.examCode, task.number)?.points ?? 1,
    }));

    return this.prisma.training.create({
      data: {
        teacherId,
        studentId: link.studentId,
        linkId: link.id,
        title: dto.title,
        examCode: dto.examCode,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        maxScore: items.reduce((sum, i) => sum + i.points, 0),
        items: { create: items },
      },
      include: { _count: { select: { items: true } } },
    });
  }

  async listForTeacher(userId: string, linkId?: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    return this.prisma.training.findMany({
      // Пробники живут в спецработах, здесь — только тренировки
      where: { teacherId, linkId, specialWorkId: null },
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
    return training;
  }

  async remove(userId: string, id: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const { count } = await this.prisma.training.deleteMany({
      where: { id, teacherId, specialWorkId: null },
    });
    if (!count) throw new NotFoundException('Тренировка не найдена');
    return { ok: true };
  }

  async listForStudent(userId: string) {
    const studentId = await this.profiles.getStudentProfileId(userId);
    return this.prisma.training.findMany({
      where: { studentId, specialWorkId: null },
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
    const tasks = await this.prisma.bankTask.findMany({
      where: { id: { in: training.items.map((i) => i.taskId) } },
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
        task: byId.get(item.taskId),
      })),
    };
  }

  private async ownAssigned(userId: string, id: string) {
    const studentId = await this.profiles.getStudentProfileId(userId);
    const training = await this.prisma.training.findFirst({
      where: { id, studentId },
      include: { items: true },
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
    await this.prisma.$transaction(
      dto.answers.map((a) =>
        this.prisma.trainingItem.update({
          where: { id: a.itemId },
          data: { answer: a.answer.trim() || null },
        }),
      ),
    );
    return { ok: true };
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
      for (const a of dto.answers) {
        await tx.trainingItem.update({
          where: { id: a.itemId },
          data: { answer: a.answer.trim() || null },
        });
      }
      const items = await tx.trainingItem.findMany({
        where: { trainingId: id },
        include: { task: { select: { answer: true, answerType: true } } },
      });
      const correctIds: string[] = [];
      let score = 0;
      for (const item of items) {
        if (checkAnswer(item.answer, item.task.answer, item.task.answerType)) {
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
    // Критерий решённого задания получает свой максимум, остальные — ноль.
    // Максимумы у критериев разные, поэтому полные баллы — по одному запросу
    // на критерий, а нули — одним запросом
    for (const criterion of solved) {
      await tx.workCriterion.update({
        where: { id: criterion.id },
        data: { awardedPoints: criterion.maxPoints },
      });
    }
    await tx.workCriterion.updateMany({
      where: { specialWorkId, id: { notIn: solved.map((c) => c.id) } },
      data: { awardedPoints: 0 },
    });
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
  private async statsFor(where: Prisma.TrainingWhereInput) {
    const items = await this.prisma.trainingItem.findMany({
      where: { training: { ...where, status: TrainingStatus.SUBMITTED } },
      select: {
        number: true,
        isCorrect: true,
        training: { select: { examCode: true } },
      },
      take: 20000,
    });
    const map = new Map<
      string,
      { examCode: string; number: number; total: number; correct: number }
    >();
    for (const item of items) {
      const key = `${item.training.examCode}:${item.number}`;
      const entry = map.get(key) ?? {
        examCode: item.training.examCode,
        number: item.number,
        total: 0,
        correct: 0,
      };
      entry.total += 1;
      if (item.isCorrect) entry.correct += 1;
      map.set(key, entry);
    }
    return [...map.values()]
      .filter((e) => findExam(e.examCode))
      .sort((a, b) =>
        a.examCode === b.examCode
          ? a.number - b.number
          : a.examCode.localeCompare(b.examCode),
      );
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
