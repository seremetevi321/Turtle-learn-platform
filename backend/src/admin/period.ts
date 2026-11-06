import { BadRequestException } from '@nestjs/common';
import {
  DEFAULT_TIMEZONE,
  addDays,
  isoWeekday,
  monthRangeInZone,
  wallClockAt,
  zonedToUtc,
} from '../common/timezone';

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Отчёты руководителя — по московскому времени */
export const ADMIN_TZ = DEFAULT_TIMEZONE;

/** «2026-10» → границы месяца; без параметра — текущий месяц */
export function monthPeriod(month?: string) {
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
    const now = wallClockAt(new Date(), ADMIN_TZ);
    year = now.year;
    mon = now.month;
  }
  const { start, end } = monthRangeInZone(year, mon, ADMIN_TZ);
  return {
    from: start,
    to: end,
    label: `${year}-${String(mon).padStart(2, '0')}`,
  };
}

/** Понедельник 00:00 (по Москве) той недели, в которую попадает момент */
export function weekStart(instant: Date): Date {
  const w = wallClockAt(instant, ADMIN_TZ);
  const monday = addDays(w, 1 - isoWeekday(w.year, w.month, w.day));
  return zonedToUtc({ ...monday, hour: 0, minute: 0 }, ADMIN_TZ);
}

export function addWeeks(date: Date, weeks: number): Date {
  const w = wallClockAt(date, ADMIN_TZ);
  const d = addDays(w, weeks * 7);
  return zonedToUtc({ ...d, hour: 0, minute: 0 }, ADMIN_TZ);
}
