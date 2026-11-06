import { BadRequestException, Injectable } from '@nestjs/common';
import { LessonStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { lessonAmounts } from '../common/pricing';
import { monthPeriod } from './period';
import { StudentPaymentDto, TeacherPayoutDto } from './dto/admin.dto';

export interface TeacherLedger {
  teacherId: string;
  name: string;
  /** За выбранный месяц */
  lessons: number;
  charged: number;
  accrued: number;
  paidOut: number;
  /** За всё время: начислено минус выплачено — сколько вы должны */
  owed: number;
  unpricedLessons: number;
}

export interface StudentLedger {
  studentId: string;
  name: string;
  lessons: number;
  charged: number;
  paid: number;
  /** За всё время: оплачено минус стоимость проведённых занятий (минус — долг) */
  balance: number;
  unpricedLessons: number;
}

/**
 * Деньги центра: ученики платят руководителю, руководитель платит
 * преподавателям за проведённые занятия.
 *
 * Начисления считаются по проведённым занятиям: стоимость для ученика и
 * доля преподавателя берутся из снимка, сделанного при проведении, а если
 * его нет — по текущим ценам пары. Занятие без цен попадает в «без цены»,
 * чтобы руководитель видел, где цены ещё не заданы.
 */
@Injectable()
export class AdminFinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async ledger(month?: string) {
    const period = monthPeriod(month);
    const [lessons, payments, payouts, teachers, students] = await Promise.all([
      this.prisma.lesson.findMany({
        where: { status: LessonStatus.COMPLETED },
        select: {
          startAt: true,
          teacherId: true,
          chargeAmount: true,
          teacherPayAmount: true,
          link: {
            select: {
              studentId: true,
              pricePerLesson: true,
              teacherPayType: true,
              teacherPayValue: true,
            },
          },
        },
      }),
      this.prisma.studentPayment.findMany({
        select: { studentId: true, amount: true, paidAt: true },
      }),
      this.prisma.teacherPayout.findMany({
        select: { teacherId: true, amount: true, paidAt: true },
      }),
      this.prisma.teacherProfile.findMany({
        select: { id: true, fullName: true },
      }),
      this.prisma.studentProfile.findMany({
        select: { id: true, fullName: true },
      }),
    ]);

    const inMonth = (d: Date) => d >= period.from && d < period.to;
    const byTeacher = new Map<string, TeacherLedger>(
      teachers.map((t) => [
        t.id,
        {
          teacherId: t.id,
          name: t.fullName,
          lessons: 0,
          charged: 0,
          accrued: 0,
          paidOut: 0,
          owed: 0,
          unpricedLessons: 0,
        },
      ]),
    );
    const byStudent = new Map<string, StudentLedger>(
      students.map((s) => [
        s.id,
        {
          studentId: s.id,
          name: s.fullName,
          lessons: 0,
          charged: 0,
          paid: 0,
          balance: 0,
          unpricedLessons: 0,
        },
      ]),
    );

    for (const lesson of lessons) {
      const { charge, pay } = lessonAmounts(lesson, lesson.link);
      const t = byTeacher.get(lesson.teacherId);
      const s = byStudent.get(lesson.link.studentId);
      if (t) {
        t.owed += pay ?? 0;
        if (inMonth(lesson.startAt)) {
          t.lessons += 1;
          t.charged += charge ?? 0;
          t.accrued += pay ?? 0;
          if (charge === null || pay === null) t.unpricedLessons += 1;
        }
      }
      if (s) {
        s.balance -= charge ?? 0;
        if (inMonth(lesson.startAt)) {
          s.lessons += 1;
          s.charged += charge ?? 0;
          if (charge === null) s.unpricedLessons += 1;
        }
      }
    }
    for (const p of payments) {
      const s = byStudent.get(p.studentId);
      if (!s) continue;
      s.balance += p.amount;
      if (inMonth(p.paidAt)) s.paid += p.amount;
    }
    for (const p of payouts) {
      const t = byTeacher.get(p.teacherId);
      if (!t) continue;
      t.owed -= p.amount;
      if (inMonth(p.paidAt)) t.paidOut += p.amount;
    }

    const teacherRows = [...byTeacher.values()];
    const studentRows = [...byStudent.values()];
    const sum = <T>(rows: T[], f: (r: T) => number) =>
      rows.reduce((acc, r) => acc + f(r), 0);

    return {
      month: period.label,
      totals: {
        lessons: sum(teacherRows, (t) => t.lessons),
        charged: sum(teacherRows, (t) => t.charged),
        received: sum(studentRows, (s) => s.paid),
        accrued: sum(teacherRows, (t) => t.accrued),
        paidOut: sum(teacherRows, (t) => t.paidOut),
        /** Доход центра за месяц: стоимость занятий минус доля преподавателей */
        margin:
          sum(teacherRows, (t) => t.charged) -
          sum(teacherRows, (t) => t.accrued),
        owedToTeachers: sum(teacherRows, (t) => Math.max(t.owed, 0)),
        studentDebt: sum(studentRows, (s) => Math.max(-s.balance, 0)),
        unpricedLessons: sum(teacherRows, (t) => t.unpricedLessons),
      },
      teachers: teacherRows
        .filter((t) => t.lessons || t.owed || t.paidOut)
        .sort((a, b) => b.accrued - a.accrued),
      students: studentRows
        .filter((s) => s.lessons || s.paid || s.balance)
        .sort((a, b) => a.balance - b.balance),
    };
  }

  /** Записи о деньгах за месяц: кто и когда заплатил, кому и когда выплачено */
  async records(month?: string) {
    const period = monthPeriod(month);
    const where = { paidAt: { gte: period.from, lt: period.to } };
    const [payments, payouts] = await Promise.all([
      this.prisma.studentPayment.findMany({
        where,
        include: { student: { select: { fullName: true } } },
        orderBy: { paidAt: 'desc' },
      }),
      this.prisma.teacherPayout.findMany({
        where,
        include: { teacher: { select: { fullName: true } } },
        orderBy: { paidAt: 'desc' },
      }),
    ]);
    return { payments, payouts };
  }

  async addPayment(dto: StudentPaymentDto) {
    const student = await this.prisma.studentProfile.findUnique({
      where: { id: dto.studentId },
      select: { id: true },
    });
    if (!student) throw new BadRequestException('Ученик не найден');
    return this.prisma.studentPayment.create({
      data: {
        studentId: dto.studentId,
        amount: dto.amount,
        paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
        note: dto.note?.trim() || null,
      },
    });
  }

  async addPayout(dto: TeacherPayoutDto) {
    const teacher = await this.prisma.teacherProfile.findUnique({
      where: { id: dto.teacherId },
      select: { id: true },
    });
    if (!teacher) throw new BadRequestException('Преподаватель не найден');
    return this.prisma.teacherPayout.create({
      data: {
        teacherId: dto.teacherId,
        amount: dto.amount,
        paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
        note: dto.note?.trim() || null,
      },
    });
  }

  async removePayment(id: string) {
    await this.prisma.studentPayment.deleteMany({ where: { id } });
    return { ok: true };
  }

  async removePayout(id: string) {
    await this.prisma.teacherPayout.deleteMany({ where: { id } });
    return { ok: true };
  }
}
