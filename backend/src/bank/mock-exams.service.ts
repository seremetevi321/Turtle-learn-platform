import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { snapshotTask } from './task-snapshot';
import {
  BankTask,
  LinkStatus,
  ScoreScale,
  SpecialWorkType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { BankService } from './bank.service';
import { examNumber } from './exams';
import {
  AssignMockDto,
  CreateMockVariantDto,
  UpdateMockVariantDto,
} from './dto/mock.dto';

/**
 * Пробники из банка.
 *
 * Пробник — это обычная спецработа типа «Пробник» с критериями «Задание 1»,
 * «Задание 2»…, к которой привязана тренировка с заданиями из банка. Ученик
 * решает её на платформе, после сдачи баллы сами переносятся в критерии.
 * Благодаря этому результат попадает туда же, куда и пробники, проверенные
 * вручную: в «Мои пробники», график и статистику.
 */
@Injectable()
export class MockExamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly bank: BankService,
  ) {}

  /** Свои варианты и открытые коллегами */
  async listVariants(userId: string, examCode?: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const variants = await this.prisma.mockVariant.findMany({
      where: {
        examCode: examCode || undefined,
        OR: [{ authorId: teacherId }, { isPublic: true }],
      },
      include: {
        author: { select: { fullName: true } },
        _count: { select: { items: true, trainings: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return variants.map((v) => ({ ...v, own: v.authorId === teacherId }));
  }

  private async visibleVariant(teacherId: string, id: string) {
    const variant = await this.prisma.mockVariant.findFirst({
      where: { id, OR: [{ authorId: teacherId }, { isPublic: true }] },
      include: {
        author: { select: { fullName: true } },
        items: { orderBy: { order: 'asc' }, include: { task: true } },
      },
    });
    if (!variant) throw new NotFoundException('Вариант не найден');
    return variant;
  }

  async getVariant(userId: string, id: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const variant = await this.visibleVariant(teacherId, id);
    return { ...variant, own: variant.authorId === teacherId };
  }

  /** Задания по порядку КИМ; доступны ли они этому преподавателю */
  private async orderedTasks(
    teacherId: string,
    examCode: string,
    taskIds: string[],
  ) {
    this.bank.assertExam(examCode);
    const ids = [...new Set(taskIds)];
    const tasks = await this.prisma.bankTask.findMany({
      where: {
        ...this.bank.visibleWhere(teacherId),
        id: { in: ids },
        examCode,
      },
    });
    if (tasks.length !== ids.length) {
      throw new BadRequestException(
        'Часть заданий недоступна — соберите вариант заново',
      );
    }
    return tasks.sort((a, b) => a.number - b.number);
  }

  async createVariant(userId: string, dto: CreateMockVariantDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const tasks = await this.orderedTasks(teacherId, dto.examCode, dto.taskIds);
    const variant = await this.prisma.mockVariant.create({
      data: {
        authorId: teacherId,
        title: dto.title,
        examCode: dto.examCode,
        isPublic: dto.isPublic ?? false,
        items: {
          create: tasks.map((task, order) => ({ taskId: task.id, order })),
        },
      },
      include: { _count: { select: { items: true, trainings: true } } },
    });
    return { ...variant, own: true };
  }

  async updateVariant(userId: string, id: string, dto: UpdateMockVariantDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const { count } = await this.prisma.mockVariant.updateMany({
      where: { id, authorId: teacherId },
      data: { title: dto.title, isPublic: dto.isPublic },
    });
    if (!count)
      throw new ForbiddenException('Менять можно только свой вариант');
    return { ok: true };
  }

  /** Уже выданные пробники остаются: у них своя копия списка заданий */
  async removeVariant(userId: string, id: string) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const { count } = await this.prisma.mockVariant.deleteMany({
      where: { id, authorId: teacherId },
    });
    if (!count) {
      throw new ForbiddenException('Удалить можно только свой вариант');
    }
    return { ok: true };
  }

  /**
   * Выдать пробник одному или нескольким ученикам. Задания — из
   * сохранённого варианта (в том числе чужого публичного) или переданные
   * списком из только что собранного.
   */
  async assign(userId: string, dto: AssignMockDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);

    let examCode: string;
    let tasks: BankTask[];
    if (dto.variantId) {
      const variant = await this.visibleVariant(teacherId, dto.variantId);
      examCode = variant.examCode;
      // Задания из варианта коллеги могут быть из его личного банка —
      // выдать их можно: вариант он открыл сам. Удалённые из банка задания
      // в новые пробники не попадают (в уже выданных они остаются)
      tasks = variant.items.map((i) => i.task).filter((t) => !t.archivedAt);
      if (
        !tasks.length ||
        tasks.length !== variant.items.length ||
        tasks.some((t) => t.examCode !== examCode)
      ) {
        throw new BadRequestException(
          'Состав варианта устарел. Проверьте задания и соберите новый вариант.',
        );
      }
    } else {
      if (!dto.examCode || !dto.taskIds?.length) {
        throw new BadRequestException('Нет заданий для пробника');
      }
      examCode = dto.examCode;
      tasks = await this.orderedTasks(teacherId, dto.examCode, dto.taskIds);
    }
    const exam = this.bank.assertExam(examCode);

    const linkIds = [...new Set(dto.linkIds)];
    const links = await this.prisma.teacherStudentLink.findMany({
      where: { id: { in: linkIds }, teacherId, status: LinkStatus.ACTIVE },
      select: { id: true, studentId: true },
    });
    if (links.length !== linkIds.length)
      throw new ForbiddenException('Проверьте список активных учеников');
    const items = tasks.map((task, order) => ({
      taskId: task.id,
      snapshot: snapshotTask(task),
      order,
      number: task.number,
      points: examNumber(task.examCode, task.number)?.points ?? 1,
    }));
    const maxScore = items.reduce((sum, i) => sum + i.points, 0);
    const dueAt = dto.dueAt ? new Date(dto.dueAt) : undefined;

    const created = await this.prisma.$transaction(
      links.map((link) =>
        this.prisma.specialWork.create({
          data: {
            teacherId,
            studentId: link.studentId,
            linkId: link.id,
            type: SpecialWorkType.MOCK_EXAM,
            scale: ScoreScale.POINTS_100,
            title: dto.title,
            // По предмету пробники группируются у ученика: ЕГЭ и ОГЭ отдельно
            subject: exam.title,
            dueAt,
            maxScore,
            criteria: {
              createMany: {
                data: items.map((i) => ({
                  title: `Задание ${i.number}`,
                  maxPoints: i.points,
                  order: i.order,
                })),
              },
            },
            training: {
              create: {
                teacherId,
                studentId: link.studentId,
                linkId: link.id,
                title: dto.title,
                examCode,
                dueAt,
                maxScore,
                variantId: dto.variantId,
                items: { createMany: { data: items } },
              },
            },
          },
          select: { id: true },
        }),
      ),
    );
    return { created: created.length };
  }
}
