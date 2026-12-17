"use client";
import { Retry, Failure } from "@/components/feedback";
import { useSearchParams } from "next/navigation";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Paperclip, Presentation, Video } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { LessonStatusBadge, lessonStarted } from "@/components/lesson-status";
import { FileAttachField } from "@/components/file-attach-field";
import { LessonCalendar } from "@/components/lesson-calendar";
import { linksApi, scheduleApi } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";
import { defaultLessonStart, toDateTimeInput } from "@/lib/dates";
import type { Lesson } from "@/lib/types";

const DURATIONS = [30, 45, 60, 90, 120];

export default function TeacherSchedulePage() {
  const queryClient = useQueryClient();
  const { data: students } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
  });
  const {
    data: lessons,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["teacher-lessons"],
    queryFn: scheduleApi.teacherLessons,
  });

  const params = useSearchParams();
  const [linkId, setLinkId] = useState(params.get("link") ?? "");
  const [subject, setSubject] = useState("");
  // Поле сразу заполнено ближайшим занятием — год и дату вводить не нужно
  const [startAt, setStartAt] = useState(() => toDateTimeInput(defaultLessonStart()));
  const [duration, setDuration] = useState(60);
  const [meetingUrl, setMeetingUrl] = useState("");
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);

  // Конец занятия больше не вводят руками — считаем от начала и длительности
  const endPreview = startAt ? new Date(new Date(startAt).getTime() + duration * 60_000) : null;

  const createLesson = useMutation({
    mutationFn: () => {
      const start = new Date(startAt);
      const end = new Date(start.getTime() + duration * 60_000);
      return scheduleApi.createLesson({
        linkId,
        subject: subject || undefined,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        attachments: attachment ? [attachment.url] : undefined,
        meetingUrl: meetingUrl || undefined,
      });
    },
    onSuccess: () => {
      setSubject("");
      setStartAt(toDateTimeInput(defaultLessonStart()));
      setAttachment(null);
      queryClient.invalidateQueries({ queryKey: ["teacher-lessons"] });
    },
  });

  const completeLesson = useMutation({
    mutationFn: (id: string) => scheduleApi.completeLesson(id),
    onSuccess: () => {
      for (const key of ["teacher-lessons", "notifications", "finance", "admin-ledger", "admin-overview"])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  const cancelLesson = useMutation({
    mutationFn: (id: string) => scheduleApi.cancelLesson(id),
    onSuccess: () => {
      for (const key of ["teacher-lessons", "notifications", "finance", "admin-ledger", "admin-overview"])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  return (
    <div>
      <PageHeader title="Расписание" subtitle="Назначайте занятия ученикам и следите за статусами." />

      <div className="px-6 md:px-10 pb-10">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (linkId && startAt) createLesson.mutate();
          }}
          className="grid gap-3 sheet p-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="block">
            <span className="text-xs font-medium text-text-muted">Ученик</span>
            <select
              value={linkId}
              onChange={(e) => setLinkId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="">Выберите…</option>
              {students
                ?.filter((s) => s.status === "ACTIVE")
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.student?.fullName}
                  </option>
                ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-text-muted">Дата и время начала</span>
            <input
              type="datetime-local"
              value={startAt}
              onChange={(e) => setStartAt(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-text-muted">Длительность</span>
            <select
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d} минут
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-text-muted">Тема (необязательно)</span>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Квадратные уравнения"
              className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </label>

          <label className="block sm:col-span-2 lg:col-span-4">
            <span className="text-xs font-medium text-text-muted">
              Ссылка на занятие (Zoom, Meet — необязательно)
            </span>
            <input
              value={meetingUrl}
              onChange={(e) => setMeetingUrl(e.target.value)}
              placeholder="https://meet.google.com/..."
              className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </label>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-3">
            <FileAttachField attachment={attachment} onChange={setAttachment} label="Материал к уроку" />
            {endPreview && (
              <span className="text-sm text-text-muted">
                Закончится в{" "}
                <span className="font-semibold text-foreground">
                  {endPreview.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </span>
            )}
            <div className="flex-1" />
            <button
              type="submit"
              disabled={createLesson.isPending || !linkId || !startAt}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
            >
              Назначить урок
            </button>
          </div>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap gap-2">
            {[0, 1, 2].map((offset) => {
              const d = new Date();
              d.setDate(d.getDate() + offset);
              d.setHours(17, 0, 0, 0);
              if (d <= new Date()) return null;
              const label =
                offset === 0 ? "Сегодня 17:00" : offset === 1 ? "Завтра 17:00" : "Послезавтра 17:00";
              return (
                <button
                  key={offset}
                  type="button"
                  onClick={() => setStartAt(toDateTimeInput(d))}
                  className="rounded-lg bg-surface-muted px-3 py-1.5 text-xs font-medium text-text-muted hover:text-primary transition-colors"
                >
                  {label}
                </button>
              );
            })}
          </div>
          <Failure error={createLesson.error} />
          {createLesson.isSuccess && <p role="status">Урок добавлен в расписание</p>}
        </form>
        <Failure error={cancelLesson.error ?? completeLesson.error} />

        <div className="mt-6 grid lg:grid-cols-[360px_1fr] gap-6 items-start [&>*]:min-w-0">
          {isError ? (
            <Retry retry={refetch} />
          ) : (
            <LessonCalendar
              canMove
              lessons={lessons ?? []}
              renderLessonLabel={(l) => `${l.subject ?? "Занятие"} — ${l.link?.student?.fullName ?? ""}`}
            />
          )}

          <div>
            <h3 className="font-display font-semibold">Ближайшая неделя</h3>
            <p className="mt-0.5 mb-3 text-xs text-text-muted">Занятия дальше недели — в календаре.</p>
            {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
            <GroupedLessons
              lessons={lessons ?? []}
              onComplete={(id) => completeLesson.mutate(id)}
              onCancel={(id) => cancelLesson.mutate(id)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Занятия, сгруппированные по дням: сегодня/завтра отдельными блоками */
function GroupedLessons({
  lessons,
  onComplete,
  onCancel,
}: {
  lessons: Lesson[];
  onComplete: (id: string) => void;
  onCancel: (id: string) => void;
}) {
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
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">
                      {lesson.subject ?? "Занятие"}
                      <span className="text-text-muted"> · {lesson.link?.student?.fullName}</span>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-3">
                      {lesson.meetingUrl && (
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
                  {lesson.status === "SCHEDULED" && (
                    <div className="flex items-center gap-3">
                      {/* Отметить проведённым можно только начавшееся занятие */}
                      {lessonStarted(lesson) && (
                        <button
                          onClick={() => onComplete(lesson.id)}
                          className="text-sm font-medium text-mint hover:underline"
                        >
                          Проведён
                        </button>
                      )}
                      <button
                        onClick={() => onCancel(lesson.id)}
                        className="text-sm text-danger hover:underline"
                      >
                        Отменить
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
