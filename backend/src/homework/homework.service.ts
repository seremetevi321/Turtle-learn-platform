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
import { CreateHomeworkDto } from './dto/create-homework.dto';
import { SubmitHomeworkDto } from './dto/submit-homework.dto';
import { GradeHomeworkDto } from './dto/grade-homework.dto';
import { HomeworkStatus } from '@prisma/client';

const training = { select: { id: true, score: true, maxScore: true } };

@Injectable()
export class HomeworkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly overdue: OverdueService,
    private readonly uploads: UploadOwnershipService,
  ) {}

  /** Список — последние работы; бесконечная история в одном ответе не нужна */
  private static readonly LIST_LIMIT = 300;

  async create(teacherUserId: string, dto: CreateHomeworkDto) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const link = await this.profiles.assertLinkParticipant(
      dto.linkId,
      teacherId,
    );
    await this.profiles.assertLessonInLink(dto.lessonId, link.id);
    await this.uploads.assertOwned(teacherUserId, dto.attachments ?? []);

    return this.prisma.homework.create({
      data: {
        teacherId,
        studentId: link.studentId,
        lessonId: dto.lessonId,
        title: dto.title,
        description: dto.description,
        attachments: dto.attachments ?? [],
        topics: dto.topics ?? [],
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
      },
    });
  }

  async listForTeacher(teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    await this.overdue.refresh({ teacherId });
    return this.prisma.homework.findMany({
      where: { teacherId },
      include: { student: { select: { id: true, fullName: true } }, training },
      orderBy: { createdAt: 'desc' },
      take: HomeworkService.LIST_LIMIT,
    });
  }

  async listForStudent(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    await this.overdue.refresh({ studentId });
    return this.prisma.homework.findMany({
      where: { studentId },
      include: { teacher: { select: TEACHER_PUBLIC_SELECT }, training },
      orderBy: { createdAt: 'desc' },
      take: HomeworkService.LIST_LIMIT,
    });
  }

  async submit(
    studentUserId: string,
    homeworkId: string,
    dto: SubmitHomeworkDto,
  ) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const homework = await this.prisma.homework.findUnique({
      where: { id: homeworkId },
      include: { training },
    });
    if (!homework) throw new NotFoundException('Задание не найдено');
    if (homework.studentId !== studentId) {
      throw new ForbiddenException('Это задание назначено не вам');
    }
    if (homework.training)
      throw new BadRequestException('Сдайте работу в бланке ответов');
    if (!dto.submissionText?.trim() && !dto.submissionFiles?.length) {
      throw new BadRequestException('Добавьте ответ текстом или файлом');
    }
    await this.profiles.assertPairActive(homework.teacherId, studentId);
    await this.uploads.assertOwned(studentUserId, dto.submissionFiles ?? []);

    // Условие по статусу — в самом UPDATE: если учитель успел проверить
    // работу между чтением и записью, ответ не перезапишет проверенное
    const updated = await this.prisma.homework.updateMany({
      where: {
        id: homeworkId,
        studentId,
        status: { not: HomeworkStatus.CHECKED },
      },
      data: {
        submissionText: dto.submissionText,
        submissionFiles: dto.submissionFiles ?? [],
        status: HomeworkStatus.SUBMITTED,
        submittedAt: new Date(),
      },
    });
    if (updated.count === 0) {
      throw new ForbiddenException(
        'Задание уже проверено — пересдача недоступна',
      );
    }
    return this.prisma.homework.findUniqueOrThrow({
      where: { id: homeworkId },
      include: { training },
    });
  }

  async grade(
    teacherUserId: string,
    homeworkId: string,
    dto: GradeHomeworkDto,
  ) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const homework = await this.prisma.homework.findUnique({
      where: { id: homeworkId },
      include: { training },
    });
    if (!homework) throw new NotFoundException('Задание не найдено');
    if (homework.teacherId !== teacherId) {
      throw new ForbiddenException('Это задание принадлежит другому учителю');
    }
    if (homework.training)
      throw new BadRequestException('Эта работа проверяется автоматически');
    await this.profiles.assertPairActive(teacherId, homework.studentId);

    return this.prisma.homework.update({
      where: { id: homeworkId },
      data: {
        grade: dto.grade,
        feedback: dto.feedback,
        status: HomeworkStatus.CHECKED,
        checkedAt: new Date(),
      },
    });
  }
}
