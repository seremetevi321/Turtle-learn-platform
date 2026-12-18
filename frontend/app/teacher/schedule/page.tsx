"use client";
import { useState, useRef } from "react";
import { toDateTimeInput } from "@/lib/dates";
import { Retry, Failure } from "@/components/feedback";
import { useSearchParams } from "next/navigation";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Paperclip, Presentation, Video } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { LessonStatusBadge, LessonActions, type EditLesson } from "@/components/lesson-status";
import { LessonCalendar } from "@/components/lesson-calendar";
import { scheduleApi } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";
import type { Lesson } from "@/lib/types";

export default function TeacherSchedulePage() {
  const queryClient = useQueryClient();
  const link = useSearchParams().get("link");
  const {
    data: lessons,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["teacher-lessons"],
    refetchInterval: 30_000,
    refetchOnMount: "always",
    queryFn: scheduleApi.teacherLessons,
  });

  const dialog = useRef<HTMLDialogElement>(null);
  const [change, setChange] = useState<{ lesson: Lesson; action: Parameters<EditLesson>[1] } | null>(null);
  const [date, setDate] = useState("");
  const [destination, setDestination] = useState<Date>();
  const [notice, setNotice] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      if (!change) return;
      const { lesson, action } = change;
      if (action === "move")
        await scheduleApi.moveLesson({
          id: lesson.id,
          previousStart: lesson.startAt,
          startAt: new Date(date).toISOString(),
        });
      else if (action === "cancel") await scheduleApi.cancelLesson(lesson);
      else await scheduleApi.completeLesson(lesson.id);
    },
    onSuccess: async () => {
      if (!change) return;
      const dest = change.action === "move" ? new Date(date) : new Date(change.lesson.startAt);
      setDestination(dest);
      setNotice(
        change.action === "move"
          ? `Урок перенесён на ${dest.toLocaleString("ru-RU")}`
          : change.action === "cancel"
            ? "Урок отменён. Начислений за него нет."
            : "Урок отмечен проведённым.",
      );
      dialog.current?.close();
      for (const key of [
        "notifications",
        "finance",
        "stats",
        "admin-ledger",
        "admin-overview",
        "admin-teachers",
        "admin-students",
        "admin-teacher",
        "admin-student",
        "admin-signals",
      ])
        void queryClient.invalidateQueries({ queryKey: [key] });
      await queryClient.invalidateQueries({ queryKey: ["teacher-lessons"] });
    },
    onError: () => queryClient.invalidateQueries({ queryKey: ["teacher-lessons"] }),
  });
  const edit: EditLesson = (lesson, action, target) => {
    if (save.isPending) return;
    const dest = new Date(lesson.startAt);
    if (target) dest.setFullYear(target.getFullYear(), target.getMonth(), target.getDate());
    else if (dest <= new Date())
      dest.setFullYear(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + 1);
    setDate(toDateTimeInput(dest));
    setChange({ lesson, action });
    setNotice("");
    save.reset();
    dialog.current?.showModal();
  };

  return (
    <div>
      <PageHeader
        title="Расписание"
        action={
          <Link
            className="quick-action"
            href={link ? `/teacher/schedule/new?link=${encodeURIComponent(link)}` : "/teacher/schedule/new"}
          >
            + Назначить урок
          </Link>
        }
      />
      <div className="px-4 md:px-10 pb-10">
        <p className="mb-4 text-sm text-text-muted">
          После окончания по расписанию урок закроется автоматически. Если планы изменились, выберите занятие
          в календаре.
        </p>
        {notice && (
          <p className="mb-4 text-sm text-primary" role="status">
            {notice}
          </p>
        )}
        <dialog
          ref={dialog}
          aria-labelledby="change-title"
          onCancel={(e) => {
            if (save.isPending) e.preventDefault();
          }}
          className="m-auto w-[min(92vw,430px)] rounded-3xl bg-surface text-foreground p-5 backdrop:bg-black/50"
        >
          {change && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!save.isPending) save.mutate();
              }}
            >
              <h2 id="change-title" className="font-display font-bold text-xl">
                {change.action === "move"
                  ? "Разовый перенос"
                  : change.action === "cancel"
                    ? "Отменить занятие?"
                    : "Подтвердить проведение?"}
              </h2>
              <p>
                {change.lesson.link?.student?.fullName} ·{" "}
                {new Date(change.lesson.startAt).toLocaleString("ru-RU")}
              </p>
              {change.action === "move" && (
                <label className="block text-sm">
                  Новая дата и время
                  <input
                    required
                    type="datetime-local"
                    value={date}
                    min={toDateTimeInput(new Date())}
                    onChange={(e) => setDate(e.target.value)}
                    className="mt-1 p-3 bg-surface-muted w-full min-w-0 rounded-xl"
                    disabled={save.isPending}
                  />
                </label>
              )}
              <p className="text-sm text-text-muted">
                {change.action === "move"
                  ? "Длительность и остальные даты серии сохранятся. Начисление будет только после урока в новое время."
                  : change.action === "cancel"
                    ? "Отменится только этот урок. Его стоимость и заработок преподавателя исключим из расчётов."
                    : "Занятие войдёт в финансовый отчёт."}
              </p>
              <Failure error={save.error} />
              <div className="flex flex-wrap gap-3">
                <button
                  disabled={
                    save.isPending ||
                    (change.action === "move" && date === toDateTimeInput(new Date(change.lesson.startAt)))
                  }
                  className="quick-action"
                >
                  {save.isPending
                    ? "Сохраняем…"
                    : change.action === "move"
                      ? "Подтвердить перенос"
                      : change.action === "cancel"
                        ? "Отменить урок"
                        : "Подтвердить"}
                </button>
                <button type="button" disabled={save.isPending} onClick={() => dialog.current?.close()}>
                  Назад
                </button>
              </div>
            </form>
          )}
        </dialog>

        <div className="grid lg:grid-cols-[360px_1fr] gap-6 items-start [&>*]:min-w-0">
          {isError ? (
            <Retry retry={refetch} />
          ) : (
            <LessonCalendar
              key={destination?.toISOString()}
              initialDate={destination}
              edit={edit}
              lessons={lessons ?? []}
              renderLessonLabel={(l) => `${l.subject ?? "Занятие"} — ${l.link?.student?.fullName ?? ""}`}
            />
          )}

          <div>
            <h3 className="font-display font-semibold">Ближайшая неделя</h3>
            <p className="mt-0.5 mb-3 text-xs text-text-muted">Занятия дальше недели — в календаре.</p>
            {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
            <GroupedLessons lessons={lessons ?? []} edit={edit} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Занятия, сгруппированные по дням: сегодня/завтра отдельными блоками */
function GroupedLessons({ lessons, edit }: { lessons: Lesson[]; edit: EditLesson }) {
  // Окно списка — ближайшая неделя. Постоянное расписание раскладывает занятия
  // на 8 недель вперёд, и показывать их все в плоском списке бессмысленно:
  // за дальние даты отвечает календарь слева.
  const weekAhead = new Date();
  weekAhead.setDate(weekAhead.getDate() + 7);
  weekAhead.setHours(23, 59, 59, 999);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const sorted = [...lessons]
    .filter((l) => {
      const start = new Date(l.startAt);
      return start >= startOfToday && start <= weekAhead;
    })
    .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt));

  const groups = new Map<string, Lesson[]>();
  for (const lesson of sorted) {
    const d = new Date(lesson.startAt);
    const key = d.toDateString();
    groups.set(key, [...(groups.get(key) ?? []), lesson]);
  }

  const today = new Date().toDateString();
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = tomorrowDate.toDateString();

  if (sorted.length === 0) {
    return (
      <p className="text-sm text-text-muted">
        На ближайшую неделю занятий нет — более дальние смотрите в календаре.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([key, items]) => {
        const date = new Date(key);
        const label =
          key === today
            ? "Сегодня"
            : key === tomorrow
              ? "Завтра"
              : date.toLocaleDateString("ru-RU", {
                  day: "numeric",
                  month: "long",
                  weekday: "short",
                });

        return (
          <div key={key}>
            <h4 className={`text-sm font-semibold ${key === today ? "text-primary" : "text-text-muted"}`}>
              {label}
            </h4>
            <div className="mt-2 space-y-2">
              {items.map((lesson) => (
                <div
                  key={lesson.id}
                  id={"work-" + lesson.id}
                  className={`flex flex-wrap items-center gap-3 sheet p-4 ${key === today ? "marked" : ""}`}
                  style={
                    key === today
                      ? ({ "--marker-accent": "var(--marker-yellow)" } as React.CSSProperties)
                      : undefined
                  }
                >
                  {/* Время — первое, что ищут в расписании */}
                  <div className="w-[70px] shrink-0 whitespace-nowrap border-r border-border-subtle pr-3">
                    <p className="font-display text-[1.3rem] font-extrabold leading-none tabular-nums">
                      {new Date(lesson.startAt).toLocaleTimeString("ru-RU", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                    <p className="mt-1 text-xs text-text-muted tabular-nums">
                      до{" "}
                      {new Date(lesson.endAt).toLocaleTimeString("ru-RU", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <div className="min-w-[140px] flex-1">
                    <p className="font-medium [overflow-wrap:anywhere]">
                      {lesson.subject ?? "Занятие"}
                      <span className="text-text-muted"> · {lesson.link?.student?.fullName}</span>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-3">
                      {lesson.meetingUrl && lesson.status === "SCHEDULED" && (
                        <a
                          href={lesson.meetingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-mint hover:underline"
                        >
                          <Video size={12} /> Войти в занятие
                        </a>
                      )}
                      {lesson.status === "SCHEDULED" && (
                        <Link
                          href={`/board/pair/${lesson.linkId}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          <Presentation size={12} /> Доска
                        </Link>
                      )}
                      {lesson.attachments && lesson.attachments.length > 0 && (
                        <a
                          href={resolveFileUrl(lesson.attachments[0])}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          <Paperclip size={12} /> Материал
                        </a>
                      )}
                    </div>
                  </div>
                  <LessonStatusBadge lesson={lesson} viewer="teacher" />
                  <LessonActions lesson={lesson} edit={edit} />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
