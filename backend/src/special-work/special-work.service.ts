import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ProfileResolverService,
  TEACHER_PUBLIC_SELECT,
} from '../common/profile-resolver.service';
import { OverdueService } from '../common/overdue.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { SCALE_MAX } from '../common/scoring';
import { CreateSpecialWorkDto } from './dto/create-special-work.dto';
import { SubmitSpecialWorkDto } from './dto/submit-special-work.dto';
import { GradeSpecialWorkDto } from './dto/grade-special-work.dto';
import { SpecialWorkStatus, SpecialWorkType } from '@prisma/client';

/** Критерии показываем в порядке их ввода преподавателем */
const CRITERIA_INCLUDE = {
  criteria: { orderBy: { order: 'asc' } },
  // Пробник из банка: решается на платформе, проверяется сам
  training: { select: { id: true, status: true } },
} as const;

@Injectable()
export class SpecialWorkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly overdue: OverdueService,
    private readonly uploads: UploadOwnershipService,
  ) {}

  async create(teacherUserId: string, dto: CreateSpecialWorkDto) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const link = await this.profiles.assertLinkParticipant(
      dto.linkId,
      teacherId,
    );
    await this.profiles.assertLessonInLink(dto.lessonId, link.id);
    await this.uploads.assertOwned(teacherUserId, dto.attachments ?? []);

    const criteria = dto.criteria ?? [];
    // Когда баллы считаются по критериям, максимум работы — их сумма:
    // первичный балл экзамена не совпадает ни со 100, ни с 5.
    const maxScore = criteria.length
      ? criteria.reduce((sum, c) => sum + c.maxPoints, 0)
      : null;

    return this.prisma.specialWork.create({
      data: {
        teacherId,
        studentId: link.studentId,
        linkId: link.id,
        lessonId: dto.lessonId,
        type: dto.type,
        scale: dto.scale,
        title: dto.title,
        subject: dto.subject,
        description: dto.description,
        attachments: dto.attachments ?? [],
        topics: dto.topics ?? [],
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        maxScore,
        criteria: criteria.length
          ? {
              create: criteria.map((c, i) => ({
                title: c.title,
                maxPoints: c.maxPoints,
                order: i,
              })),
            }
          : undefined,
      },
      include: CRITERIA_INCLUDE,
    });
  }

  async listForTeacher(teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    await this.overdue.refresh({ teacherId });
    return this.prisma.specialWork.findMany({
      where: { teacherId },
      include: { student: true, ...CRITERIA_INCLUDE },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }

  async listForStudent(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    await this.overdue.refresh({ studentId });
    return this.prisma.specialWork.findMany({
      where: { studentId },
      include: {
        teacher: { select: TEACHER_PUBLIC_SELECT },
        ...CRITERIA_INCLUDE,
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }

  /**
   * Критерии последней работы того же типа — чтобы не вбивать К1–К12 заново
   * перед каждым сочинением. Возвращаем только названия и максимумы.
   */
  async criteriaTemplate(teacherUserId: string, type: SpecialWorkType) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const previous = await this.prisma.specialWork.findFirst({
      where: { teacherId, type, criteria: { some: {} } },
      orderBy: { createdAt: 'desc' },
      include: CRITERIA_INCLUDE,
    });
    return (previous?.criteria ?? []).map((c) => ({
      title: c.title,
      maxPoints: c.maxPoints,
    }));
  }

  async submit(studentUserId: string, id: string, dto: SubmitSpecialWorkDto) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const work = await this.prisma.specialWork.findUnique({ where: { id } });
    if (!work) throw new NotFoundException('Работа не найдена');
    if (work.studentId !== studentId) {
      throw new ForbiddenException('Эта работа назначена не вам');
    }
    if (await this.isAutoChecked(id)) {
      throw new BadRequestException(
        'Этот пробник решается на платформе — откройте его из списка',
      );
    }
    if (!dto.submissionText?.trim() && !dto.submissionFiles?.length) {
      throw new BadRequestException('Добавьте решение текстом или файлом');
    }
    await this.profiles.assertPairActive(work.teacherId, studentId);
    await this.uploads.assertOwned(studentUserId, dto.submissionFiles ?? []);

    // Статус проверяется в самом UPDATE: проверку, сделанную между чтением
    // и записью, ответ ученика не перезапишет
    const updated = await this.prisma.specialWork.updateMany({
      where: { id, studentId, status: { not: SpecialWorkStatus.CHECKED } },
      data: {
        submissionText: dto.submissionText,
        submissionFiles: dto.submissionFiles ?? [],
        status: SpecialWorkStatus.SUBMITTED,
        submittedAt: new Date(),
      },
    });
    if (updated.count === 0) {
      throw new ForbiddenException(
        'Работа уже проверена — пересдача недоступна',
      );
    }
    return this.prisma.specialWork.findUniqueOrThrow({
      where: { id },
      include: CRITERIA_INCLUDE,
    });
  }

  async grade(teacherUserId: string, id: string, dto: GradeSpecialWorkDto) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const work = await this.prisma.specialWork.findUnique({
      where: { id },
      include: CRITERIA_INCLUDE,
    });
    if (!work) throw new NotFoundException('Работа не найдена');
    if (work.teacherId !== teacherId) {
      throw new ForbiddenException('Эта работа принадлежит другому учителю');
    }
    await this.profiles.assertPairActive(teacherId, work.studentId);
    if (work.training) {
      throw new BadRequestException(
        'Пробник из банка проверяется автоматически — можно оставить только комментарий',
      );
    }

    // Работа с критериями: балл — сумма по пунктам, отдельное поле score не в счёт.
    if (work.criteria.length > 0) {
      const byId = new Map<
        string,
        { id: string; title: string; maxPoints: number }
      >(work.criteria.map((c) => [c.id, c]));
      const incoming = dto.criteria ?? [];

      for (const item of incoming) {
        const criterion = byId.get(item.id);
        if (!criterion) {
          throw new BadRequestException('Критерий не принадлежит этой работе');
        }
        if (item.awardedPoints > criterion.maxPoints) {
          throw new BadRequestException(
            `За «${criterion.title}» нельзя поставить больше ${criterion.maxPoints}`,
          );
        }
      }
      // Сверяем множества, а не длины: два балла по одному критерию
      // прошли бы проверку длины, а второй критерий остался бы неоценённым
      const incomingIds = new Set(incoming.map((i) => i.id));
      if (incomingIds.size !== incoming.length) {
        throw new BadRequestException('Критерий передан дважды');
      }
      if (incomingIds.size !== work.criteria.length) {
        throw new BadRequestException('Нужно оценить каждый критерий');
      }

      const total = incoming.reduce((sum, c) => sum + c.awardedPoints, 0);
      const maxScore = work.criteria.reduce((sum, c) => sum + c.maxPoints, 0);

      const [updated] = await this.prisma.$transaction([
        this.prisma.specialWork.update({
          where: { id },
          data: {
            score: total,
            maxScore,
            feedback: dto.feedback,
            status: SpecialWorkStatus.CHECKED,
            checkedAt: new Date(),
          },
          include: CRITERIA_INCLUDE,
        }),
        ...incoming.map((item) =>
          this.prisma.workCriterion.update({
            where: { id: item.id },
            data: {
              awardedPoints: item.awardedPoints,
              comment: item.comment,
            },
          }),
        ),
      ]);

      // Критерии в updated прочитаны до их обновления в той же транзакции
      return this.prisma.specialWork.findUniqueOrThrow({
        where: { id: updated.id },
        include: CRITERIA_INCLUDE,
      });
    }

    // Работа без критериев — как раньше, один балл по шкале
    if (dto.score === undefined) {
      throw new BadRequestException('Укажите балл');
    }
    const max = work.maxScore ?? SCALE_MAX[work.scale];
    if (dto.score > max) {
      throw new BadRequestException(
        `Балл не может превышать ${max} для выбранной шкалы`,
      );
    }

    return this.prisma.specialWork.update({
      where: { id },
      data: {
        score: dto.score,
        feedback: dto.feedback,
        status: SpecialWorkStatus.CHECKED,
        checkedAt: new Date(),
      },
      include: CRITERIA_INCLUDE,
    });
  }

  private async isAutoChecked(specialWorkId: string) {
    const training = await this.prisma.training.findUnique({
      where: { specialWorkId },
      select: { id: true },
    });
    return Boolean(training);
  }

  /** Комментарий к уже проверенной работе — например, к пробнику с автопроверкой */
  async setFeedback(teacherUserId: string, id: string, feedback: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const { count } = await this.prisma.specialWork.updateMany({
      where: { id, teacherId, status: SpecialWorkStatus.CHECKED },
      data: { feedback: feedback.trim() || null },
    });
    if (!count) {
      throw new BadRequestException(
        'Комментарий можно оставить к своей проверенной работе',
      );
    }
    return this.prisma.specialWork.findUniqueOrThrow({
      where: { id },
      include: CRITERIA_INCLUDE,
    });
  }

  /** Результаты пробников для графика прогресса — только проверенные, по хронологии */
  async mockExamHistory(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    return this.prisma.specialWork.findMany({
      where: {
        studentId,
        type: 'MOCK_EXAM',
        status: SpecialWorkStatus.CHECKED,
      },
      orderBy: { checkedAt: 'asc' },
      select: {
        id: true,
        title: true,
        subject: true,
        score: true,
        maxScore: true,
        scale: true,
        checkedAt: true,
        // Для ведомости пробников: само задание, когда писали и разбор по номерам
        description: true,
        attachments: true,
        submittedAt: true,
        createdAt: true,
        feedback: true,
        topics: true,
        criteria: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            title: true,
            maxPoints: true,
            awardedPoints: true,
          },
        },
      },
    });
  }
}
