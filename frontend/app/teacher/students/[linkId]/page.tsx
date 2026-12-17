"use client";
import { Retry, Failure } from "@/components/feedback";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, RefreshCw, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StudentBrief } from "@/components/student-brief";
import { StudentStatsPanel } from "@/components/student-stats";
import { BoardsPanel } from "@/components/boards-panel";
import { Avatar } from "@/components/avatar";
import { linksApi, slotsApi } from "@/lib/endpoints";
import { WEEKDAY_LABELS, minutesToTime, timeToMinutes } from "@/lib/dates";

const DURATIONS = [30, 45, 60, 90, 120];

export default function StudentProfileForTeacher({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = use(params);

  const {
    data: students,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
  });
  const link = students?.find((s) => s.id === linkId);
  if (isError) return <Retry retry={refetch} />;
  if (!students)
    return (
      <p role="status" className="p-6">
        Загружаем карточку…
      </p>
    );
  if (!link)
    return (
      <div className="sheet p-5 m-5">
        Карточка недоступна.{" "}
        <Link className="text-primary" href="/teacher/students">
          Вернуться к ученикам
        </Link>
      </div>
    );

  return (
    <div>
      <div className="px-6 md:px-10 pt-6">
        <Link
          href="/teacher/students"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-primary transition-colors"
        >
          <ArrowLeft size={15} /> Все ученики
        </Link>
      </div>

      <PageHeader title={link?.student?.fullName ?? "Ученик"} subtitle={link?.student?.grade ?? undefined} />

      {link && <StudentBrief link={link} />}
      <div className="px-6 md:px-10 pb-10 grid lg:grid-cols-2 gap-6 items-start">
        <div className="space-y-6">
          <div className="sheet p-5">
            <div className="flex items-center gap-4">
              <Avatar url={link?.student?.avatarUrl} seed={link?.student?.userId ?? linkId} size={56} />
              <div>
                <p className="font-display font-semibold">{link?.student?.fullName}</p>
                <p className="text-sm text-text-muted">
                  Занимаетесь с {link ? new Date(link.createdAt).toLocaleDateString("ru-RU") : "—"}
                </p>
              </div>
            </div>
          </div>

          <section id="boards" className="sheet p-4">
            <h2 className="px-3 pb-2 font-display font-semibold">Доски</h2>
            <BoardsPanel linkId={linkId} canManage />
          </section>
          <RateCard pay={link?.teacherPayPerLesson} />
          <NotesPanel linkId={linkId} />
          {link && <ArchiveCard linkId={linkId} studentName={link.student?.fullName ?? "ученик"} />}
        </div>

        <WeeklyScheduleCard linkId={linkId} />
      </div>

      {/* Успеваемость — отдельной полосой во всю ширину: по таблице тем
          преподаватель решает, что давать на следующем занятии */}
      <div className="px-6 pb-12 md:px-10">
        <h2 className="mb-4 font-display text-xl font-extrabold">Успеваемость</h2>
        <StudentStatsPanel linkId={linkId} />
      </div>
    </div>
  );
}

function RateCard({ pay }: { pay: number | null | undefined }) {
  return (
    <div className="sheet p-5">
      <h3 className="font-display font-semibold">Оплата за занятие</h3>
      <p className="mt-2 font-display text-2xl font-extrabold">
        {pay === null || pay === undefined ? "—" : `${pay.toLocaleString("ru-RU")} ₽`}
      </p>
      <p className="mt-1 text-xs text-text-muted">
        {pay === null || pay === undefined
          ? "Руководитель ещё не указал оплату за занятия с этим учеником."
          : "Столько вы получаете за каждое проведённое занятие. Сумму указывает руководитель."}
      </p>
    </div>
  );
}

function NotesPanel({ linkId }: { linkId: string }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");

  const { data: notes } = useQuery({
    queryKey: ["notes", linkId],
    queryFn: () => linksApi.listNotes(linkId) as Promise<{ id: string; text: string; createdAt: string }[]>,
  });

  const addNote = useMutation({
    mutationFn: () => linksApi.addNote(linkId, text),
    onSuccess: () => {
      setText("");
      queryClient.invalidateQueries({ queryKey: ["notes", linkId] });
    },
  });

  return (
    <div className="sheet p-5">
      <h3 className="font-display font-semibold">Заметки</h3>
      <p className="mt-1 text-xs text-text-muted">Видны только вам.</p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) addNote.mutate();
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Путает падежи, лучше идёт с примерами"
          className="flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <button
          type="submit"
          disabled={addNote.isPending}
          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
        >
          Добавить
        </button>
        <Failure error={addNote.error} />
      </form>

      <ul className="mt-4 space-y-3">
        {notes?.map((note) => (
          <li key={note.id} className="border-l-2 border-mint pl-3 text-sm">
            <p className="text-foreground/80">{note.text}</p>
            <p className="mt-0.5 text-xs text-text-muted">
              {new Date(note.createdAt).toLocaleString("ru-RU")}
            </p>
          </li>
        ))}
        {notes?.length === 0 && <p className="text-sm text-text-muted">Заметок пока нет.</p>}
      </ul>
    </div>
  );
}

/**
 * Постоянное расписание: «каждый вторник в 17:00». При добавлении слота
 * занятия сразу раскладываются по календарю на 8 недель вперёд.
 */
