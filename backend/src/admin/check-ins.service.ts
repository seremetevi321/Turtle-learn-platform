import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { LinkStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { addWeeks, weekStart } from './period';
import { CheckInDto } from './dto/admin.dto';

/**
 * Еженедельная сверка от ученика: «сколько занятий было на прошлой неделе».
 * Преподаватель её не видит. Ответы сравниваются с отмеченными занятиями —
 * расхождение попадает руководителю в сигналы.
 */
@Injectable()
export class CheckInsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
  ) {}

  /** О какой неделе спрашиваем: прошлая, с понедельника по воскресенье */
  private previousWeek() {
    const start = addWeeks(weekStart(new Date()), -1);
    return { start, end: addWeeks(start, 1) };
  }

  async pending(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const week = this.previousWeek();
    const links = await this.prisma.teacherStudentLink.findMany({
      where: {
        studentId,
        status: LinkStatus.ACTIVE,
        // Пара появилась уже после той недели — спрашивать не о чем
        createdAt: { lt: week.end },
        checkIns: { none: { weekStart: week.start } },
      },
      include: { teacher: { select: { fullName: true } } },
    });
    return links.map((l) => ({
      linkId: l.id,
      teacherName: l.teacher.fullName,
      weekStart: week.start,
      weekEnd: week.end,
    }));
  }

  async submit(studentUserId: string, dto: CheckInDto) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const week = this.previousWeek();
    if (new Date(dto.weekStart).getTime() !== week.start.getTime()) {
      throw new BadRequestException('Можно ответить только про прошлую неделю');
    }
    const link = await this.prisma.teacherStudentLink.findFirst({
      where: {
        id: dto.linkId,
        studentId,
        status: LinkStatus.ACTIVE,
        createdAt: { lt: week.end },
      },
      select: { id: true },
    });
    if (!link) throw new BadRequestException('Преподаватель не найден');
    try {
      await this.prisma.studentCheckIn.create({
        data: {
          studentId,
          linkId: link.id,
          weekStart: week.start,
          reportedLessons: dto.reportedLessons,
          rating: dto.rating,
          comment: dto.comment?.trim() || null,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Вы уже ответили про эту неделю');
      }
      throw error;
    }
    return { ok: true };
  }
}
