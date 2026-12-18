import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { percentOf, workMax } from '../common/scoring';
import { PrismaService } from '../prisma/prisma.service';

const workFields = {
  id: true,
  title: true,
  createdAt: true,
  dueAt: true,
  submittedAt: true,
  status: true,
  teacher: { select: { id: true, fullName: true } },
} as const;

// В платеже нет номера урока. Распределение всегда по всей истории ученика,
// даже если открыт отчёт за короткий период или сменился преподаватель.
export function allocatePayments(costs: (number | null)[], received: number) {
  let balance = received;
  const covered = costs.map((cost) => {
    if (cost === null) return null;
    const paid = Math.min(Math.max(0, balance), cost);
    balance -= cost;
    return paid;
  });
  return { covered, balance, charged: received - balance };
}

@Injectable()
export class ParentReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
  ) {}

  async forStudent(userId: string) {
    const studentId = await this.profiles.getStudentProfileId(userId);
    const where = { studentId };
    const [student, lessons, payments, homework, works, training] =
      await this.prisma.$transaction(
        [
          this.prisma.studentProfile.findUniqueOrThrow({
            where: { id: studentId },
            select: { fullName: true, grade: true },
          }),
          this.prisma.lesson.findMany({
            where: { link: where },
            orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              subject: true,
              startAt: true,
              endAt: true,
              status: true,
              slotOccurrence: true,
              teacher: { select: { fullName: true } },
              chargeAmount: true,
              link: { select: { pricePerLesson: true } },
            },
          }),
          this.prisma.studentPayment.findMany({
            where,
            select: { id: true, amount: true, paidAt: true },
            orderBy: { paidAt: 'desc' },
          }),
          this.prisma.homework.findMany({
            where,
            select: {
              ...workFields,
              grade: true,
              topics: true,
              training: { select: { score: true, maxScore: true } },
            },
            orderBy: { createdAt: 'desc' },
          }),
          this.prisma.specialWork.findMany({
            where,
            select: {
              ...workFields,
              checkedAt: true,
              score: true,
              maxScore: true,
              scale: true,
              type: true,
              topics: true,
              subject: true,
            },
            orderBy: { createdAt: 'desc' },
          }),
          this.prisma.training.findMany({
            where: { ...where, homeworkId: null, specialWorkId: null },
            select: { ...workFields, score: true, maxScore: true },
            orderBy: { createdAt: 'desc' },
          }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

    const costs = lessons.map((l) =>
      l.status === 'COMPLETED'
        ? (l.chargeAmount ?? l.link.pricePerLesson)
        : null,
    );
    const received = payments.reduce((sum, p) => sum + p.amount, 0);
    const { covered, charged, balance } = allocatePayments(costs, received);
    return {
      student,
      asOf: new Date(),
      payments,
      totals: { received, charged, balance },
      lessons: lessons.map((l, i) => ({
        id: l.id,
        subject: l.subject,
        teacher: l.teacher.fullName,
        startAt: l.startAt,
        endAt: l.endAt,
        status: l.status,
        movedFrom: l.slotOccurrence,
        cost: costs[i],
        covered: covered[i],
      })),
      homework: homework.map(({ training, ...h }) => ({
        ...h,
        score: training?.score ?? null,
        maxScore: training?.maxScore ?? null,
      })),
      works: works.map(({ scale, ...w }) => ({
        ...w,
        maxScore: workMax({ ...w, scale }),
        percent: w.status === 'CHECKED' ? percentOf({ ...w, scale }) : null,
      })),
      training,
    };
  }
}
