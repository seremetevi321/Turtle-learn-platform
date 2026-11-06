import {
  addDays,
  isValidTimezone,
  isoWeekday,
  monthRangeInZone,
  wallClockAt,
  zonedToUtc,
} from './timezone';

describe('timezone', () => {
  it('17:00 по Москве — это 14:00 UTC (летнего времени в Москве нет)', () => {
    const d = zonedToUtc(
      { year: 2026, month: 10, day: 6, hour: 17, minute: 0 },
      'Europe/Moscow',
    );
    expect(d.toISOString()).toBe('2026-10-06T14:00:00.000Z');
  });

  it('учитывает переход на летнее время (Берлин, зима и лето)', () => {
    const winter = zonedToUtc(
      { year: 2026, month: 1, day: 15, hour: 17, minute: 0 },
      'Europe/Berlin',
    );
    const summer = zonedToUtc(
      { year: 2026, month: 7, day: 15, hour: 17, minute: 0 },
      'Europe/Berlin',
    );
    expect(winter.toISOString()).toBe('2026-01-15T16:00:00.000Z');
    expect(summer.toISOString()).toBe('2026-07-15T15:00:00.000Z');
  });

  it('пояс с восточным смещением через полночь (Владивосток, +10)', () => {
    const d = zonedToUtc(
      { year: 2026, month: 3, day: 2, hour: 8, minute: 30 },
      'Asia/Vladivostok',
    );
    expect(d.toISOString()).toBe('2026-03-01T22:30:00.000Z');
  });

  it('wallClockAt обратна zonedToUtc', () => {
    const wall = { year: 2026, month: 11, day: 20, hour: 9, minute: 45 };
    const back = wallClockAt(
      zonedToUtc(wall, 'Asia/Yekaterinburg'),
      'Asia/Yekaterinburg',
    );
    expect(back).toEqual(wall);
  });

  it('ISO-день недели', () => {
    expect(isoWeekday(2026, 10, 5)).toBe(1); // понедельник
    expect(isoWeekday(2026, 10, 11)).toBe(7); // воскресенье
  });

  it('addDays переходит через месяц и год', () => {
    expect(addDays({ year: 2026, month: 12, day: 30 }, 3)).toEqual({
      year: 2027,
      month: 1,
      day: 2,
    });
  });

  it('границы месяца в поясе', () => {
    const { start, end } = monthRangeInZone(2026, 12, 'Europe/Moscow');
    expect(start.toISOString()).toBe('2026-11-30T21:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T21:00:00.000Z');
  });

  it('распознаёт неизвестный пояс', () => {
    expect(isValidTimezone('Europe/Moscow')).toBe(true);
    expect(isValidTimezone('Mars/Olympus')).toBe(false);
  });
});
