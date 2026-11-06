/**
 * Работа с часовым поясом преподавателя без сторонних библиотек.
 *
 * Постоянный слот «вторник 17:00» — это время на часах преподавателя, а не
 * момент в UTC. Раньше даты собирались через setHours, то есть в поясе
 * процесса сервера: в Docker это UTC, и урок «в 17:00» оказывался в 20:00
 * по Москве. Здесь стенное время в заданном поясе честно переводится в
 * момент времени — с учётом перехода на летнее время там, где он есть.
 */

export const DEFAULT_TIMEZONE = 'Europe/Moscow';

/** Проверка, что строка — известный среде IANA-пояс */
export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

interface WallClock {
  year: number;
  month: number; // 1..12
  day: number;
  hour: number;
  minute: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(tz, f);
  }
  return f;
}

/** Что показывают часы в поясе tz в момент instant */
export function wallClockAt(instant: Date, tz: string): WallClock {
  const parts = formatter(tz).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
  };
}

/** Смещение пояса относительно UTC в момент instant, в миллисекундах */
function offsetMs(instant: number, tz: string): number {
  const w = wallClockAt(new Date(instant), tz);
  const seconds = Number(
    formatter(tz)
      .formatToParts(new Date(instant))
      .find((p) => p.type === 'second')?.value ?? 0,
  );
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, seconds);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * Стенное время в поясе tz → момент времени.
 * Две итерации нужны на границе перехода на летнее время: смещение,
 * посчитанное по «наивной» догадке, может отличаться от итогового.
 */
export function zonedToUtc(wall: WallClock, tz: string): Date {
  const naive = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
  );
  const first = naive - offsetMs(naive, tz);
  const second = naive - offsetMs(first, tz);
  return new Date(second);
}

/** ISO-день недели календарной даты: 1 — понедельник … 7 — воскресенье */
export function isoWeekday(year: number, month: number, day: number): number {
  const sundayZero = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return ((sundayZero + 6) % 7) + 1;
}

/** Календарная дата +N дней (без часового пояса — это арифметика календаря) */
export function addDays(
  date: { year: number; month: number; day: number },
  days: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

/** Начало и конец календарного месяца в поясе tz — для финансовой сводки */
export function monthRangeInZone(year: number, month: number, tz: string) {
  const start = zonedToUtc({ year, month, day: 1, hour: 0, minute: 0 }, tz);
  const nextMonth =
    month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const end = zonedToUtc({ ...nextMonth, day: 1, hour: 0, minute: 0 }, tz);
  return { start, end };
}
