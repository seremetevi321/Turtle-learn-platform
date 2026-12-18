import { Injectable, NotFoundException } from '@nestjs/common';
import { LessonStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { lockKey } from '../common/advisory-lock';
import {
  DEFAULT_TIMEZONE,
  addDays,
  isoWeekday,
  wallClockAt,
  zonedToUtc,
} from '../common/timezone';
import { CreateSlotDto } from './dto/create-slot.dto';

/** На сколько недель вперёд раскладывать постоянное расписание */
const WEEKS_AHEAD = 8;

type SlotShape = {
  id: string;
  weekday: number;
  startMinutes: number;
  durationMinutes: number;
  subject: string | null;
  meetingUrl: string | null;
};

@Injectable()
export class SlotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
  ) {}

  async list(teacherUserId: string, linkId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    await this.profiles.assertLinkParticipant(linkId, teacherId, {
      allowArchived: true,
    });
    return this.prisma.recurringSlot.findMany({
      where: { linkId },
      orderBy: [{ weekday: 'asc' }, { startMinutes: 'asc' }],
    });
  }

  async create(teacherUserId: string, linkId: string, dto: CreateSlotDto) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    await this.profiles.assertLinkParticipant(linkId, teacherId);
    const timezone = await this.teacherTimezone(teacherId);

    // Слот и его уроки создаются вместе: раньше слот мог сохраниться,
    // а раскладка упасть — и в профиле висело расписание без занятий
    return this.prisma.$transaction(async (tx) => {
      const slot = await tx.recurringSlot.create({
        data: {
          linkId,
          weekday: dto.weekday,
          startMinutes: dto.startMinutes,
          durationMinutes: dto.durationMinutes ?? 60,
          subject: dto.subject,
          meetingUrl: dto.meetingUrl,
        },
      });
      const lessonsCreated = await this.materialize(
        tx,
        teacherId,
        linkId,
        slot,
        timezone,
      );
      return { slot, lessonsCreated };
    });
  }

  /**
   * Удаление слота убирает и его будущие запланированные уроки — иначе они
   * оставались в календаре «призраками» расписания, которого уже нет.
   * Прошедшие и проведённые не трогаем: это история и финансы.
   */
  async remove(teacherUserId: string, linkId: string, slotId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    await this.profiles.assertLinkParticipant(linkId, teacherId);

    const slot = await this.prisma.recurringSlot.findFirst({
      where: { id: slotId, linkId },
    });
    if (!slot) throw new NotFoundException('Слот не найден');

    // Под той же блокировкой, что и раскладка: иначе параллельное «продлить»
    // успело бы создать уроки этого слота, и после удаления они остались бы
    // в календаре без слота
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `slots:${teacherId}`);
      await lockKey(tx, `slots:${linkId}`);
      const removedLessons = await tx.lesson.deleteMany({
        where: {
          slotId,
          status: LessonStatus.SCHEDULED,
          startAt: { gt: new Date() },
          // ДЗ и спецработы, привязанные к уроку, не должны терять связь молча
          homeworks: { none: {} },
          specialWorks: { none: {} },
        },
      });
      await tx.recurringSlot.delete({ where: { id: slotId } });
      return { deleted: true, lessonsRemoved: removedLessons.count };
    });
  }

  /** Повторно разложить все слоты пары — кнопка «продлить расписание» */
  async regenerate(teacherUserId: string, linkId: string) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    await this.profiles.assertLinkParticipant(linkId, teacherId);
    const timezone = await this.teacherTimezone(teacherId);

    return this.prisma.$transaction(async (tx) => {
      const slots = await tx.recurringSlot.findMany({ where: { linkId } });
      let total = 0;
      for (const slot of slots) {
        total += await this.materialize(tx, teacherId, linkId, slot, timezone);
      }
      return { lessonsCreated: total };
    });
  }

  private async teacherTimezone(teacherId: string) {
    const teacher = await this.prisma.teacherProfile.findUnique({
      where: { id: teacherId },
      select: { timezone: true },
    });
    return teacher?.timezone ?? DEFAULT_TIMEZONE;
  }

  /**
   * Создаёт занятия по слоту на ближайшие недели в часовом поясе
   * преподавателя. Пропускает даты, где у пары уже есть занятие,
   * пересекающееся по времени, — а не только точно совпадающее по началу
   * (раньше ручной урок в 17:05 не мешал слоту в 17:00 создать второй).
   *
   * Вызывается внутри транзакции под блокировкой пары: параллельные
   * «продлить» и «создать слот» иначе создавали дубликаты.
   */
  private async materialize(
    tx: Prisma.TransactionClient,
    teacherId: string,
    linkId: string,
    slot: SlotShape,
    timezone: string,
  ) {
    // Блокировка по преподавателю: пересечения проверяются по всем его
    // ученикам, значит и раскладки разных пар не должны идти параллельно
    await lockKey(tx, `slots:${teacherId}`);
    await lockKey(tx, `slots:${linkId}`);

    const now = new Date();
    const today = wallClockAt(now, timezone);
    const hour = Math.floor(slot.startMinutes / 60);
    const minute = slot.startMinutes % 60;

    const starts: Date[] = [];
    for (let offset = 0; offset < WEEKS_AHEAD * 7; offset++) {
      const date = addDays(today, offset);
      if (isoWeekday(date.year, date.month, date.day) !== slot.weekday)
        continue;
      const startAt = zonedToUtc({ ...date, hour, minute }, timezone);
      if (startAt > now) starts.push(startAt);
    }
    if (starts.length === 0) return 0;

    const durationMs = slot.durationMinutes * 60_000;
    const windowEnd = new Date(
      starts[starts.length - 1].getTime() + durationMs,
    );

    // Все неотменённые уроки пары в окне раскладки — одним запросом
    // Пересечения — по всему расписанию преподавателя, а не только этой пары:
    // слот не должен ставить два занятия одновременно с разными учениками
    const existing = await tx.lesson.findMany({
      where: {
        teacherId,
        status: { not: LessonStatus.CANCELLED },
        startAt: { lt: windowEnd },
        endAt: { gt: starts[0] },
      },
      select: { startAt: true, endAt: true },
    });

    const exceptions = await tx.lesson.findMany({
      where: {
        teacherId,
        slotId: slot.id,
        OR: [
          { slotOccurrence: { in: starts } },
          {
            status: 'CANCELLED',
            slotOccurrence: null,
            startAt: { in: starts },
          },
        ],
      },
      select: { slotOccurrence: true, startAt: true },
    });
    const moved = new Set(
      exceptions.map((l) => (l.slotOccurrence ?? l.startAt).getTime()),
    );
    const fresh = starts.filter((startAt) => {
      if (moved.has(startAt.getTime())) return false;
      const endAt = startAt.getTime() + durationMs;
      return !existing.some(
        (l) =>
          l.startAt.getTime() < endAt && l.endAt.getTime() > startAt.getTime(),
      );
    });
    if (fresh.length === 0) return 0;

    await tx.lesson.createMany({
      data: fresh.map((startAt) => ({
        teacherId,
        linkId,
        slotId: slot.id,
        startAt,
        endAt: new Date(startAt.getTime() + durationMs),
        subject: slot.subject,
        meetingUrl: slot.meetingUrl,
      })),
    });

    return fresh.length;
  }
}
