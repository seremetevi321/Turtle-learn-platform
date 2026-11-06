import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LinkStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../auth/jwt-payload.interface';

/**
 * Что ученик видит о своём преподавателе. Полный профиль содержит лишнее:
 * статус допуска, даты увольнения, id пользователя.
 */
export const TEACHER_PUBLIC_SELECT = {
  id: true,
  fullName: true,
  bio: true,
  subjects: true,
  avatarUrl: true,
} satisfies Prisma.TeacherProfileSelect;

/**
 * JWT хранит userId (sub) и role, но большинство доменных таблиц ссылаются
 * на TeacherProfile.id / StudentProfile.id, а не на User.id напрямую.
 * Этот сервис — единая точка резолва "userId из токена -> id профиля",
 * чтобы не дублировать запросы по всем модулям.
 */
@Injectable()
export class ProfileResolverService {
  constructor(private readonly prisma: PrismaService) {}

  async getTeacherProfileId(userId: string): Promise<string> {
    const profile = await this.prisma.teacherProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException(
        'Профиль учителя не найден для этого пользователя',
      );
    }
    return profile.id;
  }

  async getStudentProfileId(userId: string): Promise<string> {
    const profile = await this.prisma.studentProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException(
        'Профиль ученика не найден для этого пользователя',
      );
    }
    return profile.id;
  }

  /**
   * Профиль вызывающего по его роли — вместо одинакового тернарника
   * «TEACHER ? getTeacherProfileId : getStudentProfileId» в каждом сервисе.
   */
  getParticipantProfileId(
    user: Pick<JwtPayload, 'sub' | 'role'>,
  ): Promise<string> {
    return user.role === Role.TEACHER
      ? this.getTeacherProfileId(user.sub)
      : this.getStudentProfileId(user.sub);
  }

  /**
   * Проверяет, что связь учитель–ученик существует, вызывающий в ней
   * участвует и — по умолчанию — что связь активна.
   *
   * Активность проверяется по умолчанию намеренно (закрытие по умолчанию):
   * почти все вызовы — это запись, а писать в архивную пару нельзя — иначе
   * ушедшему ученику продолжали бы приходить ДЗ и сообщения. Чтение истории
   * архивной пары разрешается явно: `{ allowArchived: true }`.
   */
  async assertLinkParticipant(
    linkId: string,
    participantProfileId: string,
    options: { allowArchived?: boolean } = {},
  ) {
    const link = await this.prisma.teacherStudentLink.findUnique({
      where: { id: linkId },
    });
    if (!link) {
      throw new NotFoundException('Связь учитель-ученик не найдена');
    }
    const isParticipant =
      link.teacherId === participantProfileId ||
      link.studentId === participantProfileId;
    if (!isParticipant) {
      throw new ForbiddenException(
        'У вас нет доступа к этой паре учитель-ученик',
      );
    }
    if (!options.allowArchived && link.status === LinkStatus.ARCHIVED) {
      throw new ForbiddenException(
        'Занятия с этим учеником завершены — связь в архиве',
      );
    }
    return link;
  }

  /**
   * Урок, к которому привязывают работу, должен быть уроком этой же пары.
   * Иначе ДЗ можно было привязать к уроку чужого преподавателя (а при
   * несуществующем id — получить 500).
   */
  async assertLessonInLink(lessonId: string | undefined, linkId: string) {
    if (!lessonId) return;
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, linkId },
      select: { id: true },
    });
    if (!lesson) {
      throw new BadRequestException(
        'Урок не найден среди занятий этого ученика',
      );
    }
  }

  /**
   * Пара активна. Нужна там, где запись идёт по id работы, а не по связи:
   * сдача и проверка ДЗ. Без этого ушедший ученик мог сдавать работы бывшему
   * преподавателю, а тот — их проверять.
   */
  async assertPairActive(teacherId: string, studentId: string) {
    const active = await this.prisma.teacherStudentLink.findFirst({
      where: { teacherId, studentId, status: LinkStatus.ACTIVE },
      select: { id: true },
    });
    if (!active) {
      throw new ForbiddenException(
        'Занятия завершены — работа доступна только для просмотра',
      );
    }
  }
}
