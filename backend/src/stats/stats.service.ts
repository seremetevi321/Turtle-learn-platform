import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { OverdueService } from '../common/overdue.service';
import { SCALE_MAX, percentOf } from '../common/scoring';
import {
  HomeworkStatus,
  LessonStatus,
  SpecialWorkStatus,
} from '@prisma/client';

function round(value: number) {
  return Math.round(value);
}

/**
 * Успеваемость одного ученика.
 *
 * Главное здесь — не средний балл сам по себе, а «пробелы»: темы, по которым
 * ученик стабильно набирает меньше. Поэтому каждая работа раскладывается по
 * своим темам, и процент усредняется внутри темы, а не по всем работам сразу.
 */
@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly overdue: OverdueService,
  ) {}

  /** Статистика ученика глазами преподавателя — по конкретной паре */
  async forLink(teacherUserId: string, linkId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const link = await this.profiles.assertLinkParticipant(linkId, teacherId, {
      allowArchived: true,
    });
    return this.build(link.studentId, link.id, teacherId);
  }

  /** Та же статистика глазами самого ученика — по всем его преподавателям */
  async forStudent(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    return this.build(studentId);
  }

  private async build(studentId: string, linkId?: string, teacherId?: string) {
    // Статусы просрочки освежаем до подсчётов, иначе просроченное задание
    // будет числиться как «не сдано»
    await this.overdue.refresh({ studentId });

    const [homework, specialWorks, lessons] = await Promise.all([
      this.prisma.homework.findMany({
        // У Homework нет linkId, поэтому пару ограничиваем преподавателем:
        // иначе в статистику по одной паре попали бы задания других
        // репетиторов этого ученика — и цифры, и их темы
        where: { studentId, ...(teacherId ? { teacherId } : {}) },
        select: {
          id: true,
          status: true,
          topics: true,
          dueAt: true,
          submittedAt: true,
          grade: true,
        },
      }),
      this.prisma.specialWork.findMany({
        where: { studentId, ...(linkId ? { linkId } : {}) },
        select: {
          id: true,
          title: true,
          type: true,
          status: true,
          score: true,
          maxScore: true,
          scale: true,
          topics: true,
          subject: true,
          checkedAt: true,
        },
        orderBy: { checkedAt: 'asc' },
      }),
      linkId
        ? this.prisma.lesson.findMany({
            where: { linkId },
            select: { status: true, startAt: true },
          })
        : this.prisma.lesson.findMany({
            where: { link: { studentId } },
            select: { status: true, startAt: true },
          }),
    ]);

    const countBy = <T extends string>(items: { status: T }[], status: T) =>
      items.filter((i) => i.status === status).length;

    // Сдал ли вовремя: учитываем только задания со сроком, иначе доля врёт
    const withDue = homework.filter(
      (h) => h.dueAt && (h.submittedAt || h.dueAt <= new Date()),
    );
    const onTime = withDue.filter(
      (h) => h.submittedAt && h.submittedAt <= (h.dueAt as Date),
    ).length;

    const checkedWorks = specialWorks.filter(
      (w) => w.status === SpecialWorkStatus.CHECKED && w.score !== null,
    );
    const percents = checkedWorks
      .map((w) => percentOf(w))
      .filter((p): p is number => p !== null);

    // ── Пробелы по темам ──────────────────────────────────────────
    // Тема получает процент каждой работы, в которой она указана.
    const byTopic = new Map<string, number[]>();
    for (const work of checkedWorks) {
      const percent = percentOf(work);
      if (percent === null) continue;
      for (const topic of work.topics) {
        byTopic.set(topic, [...(byTopic.get(topic) ?? []), percent]);
      }
    }
    // Оценка ДЗ — свободный текст; школьная отметка 2–5 переводится в процент
    // (5 → 100%, 4 → 80% …), прочие пометки («зачёт», «см. комментарий») — нет
    for (const hw of homework) {
      const percent = homeworkPercent(hw.status, hw.grade);
      if (percent === null) continue;
      for (const topic of hw.topics) {
        byTopic.set(topic, [...(byTopic.get(topic) ?? []), percent]);
      }
    }
    const topics = [...byTopic.entries()]
      .map(([topic, values]) => ({
        topic,
        works: values.length,
        averagePercent: round(
          values.reduce((a, b) => a + b, 0) / values.length,
        ),
      }))
      .sort((a, b) => a.averagePercent - b.averagePercent);

    // Темы, которые встречались в заданиях, но ещё ни разу не оценивались
    const gradedTopics = new Set(topics.map((t) => t.topic));
    const untouchedTopics = [
      ...new Set(
        [...homework, ...specialWorks]
          .flatMap((item) => item.topics)
          .filter((topic) => !gradedTopics.has(topic)),
      ),
    ];

    const now = new Date();

    return {
      homework: {
        total: homework.length,
        assigned: countBy(homework, HomeworkStatus.ASSIGNED),
        submitted: countBy(homework, HomeworkStatus.SUBMITTED),
        checked: countBy(homework, HomeworkStatus.CHECKED),
        overdue: countBy(homework, HomeworkStatus.OVERDUE),
        /** Доля сданных в срок среди заданий со сроком, % */
        onTimeRate: withDue.length
          ? round((onTime / withDue.length) * 100)
          : null,
      },
      specialWork: {
        total: specialWorks.length,
        checked: checkedWorks.length,
        waiting: countBy(specialWorks, SpecialWorkStatus.SUBMITTED),
        overdue: countBy(specialWorks, SpecialWorkStatus.OVERDUE),
        averagePercent: percents.length
          ? round(percents.reduce((a, b) => a + b, 0) / percents.length)
          : null,
        bestPercent: percents.length ? Math.max(...percents) : null,
        /** Насколько последний результат отличается от первого, п.п. */
        deltaPercent:
          percents.length > 1
            ? percents[percents.length - 1] - percents[0]
            : null,
      },
      lessons: {
        completed: countBy(lessons, LessonStatus.COMPLETED),
        cancelled: countBy(lessons, LessonStatus.CANCELLED),
        upcoming: lessons.filter(
          (l) => l.status === LessonStatus.SCHEDULED && l.startAt > now,
        ).length,
      },
      topics,
      untouchedTopics,
      trend: checkedWorks.map((w) => ({
        id: w.id,
        title: w.title,
        subject: w.subject,
        type: w.type,
        percent: percentOf(w),
        score: w.score,
        maxScore: w.maxScore ?? SCALE_MAX[w.scale],
        checkedAt: w.checkedAt,
      })),
    };
  }
}

function homeworkPercent(status: HomeworkStatus, grade: string | null) {
  if (status !== HomeworkStatus.CHECKED || !grade) return null;
  const mark = /^\s*([2-5])\s*([+-])?\s*$/.exec(grade);
  return mark ? Number(mark[1]) * 20 : null;
}
