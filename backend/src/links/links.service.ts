import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomInt } from 'crypto';
import { LessonStatus, LinkStatus, TeacherStatus } from '@prisma/client';
import { teacherPayFor } from '../common/pricing';
import { PrismaService } from '../prisma/prisma.service';
import {
  ProfileResolverService,
  TEACHER_PUBLIC_SELECT,
} from '../common/profile-resolver.service';
import { lockKey } from '../common/advisory-lock';
import { ConversationsService } from '../chat/conversations.service';

/** Без похожих символов (0/O, 1/I), чтобы код можно было продиктовать по телефону */
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INVITE_LENGTH = 8;
const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** Неиспользованных кодов у преподавателя одновременно — с большим запасом */
const MAX_ACTIVE_INVITES = 20;

@Injectable()
export class LinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly conversations: ConversationsService,
  ) {}

  /*
   * Прямого «учитель добавляет ученика по id» больше нет.
   * Через него любой преподаватель, узнавший id профиля ребёнка, мог
   * привязать его к себе без согласия — и писать ему, выдавать ДЗ, видеть
   * имя и класс, а отвязаться ученик не мог. Связь теперь создаётся только
   * так: преподаватель выдаёт код, ученик сам вводит его у себя.
   */

  /** Список учеников учителя (для «Мои ученики») */
  async listForTeacher(teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const links = await this.prisma.teacherStudentLink.findMany({
      where: { teacherId, status: LinkStatus.ACTIVE },
      include: { student: true },
      orderBy: { createdAt: 'desc' },
    });
    // Свою оплату за занятие преподаватель видит; цену для ученика —
    // нет (её вырезает HidePricesInterceptor)
    return links.map((link) => ({
      ...link,
      teacherPayPerLesson: teacherPayFor(link),
    }));
  }

  /** Бывшие ученики — история занятий остаётся доступной преподавателю */
  async listArchivedForTeacher(teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    return this.prisma.teacherStudentLink.findMany({
      where: { teacherId, status: LinkStatus.ARCHIVED },
      include: { student: true },
      orderBy: { archivedAt: 'desc' },
      take: 100,
    });
  }

  /** Список учителей ученика (для «Мои учителя») */
  async listForStudent(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    return this.prisma.teacherStudentLink.findMany({
      where: { studentId, status: LinkStatus.ACTIVE },
      include: { teacher: { select: TEACHER_PUBLIC_SELECT } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Учитель выпускает код приглашения.
   * Генератор криптографический: Math.random не годится для кодов доступа —
   * его внутреннее состояние восстанавливается по нескольким выходам.
   */
  async createInvite(teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);

    const active = await this.prisma.invite.count({
      where: { teacherId, usedAt: null, expiresAt: { gt: new Date() } },
    });
    if (active >= MAX_ACTIVE_INVITES) {
      throw new ConflictException(
        `Уже есть ${active} неиспользованных кодов — отзовите лишние, прежде чем создавать новые`,
      );
    }

    const generate = () =>
      Array.from(
        { length: INVITE_LENGTH },
        () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)],
      ).join('');
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    // Коллизия кода крайне маловероятна, но пара повторов дешевле, чем падение
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generate();
      const existing = await this.prisma.invite.findUnique({ where: { code } });
      if (existing) continue;
      return this.prisma.invite.create({
        data: { code, teacherId, expiresAt },
      });
    }
    throw new ConflictException(
      'Не удалось сгенерировать код, попробуйте ещё раз',
    );
  }

  /** Активные (не использованные и не просроченные) коды учителя */
  async listInvites(teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    return this.prisma.invite.findMany({
      where: { teacherId, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeInvite(teacherUserId: string, inviteId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const result = await this.prisma.invite.deleteMany({
      where: { id: inviteId, teacherId, usedAt: null },
    });
    return { revoked: result.count > 0 };
  }

  /**
   * Ученик вводит код — связь создаётся, код гасится, появляется личный чат.
   *
   * Всё в одной транзакции под блокировкой пары: раньше два кода одного
   * преподавателя, погашенные одновременно, создавали две активные связи.
   * Уникальный индекс этого не ловит — его пришлось убрать, он ломал
   * повторную архивацию (см. схему).
   */
  async redeemInvite(studentUserId: string, rawCode: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const code = rawCode.trim().toUpperCase();

    const invite = await this.prisma.invite.findUnique({
      where: { code },
      include: { teacher: { select: { status: true } } },
    });
    if (!invite) {
      throw new NotFoundException('Код не найден — проверьте, нет ли опечатки');
    }
    if (invite.usedAt) {
      throw new ConflictException('Этот код уже использован');
    }
    if (invite.expiresAt < new Date()) {
      throw new ConflictException('Срок действия кода истёк — попросите новый');
    }
    // Код неподтверждённого или уволенного преподавателя не работает:
    // ученик не должен оказаться привязан к тому, кто не ведёт занятия
    if (invite.teacher.status !== TeacherStatus.APPROVED) {
      throw new ConflictException(
        'Этот преподаватель сейчас не ведёт занятия — попросите новый код',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `link:${invite.teacherId}:${studentId}`);

      const existingActive = await tx.teacherStudentLink.findFirst({
        where: {
          teacherId: invite.teacherId,
          studentId,
          status: { in: [LinkStatus.ACTIVE, LinkStatus.PAUSED] },
        },
      });
      if (existingActive) {
        throw new ConflictException('Вы уже занимаетесь с этим преподавателем');
      }

      const used = await tx.invite.updateMany({
        where: { id: invite.id, usedAt: null },
        data: { usedAt: new Date(), usedById: studentId },
      });
      if (used.count === 0) {
        throw new ConflictException('Этот код уже использован');
      }

      const link = await tx.teacherStudentLink.create({
        data: {
          teacherId: invite.teacherId,
          studentId,
          status: LinkStatus.ACTIVE,
        },
        include: { teacher: { select: TEACHER_PUBLIC_SELECT } },
      });

      await this.conversations.createDirectForLink(tx, link.id);
      return link;
    });
  }

  /** Преподаватель завершает занятия с учеником */
  async archiveByTeacher(teacherUserId: string, linkId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const link = await this.profiles.assertLinkParticipant(linkId, teacherId);
    return this.archive(link.id);
  }

  /** Ученик сам уходит от преподавателя — раньше такой возможности не было */
  async leaveByStudent(studentUserId: string, linkId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const link = await this.profiles.assertLinkParticipant(linkId, studentId);
    return this.archive(link.id);
  }

  /** Руководитель закрывает пару — например, при увольнении преподавателя */
  archiveByAdmin(linkId: string) {
    return this.archive(linkId);
  }

  /**
   * Архивация связи. История (занятия, ДЗ, оценки, переписка) сохраняется,
   * но писать в пару больше нельзя, а будущее расписание убирается:
   * - постоянные слоты удаляются, чтобы «продлить» ничего не создало;
   * - будущие запланированные уроки без привязанных работ удаляются,
   *   остальные отменяются — финансы прошлого не меняются;
   * - ученик выходит из личного чата и из групп этого преподавателя.
   */
  private async archive(linkId: string) {
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const link = await tx.teacherStudentLink.update({
        where: { id: linkId },
        data: { status: LinkStatus.ARCHIVED, archivedAt: now },
        include: { student: { select: { userId: true } } },
      });

      await tx.recurringSlot.deleteMany({ where: { linkId } });

      const futureScheduled = {
        linkId,
        status: LessonStatus.SCHEDULED,
        startAt: { gt: now },
      };
      await tx.lesson.deleteMany({
        where: {
          ...futureScheduled,
          homeworks: { none: {} },
          specialWorks: { none: {} },
        },
      });
      await tx.lesson.updateMany({
        where: futureScheduled,
        data: { status: LessonStatus.CANCELLED },
      });

      return link;
    });

    if (result.student.userId) {
      await this.conversations.removeStudentFromTeacher(
        result.teacherId,
        result.student.userId,
      );
    }
    return { archived: true };
  }

  async addNote(linkId: string, teacherUserId: string, text: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    await this.profiles.assertLinkParticipant(linkId, teacherId);
    return this.prisma.teacherNote.create({ data: { linkId, text } });
  }

  /** Заметки видит только учитель — метод сознательно не вызывается со стороны ученика */
  async listNotes(linkId: string, teacherUserId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    await this.profiles.assertLinkParticipant(linkId, teacherId, {
      allowArchived: true,
    });
    return this.prisma.teacherNote.findMany({
      where: { linkId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}
