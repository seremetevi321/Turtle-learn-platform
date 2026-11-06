"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Lesson } from "@/lib/types";

const WEEKDAYS = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];

const STATUS_DOT: Record<string, string> = {
  SCHEDULED: "bg-mint",
  COMPLETED: "bg-primary",
  CANCELLED: "bg-danger",
};

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Месячная сетка занятий. День недели считаем от понедельника (getDay()
 * отдаёт воскресенье нулём, поэтому сдвигаем), иначе сетка едет на день.
 */
export function LessonCalendar({
  lessons,
  renderLessonLabel,
}: {
  lessons: Lesson[];
  renderLessonLabel: (lesson: Lesson) => string;
}) {
  const today = new Date();
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState<Date>(today);

  const { cells, monthLabel } = useMemo(() => {
    const firstOfMonth = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const shift = (firstOfMonth.getDay() + 6) % 7; // понедельник = 0
    const gridStart = new Date(firstOfMonth);
    gridStart.setDate(firstOfMonth.getDate() - shift);

    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push(d);
    }
    return {
      cells,
      monthLabel: cursor.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }),
    };
  }, [cursor]);

  const lessonsByDay = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const lesson of lessons) {
      const d = new Date(lesson.startAt);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      map.set(key, [...(map.get(key) ?? []), lesson]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt));
    }
    return map;
  }, [lessons]);

  function dayLessons(d: Date) {
    return lessonsByDay.get(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`) ?? [];
  }

  const selectedLessons = dayLessons(selected);

  return (
    <div className="sheet p-4 md:p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold capitalize">{monthLabel}</h3>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            aria-label="Предыдущий месяц"
            className="grid h-8 w-8 place-items-center rounded-lg hover:bg-surface-muted transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={() => {
              setCursor(new Date(today.getFullYear(), today.getMonth(), 1));
              setSelected(today);
            }}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-text-muted hover:bg-surface-muted transition-colors"
          >
            Сегодня
          </button>
          <button
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            aria-label="Следующий месяц"
            className="grid h-8 w-8 place-items-center rounded-lg hover:bg-surface-muted transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w) => (
          <span key={w} className="pb-1 text-[11px] font-semibold text-text-muted">
            {w}
          </span>
        ))}

        {cells.map((d, i) => {
          const inMonth = d.getMonth() === cursor.getMonth();
          const isToday = sameDay(d, today);
          const isSelected = sameDay(d, selected);
          const items = dayLessons(d);

          return (
            <button
              key={i}
              onClick={() => setSelected(d)}
              className={`aspect-square rounded-xl p-1 flex flex-col items-center justify-start gap-0.5 text-sm transition-colors ${
                isSelected
                  ? "bg-primary text-white"
                  : isToday
                    ? "bg-primary/10 text-primary font-semibold"
                    : inMonth
                      ? "hover:bg-surface-muted"
                      : "text-text-muted/50"
              }`}
            >
              <span className="mt-0.5">{d.getDate()}</span>
              {items.length > 0 && (
                <span className="flex gap-0.5">
                  {items.slice(0, 3).map((l) => (
                    <span
                      key={l.id}
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSelected ? "bg-white" : STATUS_DOT[l.status]
                      }`}
                    />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 border-t border-border-subtle pt-3">
        <p className="text-sm font-semibold">
          {sameDay(selected, today)
            ? "Сегодня"
            : selected.toLocaleDateString("ru-RU", {
                day: "numeric",
                month: "long",
                weekday: "long",
              })}
        </p>
        <ul className="mt-2 space-y-1.5">
          {selectedLessons.map((lesson) => (
            <li key={lesson.id} className="flex items-center gap-2 text-sm">
              <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[lesson.status]}`} />
              <span className="font-medium">
                {new Date(lesson.startAt).toLocaleTimeString("ru-RU", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              <span className="truncate text-foreground/80">{renderLessonLabel(lesson)}</span>
            </li>
          ))}
          {selectedLessons.length === 0 && (
            <p className="text-sm text-text-muted">Занятий нет.</p>
          )}
        </ul>
      </div>
    </div>
  );
}
