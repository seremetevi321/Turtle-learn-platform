"use client";
import { Retry } from "@/components/feedback";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Paperclip, Presentation, Video } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { LessonStatusBadge } from "@/components/lesson-status";
import { TurtleEmpty } from "@/components/turtle";
import { LessonCalendar } from "@/components/lesson-calendar";
import { scheduleApi } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";
import type { Lesson } from "@/lib/types";

export default function StudentSchedulePage() {
  const {
    data: lessons,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["student-lessons"],
    refetchInterval: 30_000,
    refetchOnMount: "always",
    queryFn: scheduleApi.studentLessons,
  });

  return (
    <div>
      <PageHeader title="Расписание" subtitle="Занятия, назначенные вашими преподавателями." />

      <div className="px-6 md:px-10 pb-10 grid lg:grid-cols-[360px_1fr] gap-6 items-start [&>*]:min-w-0">
        {isError ? (
          <Retry retry={refetch} />
        ) : (
          <LessonCalendar
            lessons={lessons ?? []}
            renderLessonLabel={(l) => `${l.subject ?? "Занятие"} — ${l.teacher?.fullName ?? ""}`}
          />
        )}

        <div>
          <h3 className="font-display font-semibold">Ближайшая неделя</h3>
          <p className="mt-0.5 mb-3 text-xs text-text-muted">Занятия дальше недели — в календаре.</p>
          {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
          <GroupedLessons lessons={lessons ?? []} />
        </div>
      </div>
    </div>
  );
}

function GroupedLessons({ lessons }: { lessons: Lesson[] }) {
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
    const key = new Date(lesson.startAt).toDateString();
    groups.set(key, [...(groups.get(key) ?? []), lesson]);
  }

  const today = new Date().toDateString();
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = tomorrowDate.toDateString();

  if (sorted.length === 0) {
    return (
      <TurtleEmpty
        pose="sleep"
        title="На неделю вперёд пусто"
        hint="Занятия подальше смотрите в календаре."
      />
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
                /* Время вынесено в отдельную колонку крупным кеглем:
                   в расписании ищут именно его, а не иконку календаря */
                <div
                  key={lesson.id}
                  id={"work-" + lesson.id}
                  className={`flex flex-wrap items-start gap-3 sheet lift p-4 ${key === today ? "marked" : ""}`}
                  style={
                    key === today
                      ? ({ "--marker-accent": "var(--marker-yellow)" } as React.CSSProperties)
                      : undefined
                  }
                >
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
                  <div className="flex-1 min-w-[125px]">
                    <p className="font-medium [overflow-wrap:anywhere]">
                      {lesson.subject ?? "Занятие"}
                      <span className="text-text-muted"> · {lesson.teacher?.fullName}</span>
                    </p>
                    {(lesson.meetingUrl ||
                      lesson.status === "SCHEDULED" ||
                      (lesson.attachments && lesson.attachments.length > 0)) && (
                      <div className="mt-1 flex flex-wrap items-center gap-3">
                        {lesson.meetingUrl && lesson.status === "SCHEDULED" && (
                          <a
                            href={lesson.meetingUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-mint/15 px-2.5 py-1 text-xs font-semibold text-mint hover:bg-mint/25 transition-colors"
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
                        {lesson.attachments?.map((url) => (
                          <a
                            key={url}
                            href={resolveFileUrl(url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            <Paperclip size={12} /> Материал к уроку
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  <LessonStatusBadge lesson={lesson} viewer="student" />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
