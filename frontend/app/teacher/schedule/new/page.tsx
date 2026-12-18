"use client";
import { Failure } from "@/components/feedback";
import { useSearchParams } from "next/navigation";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { FileAttachField } from "@/components/file-attach-field";
import { linksApi, scheduleApi } from "@/lib/endpoints";
import { defaultLessonStart, toDateTimeInput } from "@/lib/dates";

const DURATIONS = [30, 45, 60, 90, 120];

export default function TeacherSchedulePage() {
  const queryClient = useQueryClient();
  const { data: students } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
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
      setMeetingUrl("");
      queryClient.invalidateQueries({ queryKey: ["teacher-lessons"] });
    },
  });

  return (
    <>
      <PageHeader
        title="Новый урок"
        subtitle="Урок закроется автоматически в указанное время окончания."
        action={
          <Link className="text-sm font-semibold text-primary" href="/teacher/schedule">
            Расписание →
          </Link>
        }
      />
      <div className="px-4 md:px-10 pb-8 max-w-5xl">
        {students && !students.some((s) => s.status === "ACTIVE") && (
          <Link className="block p-3 mb-4 sheet text-primary" href="/teacher/students/invite">
            Для урока нужен ученик. Пригласить →
          </Link>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (
              linkId &&
              startAt &&
              (!endPreview ||
                endPreview > new Date() ||
                window.confirm(
                  "Урок уже закончился. Он будет учтён как проведённый и попадёт в расчёты. Продолжить?",
                ))
            )
              createLesson.mutate();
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
          {createLesson.isSuccess && (
            <p role="status">
              Урок добавлен.{" "}
              <Link className="text-primary" href="/teacher/schedule">
                Открыть расписание →
              </Link>
            </p>
          )}
        </form>
      </div>
    </>
  );
}
