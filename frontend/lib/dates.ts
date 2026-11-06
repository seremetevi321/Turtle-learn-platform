/**
 * Помощники для полей дат.
 *
 * Нативные input[type=datetime-local] всегда требуют год, и вводить его каждый
 * раз неудобно. Поэтому поля предзаполняются ближайшей разумной датой текущего
 * года — пользователю остаётся поправить только день и время.
 *
 * Важно: toISOString() переводит в UTC и сдвигает время (в Москве — на три
 * часа), поэтому для input-ов собираем строку вручную из местных компонент.
 */

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** Значение для input[type=datetime-local] в местном времени */
export function toDateTimeInput(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Значение для input[type=date] в местном времени */
export function toDateInput(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Сегодня в заданный час — база для «по умолчанию» и быстрых кнопок */
export function todayAt(hour: number, minute = 0) {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d;
}

export function daysFromNow(days: number, hour?: number, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  if (hour !== undefined) d.setHours(hour, minute, 0, 0);
  return d;
}

/**
 * Ближайшее «круглое» время для начала занятия: сегодня в 17:00, а если этот
 * час уже прошёл — завтра. Так поле почти всегда заполнено верно сразу.
 */
export function defaultLessonStart() {
  const candidate = todayAt(17);
  return candidate > new Date() ? candidate : daysFromNow(1, 17);
}

/** Пресеты срока сдачи: завтра вечером и через неделю */
export const DUE_PRESETS = [
  { label: "Завтра 20:00", get: () => daysFromNow(1, 20) },
  { label: "Через 3 дня", get: () => daysFromNow(3, 20) },
  { label: "Через неделю", get: () => daysFromNow(7, 20) },
];

export const WEEKDAY_LABELS = [
  { value: 1, short: "Пн", full: "понедельник" },
  { value: 2, short: "Вт", full: "вторник" },
  { value: 3, short: "Ср", full: "среда" },
  { value: 4, short: "Чт", full: "четверг" },
  { value: 5, short: "Пт", full: "пятница" },
  { value: 6, short: "Сб", full: "суббота" },
  { value: 7, short: "Вс", full: "воскресенье" },
];

export function minutesToTime(minutes: number) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function timeToMinutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
}
