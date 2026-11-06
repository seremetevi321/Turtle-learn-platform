import { Injectable, NotFoundException } from '@nestjs/common';
import { LessonStatus, LinkStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { detectContacts } from './contact-detector';
import { addWeeks } from './period';

const DAY = 24 * 60 * 60 * 1000;
/** Сколько последних сообщений просматривается в поисках контактов */
const SCAN_LIMIT = 5000;
const SCAN_DAYS = 90;

/**
 * Переписка и сигналы для руководителя.
 *
 * Чтение переписки руководителем ничего не меняет в беседе: не двигает
 * отметку «прочитано» и не видно участникам.
 */
@Injectable()
export class AdminMonitorService {
  constructor(private readonly prisma: PrismaService) {}

  async conversations(filter: { teacherId?: string; studentId?: string }) {
    const conversations = await this.prisma.conversation.findMany({
      where: {
        teacherId: filter.teacherId,
        ...(filter.studentId
          ? {
              members: {
                some: { user: { studentProfile: { id: filter.studentId } } },
              },
            }
          : {}),
      },
      include: {
        teacher: { select: { id: true, fullName: true } },
        link: { select: { student: { select: { fullName: true } } } },
        members: {
          include: {
            user: {
              select: {
                role: true,
                teacherProfile: { select: { fullName: true } },
                studentProfile: { select: { fullName: true } },
              },
            },
          },
        },
        _count: { select: { messages: true } },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 500,
    });
    const flagged = await this.flaggedCounts();
    return conversations.map((c) => ({
      id: c.id,
      type: c.type,
      title:
        c.title ??
        (c.link
          ? `${c.teacher.fullName} — ${c.link.student.fullName}`
          : 'Беседа'),
      teacher: c.teacher,
      participants: c.members.map(
        (m) =>
          m.user.teacherProfile?.fullName ??
          m.user.studentProfile?.fullName ??
          'Участник',
      ),
      lastMessageAt: c.lastMessageAt,
      messages: c._count.messages,
      flagged: flagged.get(c.id) ?? 0,
    }));
  }

  async messages(conversationId: string, before?: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true },
    });
    if (!conversation) throw new NotFoundException('Беседа не найдена');
    const messages = await this.prisma.chatMessage.findMany({
      where: {
        conversationId,
        ...(before ? { createdAt: { lt: new Date(before) } } : {}),
      },
      include: {
        sender: {
          select: {
            role: true,
            teacherProfile: { select: { fullName: true } },
            studentProfile: { select: { fullName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return messages.reverse().map((m) => ({
      id: m.id,
      text: m.text,
      attachmentUrl: m.attachmentUrl,
      createdAt: m.createdAt,
      senderRole: m.sender?.role ?? m.senderRole,
      senderName:
        m.sender?.teacherProfile?.fullName ??
        m.sender?.studentProfile?.fullName ??
        'Участник',
      hits: detectContacts(m.text),
    }));
  }

  private async recentMessages() {
    return this.prisma.chatMessage.findMany({
      where: {
        text: { not: null },
        conversationId: { not: null },
        createdAt: { gte: new Date(Date.now() - SCAN_DAYS * DAY) },
      },
      include: {
        sender: {
          select: {
            role: true,
            teacherProfile: { select: { fullName: true } },
            studentProfile: { select: { fullName: true } },
          },
        },
        conversation: {
          select: { teacher: { select: { id: true, fullName: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: SCAN_LIMIT,
    });
  }

  private async flaggedCounts() {
    const counts = new Map<string, number>();
    for (const m of await this.recentMessages()) {
      if (m.conversationId && detectContacts(m.text).length) {
        counts.set(m.conversationId, (counts.get(m.conversationId) ?? 0) + 1);
      }
    }
    return counts;
  }

  /**
   * Сигналы, что ученика могут уводить мимо центра:
   * - в переписке обмениваются контактами или договариваются об оплате;
   * - у ученика пропали занятия, хотя он числится у преподавателя;
   * - много отмен подряд;
   * - ученик недавно ушёл от преподавателя;
   * - ученик в еженедельной сверке назвал больше занятий, чем отмечено.
   */
  async signals() {
    const now = new Date();
    const [messages, links, checkIns] = await Promise.all([
      this.recentMessages(),
      this.prisma.teacherStudentLink.findMany({
        where: {
          OR: [
            { status: LinkStatus.ACTIVE },
            { archivedAt: { gte: new Date(now.getTime() - 30 * DAY) } },
          ],
        },
        include: {
          teacher: { select: { id: true, fullName: true } },
          student: { select: { id: true, fullName: true } },
          lessons: {
            where: { startAt: { gte: new Date(now.getTime() - 60 * DAY) } },
            select: { status: true, startAt: true },
          },
        },
      }),
      this.prisma.studentCheckIn.findMany({
        where: { weekStart: { gte: new Date(now.getTime() - 8 * 7 * DAY) } },
        include: {
          student: { select: { id: true, fullName: true } },
          link: {
            select: {
              id: true,
              teacher: { select: { id: true, fullName: true } },
            },
          },
        },
      }),
    ]);

    const contacts = messages
      .map((m) => ({ m, hits: detectContacts(m.text) }))
      .filter(({ hits }) => hits.length)
      .slice(0, 200)
      .map(({ m, hits }) => ({
        messageId: m.id,
        conversationId: m.conversationId,
        text: m.text,
        createdAt: m.createdAt,
        senderRole: m.sender?.role ?? m.senderRole,
        senderName:
          m.sender?.teacherProfile?.fullName ??
          m.sender?.studentProfile?.fullName ??
          'Участник',
        teacher: m.conversation?.teacher ?? null,
        hits,
      }));

    const atRisk: {
      linkId: string;
      teacher: { id: string; fullName: string };
      student: { id: string; fullName: string };
      reason: string;
      since: Date | null;
    }[] = [];
    for (const link of links) {
      const base = {
        linkId: link.id,
        teacher: link.teacher,
        student: link.student,
      };
      if (link.status === LinkStatus.ARCHIVED) {
        atRisk.push({
          ...base,
          reason: 'Ушёл от преподавателя',
          since: link.archivedAt,
        });
        continue;
      }
      const completed = link.lessons
        .filter((l) => l.status === LessonStatus.COMPLETED)
        .map((l) => l.startAt)
        .sort((a, b) => b.getTime() - a.getTime());
      const upcoming = link.lessons.some(
        (l) =>
          l.status === LessonStatus.SCHEDULED &&
          l.startAt > now &&
          l.startAt.getTime() < now.getTime() + 7 * DAY,
      );
      const cancelled = link.lessons.filter(
        (l) =>
          l.status === LessonStatus.CANCELLED &&
          l.startAt.getTime() > now.getTime() - 30 * DAY,
      ).length;
      const lastLesson = completed[0] ?? null;
      const quietSince = lastLesson ?? link.createdAt;
      if (
        link.createdAt.getTime() < now.getTime() - 14 * DAY &&
        quietSince.getTime() < now.getTime() - 14 * DAY &&
        !upcoming
      ) {
        atRisk.push({
          ...base,
          reason: lastLesson
            ? 'Больше двух недель без занятий'
            : 'Числится, но занятий не было',
          since: lastLesson,
        });
      } else if (cancelled >= 3) {
        atRisk.push({
          ...base,
          reason: `${cancelled} отмены за месяц`,
          since: null,
        });
      }
    }

    // Сверка: сколько занятий отмечено за ту же неделю — одним запросом
    // на все недели, а не по запросу на каждый ответ ученика
    const checkInMismatches = [];
    if (checkIns.length) {
      const from = new Date(
        Math.min(...checkIns.map((c) => c.weekStart.getTime())),
      );
      const completed = await this.prisma.lesson.findMany({
        where: {
          linkId: { in: [...new Set(checkIns.map((c) => c.linkId))] },
          status: LessonStatus.COMPLETED,
          startAt: { gte: from, lt: addWeeks(now, 1) },
        },
        select: { linkId: true, startAt: true },
      });
      for (const c of checkIns) {
        const weekEnd = addWeeks(c.weekStart, 1);
        const recorded = completed.filter(
          (l) =>
            l.linkId === c.linkId &&
            l.startAt >= c.weekStart &&
            l.startAt < weekEnd,
        ).length;
        if (c.reportedLessons > recorded) {
          checkInMismatches.push({
            checkInId: c.id,
            weekStart: c.weekStart,
            student: c.student,
            teacher: c.link.teacher,
            reported: c.reportedLessons,
            recorded,
            comment: c.comment,
          });
        }
      }
    }

    return {
      contacts,
      atRisk: atRisk.sort(
        (a, b) => (a.since?.getTime() ?? 0) - (b.since?.getTime() ?? 0),
      ),
      checkIns: checkInMismatches.sort(
        (a, b) => b.weekStart.getTime() - a.weekStart.getTime(),
      ),
    };
  }
}