function WeeklyScheduleCard({ linkId }: { linkId: string }) {
  const queryClient = useQueryClient();
  const [weekday, setWeekday] = useState(1);
  const [time, setTime] = useState("17:00");
  const [duration, setDuration] = useState(60);
  const [subject, setSubject] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const { data: slots } = useQuery({
    queryKey: ["slots", linkId],
    queryFn: () => slotsApi.list(linkId),
  });

  function refreshAll() {
    queryClient.invalidateQueries({ queryKey: ["slots", linkId] });
    queryClient.invalidateQueries({ queryKey: ["teacher-lessons"] });
  }

  const create = useMutation({
    mutationFn: () =>
      slotsApi.create(linkId, {
        weekday,
        startMinutes: timeToMinutes(time),
        durationMinutes: duration,
        subject: subject || undefined,
        meetingUrl: meetingUrl || undefined,
      }),
    onSuccess: (res) => {
      setSubject("");
      setMessage(`Добавлено занятий в календарь: ${res.lessonsCreated}`);
      refreshAll();
      setTimeout(() => setMessage(null), 3000);
    },
  });

  const remove = useMutation({
    mutationFn: (slotId: string) => slotsApi.remove(linkId, slotId),
    onSuccess: refreshAll,
  });

  const regenerate = useMutation({
    mutationFn: () => slotsApi.regenerate(linkId),
    onSuccess: (res) => {
      setMessage(
        res.lessonsCreated > 0
          ? `Добавлено занятий: ${res.lessonsCreated}`
          : "Всё уже разложено — новых занятий не потребовалось",
      );
      refreshAll();
      setTimeout(() => setMessage(null), 3000);
    },
  });

  return (
    <div className="sheet p-5">
      <h3 className="font-display font-semibold">Постоянное расписание</h3>
      <p className="mt-1 text-xs text-text-muted">
        Занимаетесь в одни и те же дни? Добавьте слоты — занятия сами появятся в календаре на 8 недель вперёд,
        их не нужно создавать каждую неделю руками.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
        className="mt-4 grid gap-3 sm:grid-cols-2"
      >
        <label className="block">
          <span className="text-xs font-medium text-text-muted">День недели</span>
          <select
            value={weekday}
            onChange={(e) => setWeekday(Number(e.target.value))}
            className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            {WEEKDAY_LABELS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.full}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-xs font-medium text-text-muted">Время</span>
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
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
          <span className="text-xs font-medium text-text-muted">Предмет</span>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Математика"
            className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </label>

        <label className="block sm:col-span-2">
          <span className="text-xs font-medium text-text-muted">
            Постоянная ссылка на занятие (необязательно)
          </span>
          <input
            value={meetingUrl}
            onChange={(e) => setMeetingUrl(e.target.value)}
            placeholder="https://meet.google.com/..."
            className="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </label>

        <button
          type="submit"
          disabled={create.isPending}
          className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
        >
          <Plus size={15} />
          Добавить в расписание
        </button>
      </form>

      <Failure error={create.error ?? regenerate.error ?? remove.error} />
      {message && <p className="mt-3 text-sm font-medium text-mint">{message}</p>}

      <ul className="mt-5 space-y-2">
        {slots?.map((slot) => (
          <li
            key={slot.id}
            className="flex items-center gap-3 rounded-xl bg-surface-muted px-3 py-2.5 text-sm"
          >
            <span className="grid h-8 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
              {WEEKDAY_LABELS.find((d) => d.value === slot.weekday)?.short}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {minutesToTime(slot.startMinutes)} · {slot.durationMinutes} мин
              </p>
              {slot.subject && <p className="text-xs text-text-muted">{slot.subject}</p>}
            </div>
            <button
              onClick={() => remove.mutate(slot.id)}
              aria-label="Убрать из расписания"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-muted hover:bg-surface hover:text-danger transition-colors"
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
        {slots?.length === 0 && (
          <p className="text-sm text-text-muted">
            Постоянных занятий пока нет — каждое придётся ставить вручную.
          </p>
        )}
      </ul>

      {slots && slots.length > 0 && (
        <button
          onClick={() => regenerate.mutate()}
          disabled={regenerate.isPending}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-surface-muted px-4 py-2 text-sm font-medium text-text-muted hover:text-primary disabled:opacity-60 transition-colors"
        >
          <RefreshCw size={14} />
          Продлить на 8 недель вперёд
        </button>
      )}
    </div>
  );
}

/**
 * Завершение занятий. История остаётся у преподавателя, но расписание
 * вперёд убирается, писать ученику и выдавать ДЗ больше нельзя.
 * Подтверждение — двухшаговое, потому что действие не отменить кнопкой.
 */
function ArchiveCard({ linkId, studentName }: { linkId: string; studentName: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  const archive = useMutation({
    mutationFn: () => linksApi.archive(linkId),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      router.replace("/teacher/students");
    },
  });

  return (
    <div className="rounded-[18px] border border-dashed border-border-subtle p-5">
      <h3 className="font-semibold">Завершить занятия</h3>
      <p className="mt-1 text-sm text-text-muted">
        Будущие уроки и постоянное расписание удалятся, переписка станет только для чтения. Проведённые
        занятия, оценки и финансы сохранятся.
      </p>
      {confirming ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm">Завершить занятия с {studentName}?</span>
          <button
            onClick={() => archive.mutate()}
            disabled={archive.isPending}
            className="rounded-xl bg-danger px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {archive.isPending ? "Завершаем…" : "Да, завершить"}
          </button>
          <button
            onClick={() => setConfirming(false)}
            className="rounded-xl px-3 py-1.5 text-sm text-text-muted hover:bg-surface-muted"
          >
            Отмена
          </button>
        </div>
      ) : (
        <button
          onClick={() => setConfirming(true)}
          className="mt-3 text-sm font-semibold text-danger hover:underline"
        >
          Завершить занятия
        </button>
      )}
      {archive.isError && <p className="mt-2 text-sm text-danger">Не получилось — попробуйте ещё раз.</p>}
    </div>
  );
}
