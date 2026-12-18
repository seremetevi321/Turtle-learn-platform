import type { Lesson } from "@/lib/types";

export function editable(lesson: Lesson) {
  return (
    lesson.link?.status === "ACTIVE" &&
    (lesson.status === "SCHEDULED" || (lesson.status === "COMPLETED" && !!lesson.autoCompletedAt))
  );
}

export function LessonStatusBadge({ lesson, viewer }: { lesson: Lesson; viewer: "teacher" | "student" }) {
  const now = new Date();
  const started = new Date(lesson.startAt) <= now;
  const ended = new Date(lesson.endAt) <= now;
  const [label, style] =
    lesson.status === "CANCELLED"
      ? ["Отменено", "bg-danger/10 text-danger"]
      : lesson.status === "COMPLETED"
        ? [
            lesson.autoCompletedAt && viewer === "teacher" ? "Закрыто автоматически" : "Проведено",
            "bg-primary/10 text-primary",
          ]
        : ended
          ? [lesson.autoClose ? "Закрывается" : "Требует сверки", "bg-surface-muted text-text-muted"]
          : [started ? "Идёт урок" : "Запланировано", "bg-mint/15 text-mint"];
  return (
    <div className="flex flex-col gap-1 items-start">
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>
      {lesson.slotOccurrence && lesson.slotOccurrence !== lesson.startAt && (
        <span className="text-xs text-text-muted">
          Перенос с{" "}
          {new Date(lesson.slotOccurrence).toLocaleString("ru-RU", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      )}
    </div>
  );
}

export type EditLesson = (lesson: Lesson, action: "move" | "cancel" | "complete", target?: Date) => void;

export function LessonActions({ lesson, edit }: { lesson: Lesson; edit: EditLesson }) {
  if (!editable(lesson)) return null;
  return (
    <div className="flex flex-wrap gap-x-3 items-center text-sm font-semibold">
      {lesson.status === "SCHEDULED" && !lesson.autoClose && (
        <button className="py-2 text-mint" onClick={() => edit(lesson, "complete")}>
          Проведён
        </button>
      )}
      <button type="button" className="py-2 text-primary" onClick={() => edit(lesson, "move")}>
        Перенести
      </button>
      <button type="button" className="py-2 text-danger" onClick={() => edit(lesson, "cancel")}>
        Отменить
      </button>
    </div>
  );
}
