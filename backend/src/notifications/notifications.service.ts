import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ProfileResolverService,
  TEACHER_PUBLIC_SELECT,
} from '../common/profile-resolver.service';
import { OverdueService } from '../common/overdue.service';
import {
  HomeworkStatus,
  LessonStatus,
  Role,
  SpecialWorkStatus,
  TrainingStatus,
} from '@prisma/client';

export interface NotificationItem {
  /** Устойчивый между запросами id — по нему клиент помнит, что уже видел */
  id: string;
  kind: 'lesson' | 'check' | 'graded' | 'due' | 'overdue' | 'message';
  title: string;
  body?: string;
  href: string;
  /** Время события: наступит (занятие) или наступило (проверка) */
  at: Date;
  /** Требует действия, а не просто сообщает */
  actionable: boolean;
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Лента уведомлений считается на лету из того, что уже есть в базе:
 * занятий, домашек, спецработ и чата. Отдельной таблицы нет намеренно —
 * событие не нужно записывать, чтобы о нём напомнить, а так лента не может
 * разойтись с реальным состоянием (например, после отмены занятия).
 *
 * Прочитанность хранится на клиенте: это подсказка в колокольчике,
 * а не переписка, которую нельзя потерять.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly overdue: OverdueService,
  ) {}

  async list(userId: string, role: Role): Promise<NotificationItem[]> {
    return role === Role.TEACHER
      ? this.forTeacher(userId)
      : this.forStudent(userId);
  }

  private async forTeacher(userId: string): Promise<NotificationItem[]> {
    const teacherId = await this.profiles.getTeacherProfileId(userId);
    // Лента должна сообщать о просрочке первой, а не после захода ученика
    // на страницу домашки, поэтому статусы освежаем здесь же
    await this.overdue.refresh({ teacherId });
    const now = new Date();
    const soon = new Date(now.getTime() + DAY);

    const [lessons, homework, specialWorks, messages, trainings] =
      await Promise.all([
        this.prisma.lesson.findMany({
          where: {
            teacherId,
            status: LessonStatus.SCHEDULED,
            startAt: { gte: now, lte: soon },
          },
          include: { link: { include: { student: true } } },
          orderBy: { startAt: 'asc' },
        }),
        this.prisma.homework.findMany({
          where: { teacherId, status: HomeworkStatus.SUBMITTED },
          include: { student: true },
          orderBy: { submittedAt: 'desc' },
          take: 15,
        }),
        this.prisma.specialWork.findMany({
          where: { teacherId, status: SpecialWorkStatus.SUBMITTED },
          include: { student: true },
          orderBy: { submittedAt: 'desc' },
          take: 15,
        }),
        this.unreadMessages(userId),
        this.prisma.training.findMany({
          where: {
            teacherId,
            status: TrainingStatus.SUBMITTED,
            submittedAt: { gte: new Date(now.getTime() - 3 * DAY) },
          },
          include: { student: true },
          orderBy: { submittedAt: 'desc' },
          take: 15,
        }),
      ]);

    const items: NotificationItem[] = [
      ...trainings.map((t) => ({
        id: `trdone:${t.id}`,
        kind: 'graded' as const,
        title: t.title,
        body: `${t.student.fullName} решил ${t.homeworkId ? 'домашнюю работу' : t.specialWorkId ? 'пробник' : 'тренировку'}: ${t.score ?? 0} из ${t.maxScore}`,
        href: t.homeworkId
          ? `/teacher/homework?focus=${t.homeworkId}`
          : t.specialWorkId
            ? `/teacher/special-work?focus=${t.specialWorkId}`
            : `/teacher/trainings?link=${t.linkId}&focus=${t.id}`,
        at: t.submittedAt ?? t.createdAt,
        actionable: false,
      })),
      ...lessons.map((l) => ({
        id: `lesson:${l.id}`,
        kind: 'lesson' as const,
        title: `${l.subject ?? 'Занятие'} — ${l.link.student.fullName}`,
        body: 'Занятие в ближайшие сутки',
        href: `/teacher/schedule?focus=${l.id}`,
        at: l.startAt,
        actionable: false,
      })),
      ...homework.map((h) => ({
        id: `hw:${h.id}`,
        kind: 'check' as const,
        title: h.title,
        body: `${h.student.fullName} сдал домашку — ждёт проверки`,
        href: `/teacher/homework?focus=${h.id}`,
        at: h.submittedAt ?? h.createdAt,
        actionable: true,
      })),
      ...specialWorks.map((w) => ({
        id: `sw:${w.id}`,
        kind: 'check' as const,
        title: w.title,
        body: `${w.student.fullName} сдал работу — ждёт проверки`,
        href: `/teacher/special-work?focus=${w.id}`,
        at: w.submittedAt ?? w.createdAt,
        actionable: true,
      })),
      ...messages.map((m) => this.messageItem(m, '/teacher/chats')),
    ];

    return this.sort(items);
  }

  private async forStudent(userId: string): Promise<NotificationItem[]> {
    const studentId = await this.profiles.getStudentProfileId(userId);
    await this.overdue.refresh({ studentId });
    const now = new Date();
    const soon = new Date(now.getTime() + DAY);
    const recently = new Date(now.getTime() - 7 * DAY);

    const [lessons, due, overdue, graded, gradedWorks, messages, trainings] =
      await Promise.all([
        this.prisma.lesson.findMany({
          where: {
            link: { studentId },
            status: LessonStatus.SCHEDULED,
            startAt: { gte: now, lte: soon },
          },
          include: { teacher: { select: TEACHER_PUBLIC_SELECT } },
          orderBy: { startAt: 'asc' },
          take: 15,
        }),
        this.prisma.homework.findMany({
          where: {
            studentId,
            status: HomeworkStatus.ASSIGNED,
            dueAt: { gte: now, lte: soon },
          },
          orderBy: { dueAt: 'asc' },
          take: 15,
        }),
        this.prisma.homework.findMany({
          where: { studentId, status: HomeworkStatus.OVERDUE },
          orderBy: { dueAt: 'desc' },
          take: 10,
        }),
        this.prisma.homework.findMany({
          where: {
            studentId,
            status: HomeworkStatus.CHECKED,
            checkedAt: { gte: recently },
          },
          orderBy: { checkedAt: 'desc' },
          take: 15,
        }),
        this.prisma.specialWork.findMany({
          where: {
            studentId,
            status: SpecialWorkStatus.CHECKED,
            checkedAt: { gte: recently },
          },
          orderBy: { checkedAt: 'desc' },
          take: 15,
        }),
        this.unreadMessages(userId),
        this.prisma.training.findMany({
          where: { studentId, status: TrainingStatus.ASSIGNED },
          orderBy: { createdAt: 'desc' },
          take: 15,
        }),
      ]);

    const items: NotificationItem[] = [
      ...trainings.map((t) => ({
        id: `tr:${t.id}`,
        kind: 'due' as const,
        title: t.title,
        body: t.homeworkId
          ? 'Домашняя работа с автопроверкой'
          : t.specialWorkId
            ? 'Пробник — решается на сайте, проверится сразу после сдачи'
            : 'Новая тренировка — ответы проверятся сразу после сдачи',
        href: `/student/trainings/${t.id}`,
        at: t.createdAt,
        actionable: true,
      })),
      ...lessons.map((l) => ({
        id: `lesson:${l.id}`,
        kind: 'lesson' as const,
        title: `${l.subject ?? 'Занятие'} — ${l.teacher.fullName}`,
        body: 'Занятие в ближайшие сутки',
        href: `/student/schedule?focus=${l.id}`,
        at: l.startAt,
        actionable: false,
      })),
      ...due.map((h) => ({
        id: `due:${h.id}`,
        kind: 'due' as const,
        title: h.title,
        body: 'Срок сдачи — в ближайшие сутки',
        href: `/student/homework?focus=${h.id}`,
        at: h.dueAt ?? h.createdAt,
        actionable: true,
      })),
      ...overdue.map((h) => ({
        id: `late:${h.id}`,
        kind: 'overdue' as const,
        title: h.title,
        body: 'Просрочено — но сдать всё ещё можно',
        href: `/student/homework?focus=${h.id}`,
        at: h.dueAt ?? h.createdAt,
        actionable: true,
      })),
      ...graded.map((h) => ({
        id: `hwok:${h.id}`,
        kind: 'graded' as const,
        title: h.title,
        body: h.grade ? `Проверено, оценка: ${h.grade}` : 'Домашку проверили',
        href: `/student/homework?focus=${h.id}`,
        at: h.checkedAt ?? h.createdAt,
        actionable: false,
      })),
      ...gradedWorks.map((w) => ({
        id: `swok:${w.id}`,
        kind: 'graded' as const,
        title: w.title,
        body:
          w.score !== null
            ? `Проверено: ${w.score} из ${w.maxScore ?? (w.scale === 'POINTS_5' ? 5 : 100)}`
            : 'Работу проверили',
        href: `/student/special-work?focus=${w.id}`,
        at: w.checkedAt ?? w.createdAt,
        actionable: false,
      })),
      ...messages.map((m) => this.messageItem(m, '/student/chats')),
    ];

    return this.sort(items);
  }

  /**
   * Непрочитанные сообщения из бесед, где пользователь — активный участник.
   * Прочитанность — по lastReadAt участника: в группе у сообщения много
   * читателей, и старое поле readAt на сообщении там не работает.
   */
  private async unreadMessages(userId: string) {
    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId, leftAt: null },
      select: { conversationId: true, lastReadAt: true, joinedAt: true },
    });
    if (memberships.length === 0) return [];

    return this.prisma.chatMessage.findMany({
      where: {
        OR: memberships.map((m) => ({
          conversationId: m.conversationId,
          createdAt: { gt: m.lastReadAt ?? m.joinedAt },
        })),
        AND: [
          { OR: [{ senderUserId: null }, { senderUserId: { not: userId } }] },
        ],
      },
      include: {
        conversation: { select: { type: true, title: true } },
        sender: {
          select: {
            teacherProfile: { select: { fullName: true } },
            studentProfile: { select: { fullName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 15,
    });
  }

  private messageItem(
    m: Awaited<ReturnType<NotificationsService['unreadMessages']>>[number],
    href: string,
  ): NotificationItem {
    const sender =
      m.sender?.teacherProfile?.fullName ??
      m.sender?.studentProfile?.fullName ??
      'Участник';
    const isGroup = m.conversation?.type === 'GROUP';
    return {
      id: `msg:${m.id}`,
      kind: 'message',
      title: isGroup
        ? `${m.conversation?.title ?? 'Группа'} · ${sender}`
        : sender,
      body: m.text ?? 'Прислал файл',
      href: `${href}?thread=${m.conversationId}`,
      at: m.createdAt,
      actionable: true,
    };
  }

  /** Сначала то, что требует действия, внутри — свежее и ближайшее сверху */
  private sort(items: NotificationItem[]) {
    return items
      .sort((a, b) => {
        if (a.actionable !== b.actionable) return a.actionable ? -1 : 1;
        return b.at.getTime() - a.at.getTime();
      })
      .slice(0, 30);
  }
}
