import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { LessonStatus, LinkStatus } from '@prisma/client';
import { lessonAmounts } from '../common/pricing';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import {
  DEFAULT_TIMEZONE,
  monthRangeInZone,
  wallClockAt,
} from '../common/timezone';

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export interface FinanceLessonRow {
  lessonId: string;
  studentName: string;
  linkId: string;
  subject: string | null;
  startAt: Date;
  /** Ставка пары, зафиксированная в карточке ученика */
  rate: number | null;
  /** Что реально проставил преподаватель (null — не трогал) */
  paidAmount: number | null;
  /** Сумма, которая идёт в расчёт: paidAmount, иначе ставка */
  effectiveAmount: number;
  paymentNote: string | null;
}

export interface FinanceSummary {
  month: string;
  completedCount: number;
  cancelledCount: number;
  scheduledCount: number;
  earned: number;
  /** Сколько было бы по ставкам, без ручных правок — видно расхождение */
  expected: number;
  averagePerLesson: number;
  activeStudents: number;
  perStudent: {
    linkId: string;
    studentName: string;
    lessons: number;
    earned: number;
  }[];
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
  ) {}

  /**
   * Границы месяца в часовом поясе преподавателя.
   * Раньше «?month=abc» давал 500, «2026-13» молча превращался в январь
   * следующего года, а границы считались в поясе сервера — урок 1-го числа
   * в 01:00 по Москве попадал в прошлый месяц.
   */
  private monthRange(timezone: string, month?: string) {
    let year: number;
    let mon: number;
    if (month) {
      const match = MONTH_RE.exec(month);
      if (!match) {
        throw new BadRequestException(
          'Месяц указывается как ГГГГ-ММ, например 2026-10',
        );
      }
      year = Number(match[1]);
      mon = Number(match[2]);
    } else {
      const now = wallClockAt(new Date(), timezone);
      year = now.year;
      mon = now.month;
    }
    const { start, end } = monthRangeInZone(year, mon, timezone);
    const label = `${year}-${String(mon).padStart(2, '0')}`;
    return { from: start, to: end, label };
  }

  async getReport(teacherUserId: string, month?: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const teacher = await this.prisma.teacherProfile.findUnique({
      where: { id: teacherId },
      select: { timezone: true },
    });
    const { from, to, label } = this.monthRange(
      teacher?.timezone ?? DEFAULT_TIMEZONE,
      month,
    );

    const lessons = await this.prisma.lesson.findMany({
      where: { teacherId, startAt: { gte: from, lt: to } },
      include: { link: { include: { student: true } } },
      orderBy: { startAt: 'desc' },
    });

    const completed = lessons.filter(
      (l) => l.status === LessonStatus.COMPLETED,
    );

    // Оплату за занятия задаёт руководитель; преподаватель видит только
    // свою часть — сколько ученик платит центру, ему не показывается
    const rows: FinanceLessonRow[] = completed.map((l) => {
      const rate = lessonAmounts(l, l.link).pay;
      return {
        lessonId: l.id,
        linkId: l.linkId,
        studentName: l.link.student.fullName,
        subject: l.subject,
        startAt: l.startAt,
        rate,
        paidAmount: null,
        effectiveAmount: rate ?? 0,
        paymentNote: null,
      };
    });

    const earned = rows.reduce((sum, r) => sum + r.effectiveAmount, 0);
    const expected = rows.reduce((sum, r) => sum + (r.rate ?? 0), 0);

    // Группируем по паре, а не по имени: два ученика «Анна Иванова»
    // раньше сливались в одну строку
    const byStudent = new Map<
      string,
      { studentName: string; lessons: number; earned: number }
    >();
    for (const r of rows) {
      const current = byStudent.get(r.linkId) ?? {
        studentName: r.studentName,
        lessons: 0,
        earned: 0,
      };
      current.lessons += 1;
      current.earned += r.effectiveAmount;
      byStudent.set(r.linkId, current);
    }

    const activeStudents = await this.prisma.teacherStudentLink.count({
      where: { teacherId, status: LinkStatus.ACTIVE },
    });

    const summary: FinanceSummary = {
      month: label,
      completedCount: completed.length,
      cancelledCount: lessons.filter((l) => l.status === LessonStatus.CANCELLED)
        .length,
      scheduledCount: lessons.filter((l) => l.status === LessonStatus.SCHEDULED)
        .length,
      earned,
      expected,
      averagePerLesson: rows.length > 0 ? Math.round(earned / rows.length) : 0,
      activeStudents,
      perStudent: [...byStudent.entries()]
        .map(([linkId, v]) => ({ linkId, ...v }))
        .sort((a, b) => b.earned - a.earned),
    };

    return { summary, lessons: rows };
  }

  /**
   * Раньше сумму за занятие и ставку проставлял сам преподаватель. Теперь
   * деньги идут через руководителя, и оплату задаёт он — в кабинете
   * руководителя. Маршруты оставлены, чтобы старый интерфейс получил
   * понятный ответ, а не 404.
   */
  setPayment(): never {
    throw new ForbiddenException(
      'Оплату за занятия теперь указывает руководитель',
    );
  }

  setRate(): never {
    throw new ForbiddenException(
      'Оплату за занятия теперь указывает руководитель',
    );
  }
}
