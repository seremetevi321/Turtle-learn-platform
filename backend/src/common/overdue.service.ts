import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HomeworkStatus, SpecialWorkStatus } from '@prisma/client';

/**
 * Как часто реально писать в базу для одного и того же круга работ.
 * Колокольчик опрашивает сервер раз в минуту из каждой вкладки — без
 * этого ограничения каждый опрос давал два UPDATE по таблицам работ.
 * Минута устаревания для статуса «просрочено» никому не мешает.
 */
const REFRESH_INTERVAL_MS = 60_000;
const MAX_TRACKED_SCOPES = 10_000;

/**
 * Перевод просроченных работ в статус OVERDUE.
 *
 * Статус хранится в базе, а не вычисляется на лету, потому что по нему
 * идут выборки и счётчики. Но тогда его нужно освежать перед КАЖДЫМ чтением,
 * иначе получается так: ученик не заходил на страницу домашки — и ни лента
 * уведомлений, ни статистика о просрочке не знают. Поэтому пересчёт живёт
 * в общем сервисе, а не внутри одного модуля.
 */
@Injectable()
export class OverdueService {
  private readonly lastRun = new Map<string, number>();

  constructor(private readonly prisma: PrismaService) {}

  /** Обе сущности сразу: вызывающему почти всегда нужны и ДЗ, и спецработы */
  async refresh(where: { teacherId?: string; studentId?: string }) {
    const key = `${where.teacherId ?? ''}|${where.studentId ?? ''}`;
    const last = this.lastRun.get(key);
    if (last && Date.now() - last < REFRESH_INTERVAL_MS) return;
    if (this.lastRun.size > MAX_TRACKED_SCOPES) this.lastRun.clear();
    this.lastRun.set(key, Date.now());

    const now = new Date();
    await Promise.all([
      this.prisma.homework.updateMany({
        where: {
          ...where,
          status: HomeworkStatus.ASSIGNED,
          dueAt: { lt: now },
        },
        data: { status: HomeworkStatus.OVERDUE },
      }),
      this.prisma.specialWork.updateMany({
        where: {
          ...where,
          status: SpecialWorkStatus.ASSIGNED,
          dueAt: { lt: now },
        },
        data: { status: SpecialWorkStatus.OVERDUE },
      }),
    ]);
  }
}
