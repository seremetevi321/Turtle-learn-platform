import { BadRequestException, Injectable } from '@nestjs/common';
import { LinkStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { CreateVideoLessonDto } from './dto/create-video-lesson.dto';

@Injectable()
export class VideoLessonsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly uploads: UploadOwnershipService,
  ) {}

  async create(teacherUserId: string, dto: CreateVideoLessonDto) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    // Внешние ссылки пропускаются, загруженное видео должно быть своим
    await this.uploads.assertOwned(teacherUserId, [dto.videoUrl]);
    const visibility = dto.visibility ?? 'ALL';
    // Адресный разбор — только своему ученику с активными занятиями
    if (visibility !== 'ALL') {
      const link = await this.prisma.teacherStudentLink.findFirst({
        where: { teacherId, studentId: visibility, status: LinkStatus.ACTIVE },
        select: { id: true },
      });
      if (!link) {
        throw new BadRequestException('Такого ученика нет среди ваших');
      }
    }
    return this.prisma.videoLesson.create({
      data: {
        teacherId,
        title: dto.title,
        description: dto.description,
        videoUrl: dto.videoUrl,
        visibility,
      },
    });
  }

  /** Список для самого учителя в его кабинете — включая приватные разборы */
  async listOwn(teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    return this.prisma.videoLesson.findMany({
      where: { teacherId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Ученику показываем ALL-видео его учителей + видео, адресованные лично ему */
  async listForStudent(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const links = await this.prisma.teacherStudentLink.findMany({
      where: { studentId, status: LinkStatus.ACTIVE },
      select: { teacherId: true },
    });
    const teacherIds = links.map((l) => l.teacherId);

    return this.prisma.videoLesson.findMany({
      where: {
        teacherId: { in: teacherIds },
        OR: [{ visibility: 'ALL' }, { visibility: studentId }],
      },
      include: { teacher: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Удаление своего разбора. where по id + teacherId — проверка владения в самом запросе */
  async remove(teacherUserId: string, id: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const result = await this.prisma.videoLesson.deleteMany({
      where: { id, teacherId },
    });
    return { deleted: result.count > 0 };
  }
}
