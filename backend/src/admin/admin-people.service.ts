import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  HomeworkStatus,
  LessonStatus,
  LinkStatus,
  PayType,
  SpecialWorkStatus,
  TeacherStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { lockKey } from '../common/advisory-lock';
import { AccessService } from '../common/access.service';
import { LinksService } from '../links/links.service';
import { ChatRealtimeService } from '../chat/chat-realtime.service';
import {
  PRICING_SELECT,
  completionSnapshot,
  lessonAmounts,
  teacherPayFor,
} from '../common/pricing';
import { hashPassword, temporaryPassword } from '../auth/passwords';
import { AdminFinanceService } from './admin-finance.service';

import { monthPeriod } from './period';
import { SetPricingDto } from './dto/admin.dto';

type AdminLedger = Awaited<ReturnType<AdminFinanceService['ledger']>>;

const HOUR = 60 * 60 * 1000;

/**
 * Люди центра глазами руководителя: преподаватели (допуск, нагрузка,
 * ученики и оплата по каждому) и ученики (у кого занимаются, оплаты,
 * результаты).
 */
@Injectable()
export class AdminPeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly links: LinksService,
    private readonly realtime: ChatRealtimeService,
    private readonly finance: AdminFinanceService,
  ) {}

  /** Нагрузка преподавателей за месяц: занятия, часы, проверка работ */
  private async teacherActivity(from: Date, to: Date) {
    const [lessons, homeworkChecked, homeworkWaiting, activeLinks, messages] =
      await Promise.all([
        this.prisma.lesson.findMany({
          where: { startAt: { gte: from, lt: to } },
          select: { teacherId: true, status: true, startAt: true, endAt: true },
        }),
        this.prisma.homework.findMany({
          where: {
            checkedAt: { gte: from, lt: to },
            submittedAt: { not: null },
          },
          select: { teacherId: true, submittedAt: true, checkedAt: true },
        }),
        this.prisma.homework.groupBy({
          by: ['teacherId'],
          where: { status: HomeworkStatus.SUBMITTED },
          _count: { _all: true },
        }),
        this.prisma.teacherStudentLink.groupBy({
          by: ['teacherId'],
          where: { status: LinkStatus.ACTIVE },
          _count: { _all: true },
        }),
        this.prisma.chatMessage.groupBy({
          by: ['senderUserId'],
          where: {
            createdAt: { gte: from, lt: to },
            senderUserId: { not: null },
          },
          _count: { _all: true },
        }),
      ]);

    const stats = new Map<
      string,
      {
        completed: number;
        cancelled: number;
        scheduled: number;
        hours: number;
        checkHoursTotal: number;
        checked: number;
      }
    >();
    const get = (id: string) => {
      let s = stats.get(id);
      if (!s) {
        s = {
          completed: 0,
          cancelled: 0,
          scheduled: 0,
          hours: 0,
          checkHoursTotal: 0,
          checked: 0,
        };
        stats.set(id, s);
      }
      return s;
    };
    for (const l of lessons) {
      const s = get(l.teacherId);
      if (l.status === LessonStatus.COMPLETED) {
        s.completed += 1;
        s.hours += (l.endAt.getTime() - l.startAt.getTime()) / HOUR;
      } else if (l.status === LessonStatus.CANCELLED) s.cancelled += 1;
      else s.scheduled += 1;
    }
    for (const h of homeworkChecked) {
      const s = get(h.teacherId);
      s.checked += 1;
      s.checkHoursTotal +=
        (h.checkedAt!.getTime() - h.submittedAt!.getTime()) / HOUR;
    }
    return {
      stats,
      waiting: new Map(
        homeworkWaiting.map((h) => [h.teacherId, h._count._all]),
      ),
      students: new Map(activeLinks.map((l) => [l.teacherId, l._count._all])),
      messages: new Map(
        messages.map((m) => [m.senderUserId as string, m._count._all]),
      ),
    };
  }

  async teachers(month?: string, knownLedger?: AdminLedger) {
    const period = monthPeriod(month);
    const [teachers, activity, ledger] = await Promise.all([
      this.prisma.teacherProfile.findMany({
        include: {
          user: { select: { email: true, lastSeenAt: true, createdAt: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      this.teacherActivity(period.from, period.to),
      knownLedger ?? this.finance.ledger(month),
    ]);
    const money = new Map(ledger.teachers.map((t) => [t.teacherId, t]));
    return teachers.map((t) => {
      const s = activity.stats.get(t.id);
      return {
        id: t.id,
        fullName: t.fullName,
        email: t.user.email,
        subjects: t.subjects,
        status: t.status,
        approvedAt: t.approvedAt,
        dismissedAt: t.dismissedAt,
        registeredAt: t.user.createdAt,
        lastSeenAt: t.user.lastSeenAt,
        activeStudents: activity.students.get(t.id) ?? 0,
        lessons: {
          completed: s?.completed ?? 0,
          cancelled: s?.cancelled ?? 0,
          scheduled: s?.scheduled ?? 0,
        },
        hours: Math.round((s?.hours ?? 0) * 10) / 10,
        homeworkWaiting: activity.waiting.get(t.id) ?? 0,
        avgCheckHours:
          s && s.checked ? Math.round(s.checkHoursTotal / s.checked) : null,
        messages: activity.messages.get(t.userId) ?? 0,
        accrued: money.get(t.id)?.accrued ?? 0,
        owed: money.get(t.id)?.owed ?? 0,
      };
    });
  }

  async teacher(id: string, month?: string) {
    const period = monthPeriod(month);
    const teacher = await this.prisma.teacherProfile.findUnique({
      where: { id },
      include: {
        user: { select: { email: true, lastSeenAt: true, createdAt: true } },
        links: {
          include: {
            student: { select: { id: true, fullName: true, grade: true } },
            lessons: {
              where: { status: { not: LessonStatus.CANCELLED } },
              select: { status: true, startAt: true },
              orderBy: { startAt: 'desc' },
            },
          },
          orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        },
      },
    });
    if (!teacher) throw new NotFoundException('Преподаватель не найден');

    const ledger = await this.finance.ledger(month);
    const [lessons, payouts, list] = await Promise.all([
      this.prisma.lesson.findMany({
        where: { teacherId: id, startAt: { gte: period.from, lt: period.to } },
        include: {
          link: {
            select: {
              pricePerLesson: true,
              teacherPayType: true,
              teacherPayValue: true,
              student: { select: { fullName: true } },
            },
          },
        },
        orderBy: { startAt: 'desc' },
      }),
      this.prisma.teacherPayout.findMany({
        where: { teacherId: id },
        orderBy: { paidAt: 'desc' },
        take: 30,
      }),
      this.teachers(month, ledger),
    ]);
    const now = new Date();

    return {
      ...list.find((t) => t.id === id)!,
      bio: teacher.bio,
      timezone: teacher.timezone,
      money: ledger.teachers.find((t) => t.teacherId === id) ?? null,
      month: period.label,
      students: teacher.links.map((link) => {
        const completed = link.lessons.filter(
          (l) => l.status === LessonStatus.COMPLETED,
        );
        const monthCompleted = completed.filter(
          (l) => l.startAt >= period.from && l.startAt < period.to,
        ).length;
        const next = link.lessons
          .filter((l) => l.status === LessonStatus.SCHEDULED && l.startAt > now)
          .at(-1);
        return {
          linkId: link.id,
          student: link.student,
          status: link.status,
          since: link.createdAt,
          archivedAt: link.archivedAt,
          pricePerLesson: link.pricePerLesson,
          teacherPayType: link.teacherPayType,
          teacherPayValue: link.teacherPayValue,
          teacherPayPerLesson: teacherPayFor(link),
          lessonsThisMonth: monthCompleted,
          lastLessonAt: completed[0]?.startAt ?? null,
          nextLessonAt: next?.startAt ?? null,
        };
      }),
      // Не «lessons»: это имя уже занято счётчиками занятий из строки списка
      lessonList: lessons.map((l) => {
        const amounts = lessonAmounts(l, l.link);
        return {
          id: l.id,
          startAt: l.startAt,
          endAt: l.endAt,
          status: l.status,
          subject: l.subject,
          studentName: l.link.student.fullName,
          charge: l.status === LessonStatus.COMPLETED ? amounts.charge : null,
          pay: l.status === LessonStatus.COMPLETED ? amounts.pay : null,
        };
      }),
      payouts,
    };
  }

  private async teacherOrThrow(id: string) {
    const teacher = await this.prisma.teacherProfile.findUnique({
      where: { id },
      select: { id: true, userId: true, status: true },
    });
    if (!teacher) throw new NotFoundException('Преподаватель не найден');
    return teacher;
  }

  async approve(id: string) {
    const teacher = await this.teacherOrThrow(id);
    await this.prisma.teacherProfile.update({
      where: { id },
      data: {
        status: TeacherStatus.APPROVED,
        approvedAt: new Date(),
        dismissedAt: null,
      },
    });
    this.access.forget(teacher.userId);
    return { ok: true };
  }

  /**
   * Увольнение: вход закрывается сразу (сессии гасятся, чат отключается),
   * пары уходят в архив — ученики сохраняют историю и потом прикрепляются
   * к новому преподавателю по коду приглашения. Переписка, занятия и
   * деньги остаются в кабинете руководителя.
   */
  async dismiss(adminUserId: string, id: string) {
    const teacher = await this.teacherOrThrow(id);
    if (teacher.userId === adminUserId) {
      throw new ForbiddenException('Нельзя уволить самого себя');
    }
    await this.prisma.teacherProfile.update({
      where: { id },
      data: { status: TeacherStatus.DISMISSED, dismissedAt: new Date() },
    });
    this.access.forget(teacher.userId);

    const active = await this.prisma.teacherStudentLink.findMany({
      where: { teacherId: id, status: { not: LinkStatus.ARCHIVED } },
      select: { id: true },
    });
    for (const link of active) await this.links.archiveByAdmin(link.id);
    // Неиспользованные коды приглашения больше никого не должны привязать
    await this.prisma.invite.deleteMany({
      where: { teacherId: id, usedAt: null },
    });

    await this.prisma.refreshToken.updateMany({
      where: { userId: teacher.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    this.realtime.disconnectUser(teacher.userId);
    return { ok: true, archivedLinks: active.length };
  }

  /**
   * Руководитель сам отмечает занятие проведённым или отменённым —
   * например, если уволенный преподаватель не успел отметить прошедшие
   * занятия: иначе они навсегда остались бы «запланированными» и не
   * попали бы ни в оплату ученика, ни в выплату преподавателю.
   */
  async settleLesson(lessonId: string, outcome: 'COMPLETED' | 'CANCELLED') {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { startAt: true, endAt: true, link: { select: PRICING_SELECT } },
    });
    if (!lesson) throw new NotFoundException('Занятие не найдено');
    if (outcome === 'COMPLETED' && lesson.endAt > new Date())
      throw new BadRequestException('Занятие ещё не закончилось');
    const { count } = await this.prisma.lesson.updateMany({
      where: {
        id: lessonId,
        startAt: lesson.startAt,
        status: LessonStatus.SCHEDULED,
      },
      data:
        outcome === 'COMPLETED'
          ? {
              status: LessonStatus.COMPLETED,
              ...completionSnapshot(lesson.link),
            }
          : { status: LessonStatus.CANCELLED },
    });
    if (!count) {
      throw new BadRequestException(
        'Отметить можно только запланированное занятие',
      );
    }
    return { ok: true };
  }

  /**
   * Сброс пароля руководителем: временный пароль показывается один раз,
   * все сессии пользователя закрываются. Почты для восстановления пока
   * нет, поэтому забытый пароль иначе не вернуть.
   */
  async resetPassword(
    adminUserId: string,
    target: { teacherId?: string; studentId?: string },
  ) {
    const profile = target.teacherId
      ? await this.prisma.teacherProfile.findUnique({
          where: { id: target.teacherId },
          select: { userId: true, user: { select: { email: true } } },
        })
      : await this.prisma.studentProfile.findUnique({
          where: { id: target.studentId },
          select: { userId: true, user: { select: { email: true } } },
        });
    if (!profile) throw new NotFoundException('Пользователь не найден');
    if (!profile.userId) {
      throw new BadRequestException('У этого ученика нет своего входа');
    }
    if (profile.userId === adminUserId) {
      throw new BadRequestException(
        'Свой пароль меняйте в профиле — там нужен текущий пароль',
      );
    }
    const password = temporaryPassword();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: profile.userId },
        data: { passwordHash: await hashPassword(password) },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: profile.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    this.realtime.disconnectUser(profile.userId);
    return { email: profile.user?.email ?? null, temporaryPassword: password };
  }

  async setPricing(linkId: string, dto: SetPricingDto) {
    if (
      dto.teacherPayType === PayType.PERCENT &&
      dto.teacherPayValue !== null &&
      dto.teacherPayValue > 100
    ) {
      throw new BadRequestException('Процент — не больше 100');
    }
    if ((dto.teacherPayType === null) !== (dto.teacherPayValue === null)) {
      throw new BadRequestException(
        'Укажите и способ оплаты преподавателю, и сумму',
      );
    }
    const link = await this.prisma.teacherStudentLink.findUnique({
      where: { id: linkId },
      select: { id: true },
    });
    if (!link) throw new NotFoundException('Пара не найдена');

    const pricing = {
      pricePerLesson: dto.pricePerLesson,
      teacherPayType: dto.teacherPayType,
      teacherPayValue: dto.teacherPayValue,
    };
    await this.prisma.$transaction(async (tx) => {
      // Смена ставки и автоматический снимок цен не должны чередоваться.
      await lockKey(tx, 'schedule:close-due');
      await tx.teacherStudentLink.update({
        where: { id: linkId },
        data: pricing,
      });
      // Проведённые занятия без снимка цен получают цены сейчас — иначе
      // они пересчитывались бы при каждой следующей смене цены
      await tx.lesson.updateMany({
        where: {
          linkId,
          status: LessonStatus.COMPLETED,
          chargeAmount: null,
        },
        data: { chargeAmount: pricing.pricePerLesson },
      });
      // Доля преподавателя: фиксированная — как есть; процент — от цены
      // именно этого занятия (снимок мог быть сделан по старой цене)
      if (
        pricing.teacherPayType === PayType.PERCENT &&
        pricing.teacherPayValue !== null
      ) {
        await tx.$executeRaw`
            UPDATE "Lesson"
            SET "teacherPayAmount" = ROUND("chargeAmount" * ${pricing.teacherPayValue}::numeric / 100)
            WHERE "linkId" = ${linkId}
              AND "status" = 'COMPLETED'
              AND "teacherPayAmount" IS NULL
              AND "chargeAmount" IS NOT NULL`;
      } else {
        await tx.lesson.updateMany({
          where: {
            linkId,
            status: LessonStatus.COMPLETED,
            teacherPayAmount: null,
          },
          data: { teacherPayAmount: teacherPayFor(pricing) },
        });
      }
    });
    return { ok: true, teacherPayPerLesson: teacherPayFor(pricing) };
  }

  async students(month?: string) {
    const [students, ledger] = await Promise.all([
      this.prisma.studentProfile.findMany({
        include: {
          user: { select: { email: true, lastSeenAt: true } },
          links: {
            include: {
              teacher: { select: { id: true, fullName: true } },
              lessons: {
                where: { status: LessonStatus.COMPLETED },
                select: { startAt: true },
                orderBy: { startAt: 'desc' },
                take: 1,
              },
            },
          },
        },
        orderBy: { fullName: 'asc' },
      }),
      this.finance.ledger(month),
    ]);
    const money = new Map(ledger.students.map((s) => [s.studentId, s]));
    return students.map((s) => ({
      id: s.id,
      fullName: s.fullName,
      grade: s.grade,
      email: s.user?.email ?? null,
      lastSeenAt: s.user?.lastSeenAt ?? null,
      teachers: s.links.map((l) => ({
        linkId: l.id,
        teacherId: l.teacher.id,
        name: l.teacher.fullName,
        status: l.status,
      })),
      lastLessonAt:
        s.links
          .map((l) => l.lessons[0]?.startAt)
          .filter((d): d is Date => Boolean(d))
          .sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
      lessonsThisMonth: money.get(s.id)?.lessons ?? 0,
      balance: money.get(s.id)?.balance ?? 0,
    }));
  }

  async student(id: string) {
    const student = await this.prisma.studentProfile.findUnique({
      where: { id },
      include: {
        user: { select: { email: true, lastSeenAt: true, createdAt: true } },
        links: {
          include: { teacher: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'desc' },
        },
        payments: { orderBy: { paidAt: 'desc' }, take: 50 },
        specialWorks: {
          where: { type: 'MOCK_EXAM', status: SpecialWorkStatus.CHECKED },
          select: {
            id: true,
            title: true,
            subject: true,
            score: true,
            maxScore: true,
            checkedAt: true,
            teacher: { select: { fullName: true } },
          },
          orderBy: { checkedAt: 'desc' },
          take: 30,
        },
        checkIns: {
          orderBy: { weekStart: 'desc' },
          take: 20,
          include: {
            link: { select: { teacher: { select: { fullName: true } } } },
          },
        },
      },
    });
    if (!student) throw new NotFoundException('Ученик не найден');

    const [lessons, ledger] = await Promise.all([
      this.prisma.lesson.findMany({
        where: { link: { studentId: id } },
        include: {
          teacher: { select: { fullName: true } },
          link: {
            select: {
              pricePerLesson: true,
              teacherPayType: true,
              teacherPayValue: true,
            },
          },
        },
        orderBy: { startAt: 'desc' },
        take: 60,
      }),
      this.finance.ledger(),
    ]);

    return {
      id: student.id,
      fullName: student.fullName,
      grade: student.grade,
      email: student.user?.email ?? null,
      registeredAt: student.user?.createdAt ?? student.createdAt,
      lastSeenAt: student.user?.lastSeenAt ?? null,
      money: ledger.students.find((s) => s.studentId === id) ?? null,
      links: student.links.map((l) => ({
        linkId: l.id,
        teacher: l.teacher,
        status: l.status,
        since: l.createdAt,
        archivedAt: l.archivedAt,
        pricePerLesson: l.pricePerLesson,
        teacherPayType: l.teacherPayType,
        teacherPayValue: l.teacherPayValue,
        teacherPayPerLesson: teacherPayFor(l),
      })),
      lessons: lessons.map((l) => ({
        id: l.id,
        startAt: l.startAt,
        status: l.status,
        subject: l.subject,
        teacherName: l.teacher.fullName,
        charge:
          l.status === LessonStatus.COMPLETED
            ? lessonAmounts(l, l.link).charge
            : null,
      })),
      payments: student.payments,
      mockExams: student.specialWorks,
      checkIns: student.checkIns.map((c) => ({
        id: c.id,
        weekStart: c.weekStart,
        teacherName: c.link.teacher.fullName,
        reportedLessons: c.reportedLessons,
        rating: c.rating,
        comment: c.comment,
      })),
    };
  }

  /** Главная кабинета: цифры по центру за месяц */
  async overview(month?: string) {
    const [ledger, pending, approved, activeStudents] = await Promise.all([
      this.finance.ledger(month),
      this.prisma.teacherProfile.count({
        where: { status: TeacherStatus.PENDING },
      }),
      this.prisma.teacherProfile.count({
        where: { status: TeacherStatus.APPROVED },
      }),
      this.prisma.teacherStudentLink
        .findMany({
          where: { status: LinkStatus.ACTIVE },
          select: { studentId: true },
          distinct: ['studentId'],
        })
        .then((rows) => rows.length),
    ]);
    return {
      month: ledger.month,
      teachers: { approved, pending },
      activeStudents,
      money: ledger.totals,
    };
  }
}
