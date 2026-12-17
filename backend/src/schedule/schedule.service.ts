import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LessonStatus } from '@prisma/client';
import { PRICING_SELECT, completionSnapshot } from '../common/pricing';
import { lockKey } from '../common/advisory-lock';
import { PrismaService } from '../prisma/prisma.service';
import {
  ProfileResolverService,
  TEACHER_PUBLIC_SELECT,
} from '../common/profile-resolver.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { CreateLessonDto, MoveLessonDto } from './dto/create-lesson.dto';

const MIN_DURATION_MIN = 15;
const MAX_DURATION_MIN = 300;
/**
 * Окно выдачи расписания. Раньше отдавались все уроки за всё время, а
 * постоянные слоты добавляют их по восемь недель вперёд — список рос без
 * предела. Год назад и год вперёд с запасом покрывают календарь.
 */
const LIST_WINDOW_DAYS = 400;

@Injectable()
export class ScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly uploads: UploadOwnershipService,
  ) {}

  async createLesson(teacherUserId: string, dto: CreateLessonDto) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const link = await this.profiles.assertLinkParticipant(
      dto.linkId,
      teacherId,
    );

    await this.uploads.assertOwned(teacherUserId, dto.attachments ?? []);

    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    const minutes = (endAt.getTime() - startAt.getTime()) / 60_000;
    // Раньше принимался урок, который заканчивается раньше, чем начался,
    // или длится год — и ломал календарь и финансы
    if (minutes < MIN_DURATION_MIN || minutes > MAX_DURATION_MIN) {
      throw new BadRequestException(
        `Занятие должно длиться от ${MIN_DURATION_MIN} минут до ${MAX_DURATION_MIN / 60} часов`,
      );
    }

    // Преподаватель не может быть на двух занятиях сразу. Проверка и
    // создание — под той же блокировкой, что раскладка постоянного
    // расписания: иначе два одновременных запроса ставили два урока
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `slots:${teacherId}`);
      const overlap = await tx.lesson.findFirst({
        where: {
          teacherId,
          status: { not: LessonStatus.CANCELLED },
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
        include: {
          link: { include: { student: { select: { fullName: true } } } },
        },
      });
      if (overlap) {
        throw new ConflictException({
          message: `В это время у вас уже занятие с учеником ${overlap.link.student.fullName}`,
          conflictLessonId: overlap.id,
          conflictStartAt: overlap.startAt.toISOString(),
        });
      }

      return tx.lesson.create({
        data: {
          teacherId,
          linkId: link.id,
          startAt,
          endAt,
          subject: dto.subject,
          attachments: dto.attachments ?? [],
          meetingUrl: dto.meetingUrl,
        },
      });
    });
  }

  async move(userId: string, id: string, dto: MoveLessonDto) {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    const startAt = new Date(dto.startAt);
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `slots:${teacherId}`);
      const lesson = await tx.lesson.findFirst({
        where: { id, teacherId, link: { status: 'ACTIVE' } },
        select: {
          startAt: true,
          endAt: true,
          slotId: true,
          slotOccurrence: true,
          status: true,
        },
      });
      if (!lesson) throw new NotFoundException('Занятие недоступно');
      if (
        lesson.status !== LessonStatus.SCHEDULED ||
        +lesson.startAt !== Date.parse(dto.previousStart)
      )
        throw new ConflictException('Урок изменился. Обновите расписание.');
      if (
        +lesson.startAt <= Date.now() ||
        +startAt <= Date.now() ||
        startAt > this.window().lte
      )
        throw new BadRequestException(
          'Перенос доступен только для будущих занятий в пределах 400 дней.',
        );
      const endAt = new Date(+startAt + (+lesson.endAt - +lesson.startAt));
      const overlap = await tx.lesson.findFirst({
        where: {
          teacherId,
          id: { not: id },
          status: { not: LessonStatus.CANCELLED },
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
        select: { id: true },
      });
      if (overlap)
        throw new ConflictException('На это время уже назначено занятие.');
      const result = await tx.lesson.updateMany({
        where: {
          teacherId,
          id,
          startAt: lesson.startAt,
          status: LessonStatus.SCHEDULED,
          link: { status: 'ACTIVE' },
        },
        data: {
          startAt,
          endAt,
          slotOccurrence: lesson.slotId
            ? (lesson.slotOccurrence ?? lesson.startAt)
            : null,
        },
      });
      if (!result.count)
        throw new ConflictException('Урок изменился. Обновите расписание.');
      return { id, startAt, endAt };
    });
  }

  private window() {
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    return {
      gte: new Date(now - LIST_WINDOW_DAYS * day),
      lte: new Date(now + LIST_WINDOW_DAYS * day),
    };
  }

  async listForTeacher(teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    return this.prisma.lesson.findMany({
      where: { teacherId, startAt: this.window() },
      include: { link: { include: { student: true } } },
      orderBy: { startAt: 'asc' },
    });
  }

  async listForStudent(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    return this.prisma.lesson.findMany({
      where: { link: { studentId }, startAt: this.window() },
      include: { teacher: { select: TEACHER_PUBLIC_SELECT } },
      orderBy: { startAt: 'asc' },
    });
  }

  /**
   * Урок без явного завершения навсегда оставался «Запланировано», поэтому
   * прошедшие занятия выглядели как предстоящие. Отметку ставит учитель.
   */
  async completeLesson(teacherUserId: string, lessonId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, teacherId },
      select: { startAt: true, link: { select: PRICING_SELECT } },
    });
    if (!lesson) throw new NotFoundException('Занятие не найдено');
    // Проведённым можно отметить только начавшееся занятие: иначе будущие
    // уроки попадали бы в оплату раньше, чем состоялись
    if (lesson.startAt > new Date()) {
      throw new BadRequestException(
        'Занятие ещё не началось — отметить его можно после начала',
      );
    }
    // Снимок цен в момент проведения: если руководитель потом поменяет
    // цену, уже проведённые занятия не пересчитаются
    const result = await this.prisma.lesson.updateMany({
      where: { id: lessonId, teacherId, status: LessonStatus.SCHEDULED },
      data: {
        status: LessonStatus.COMPLETED,
        ...completionSnapshot(lesson.link),
      },
    });
    return { completed: result.count > 0 };
  }

  /**
   * Отменить можно только запланированный урок. Раньше отменялся и
   * проведённый — и молча пропадал из «заработано» в финансах.
   */
  async cancelLesson(teacherUserId: string, lessonId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    // where по id + teacherId одновременно проверяет владение уроком
    const result = await this.prisma.lesson.updateMany({
      where: { id: lessonId, teacherId, status: LessonStatus.SCHEDULED },
      data: { status: LessonStatus.CANCELLED },
    });
    return { cancelled: result.count > 0 };
  }
}
