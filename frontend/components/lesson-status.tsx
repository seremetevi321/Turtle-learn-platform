import type { Lesson } from "@/lib/types";

/** Занятие уже началось — его можно отметить проведённым */
export const lessonStarted = (lesson: Pick<Lesson, "startAt">) => new Date(lesson.startAt) <= new Date();

/**
 * Статус занятия. Запланированное, но уже закончившееся занятие — особый
 * случай: преподавателю нужно его отметить, а ученику «запланировано» про
 * прошедший урок только сбивает с толку.
 */
export function LessonStatusBadge({
  lesson,
  viewer,
}: {
  lesson: Pick<Lesson, "status" | "endAt">;
  viewer: "teacher" | "student";
}) {
  const past = lesson.status === "SCHEDULED" && new Date(lesson.endAt) < new Date();
  const [label, className] = past
    ? viewer === "teacher"
      ? ["Не отмечено", "bg-[var(--marker-yellow)]/25 text-warning"]
      : ["Прошло", "bg-surface-muted text-text-muted"]
    : {
        SCHEDULED: ["Запланировано", "bg-mint/15 text-mint"],
        COMPLETED: ["Проведено", "bg-primary/10 text-primary"],
        CANCELLED: ["Отменено", "bg-danger/10 text-danger"],
      }[lesson.status];
  return <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${className}`}>{label}</span>;
}
