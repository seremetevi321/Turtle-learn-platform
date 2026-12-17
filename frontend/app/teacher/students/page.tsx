"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import Link from "next/link";
import { Copy, Check, Plus, Trash2, ChevronRight } from "lucide-react";
import { linksApi, invitesApi } from "@/lib/endpoints";
import type { TeacherStudentLink } from "@/lib/types";

export default function TeacherStudentsPage() {
  const [search, setSearch] = useState("");
  const [selectedLink, setSelectedLink] = useState<TeacherStudentLink | null>(null);

  const { data: students, isLoading } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
  });

  const shown = students?.filter((l) =>
    [l.student?.fullName, l.student?.grade].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div>
      <PageHeader
        title="Мои ученики"
        subtitle="Список учеников, закреплённых за вами, и приватные заметки по каждому."
      />

      <div className="px-6 md:px-10 pb-10">
        <InviteCard />
        <input
          type="search"
          className="sheet p-3 mt-5 w-full"
          aria-label="Поиск по имени или классу"
          placeholder="Найти ученика по имени или классу"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="mt-8 grid md:grid-cols-2 gap-6">
          <div className="space-y-3">
            {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
            {students?.length === 0 && (
              <p className="text-sm text-text-muted">Пока нет учеников — выдайте код приглашения выше.</p>
            )}
            {search && shown?.length === 0 && <p role="status">Никого не нашли. Проверьте имя или класс.</p>}
            {shown?.map((link) => (
              <div
                key={link.id}
                className={`sheet p-4 transition-colors ${
                  selectedLink?.id === link.id ? "marked bg-[var(--pen-blue)]/5" : ""
                }`}
                style={
                  selectedLink?.id === link.id
                    ? ({ "--marker-accent": "var(--pen-blue)" } as React.CSSProperties)
                    : undefined
                }
              >
                <Link
                  href={`/teacher/students/${link.id}`}
                  className="flex w-full items-center gap-3 text-left"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-sunken font-display text-sm font-extrabold">
                    {(link.student?.fullName ?? "?")
                      .split(" ")
                      .slice(0, 2)
                      .map((p) => p[0])
                      .join("")}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{link.student?.fullName}</span>
                    <span className="block text-sm text-text-muted">
                      {link.student?.grade ?? "Класс не указан"}
                      {link.teacherPayPerLesson ? `, ${link.teacherPayPerLesson} ₽ за занятие` : ""}
                    </span>
                  </span>
                </Link>
                <button
                  className="tool-button text-primary"
                  onClick={() => {
                    setSelectedLink(link);
                    requestAnimationFrame(() =>
                      document.getElementById("notes")?.scrollIntoView({ block: "nearest" }),
                    );
                  }}
                >
                  Заметки
                </button>
                <Link
                  href={`/teacher/students/${link.id}`}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  Открыть профиль и расписание <ChevronRight size={13} />
                </Link>
              </div>
            ))}
          </div>

          {selectedLink && (
            <div id="notes" key={selectedLink.id} className="space-y-4">
              <RateCard pay={selectedLink.teacherPayPerLesson} />
              <NotesPanel link={selectedLink} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InviteCard() {
  const queryClient = useQueryClient();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const { data: invites } = useQuery({ queryKey: ["invites"], queryFn: invitesApi.list });

  const create = useMutation({
    mutationFn: invitesApi.create,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["invites"] }),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => invitesApi.revoke(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["invites"] }),
  });

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // буфер может быть недоступен (например, без https) — код всё равно виден на экране
    }
  }

  return (
    <div className="sheet p-5 max-w-2xl">
      <h3 className="font-display font-semibold">Пригласить ученика</h3>
      <p className="mt-1 text-sm text-text-muted">
        Выдайте код и продиктуйте его ученику — он введёт код у себя в кабинете, и вы появитесь друг у друга.
        Код действует 14 дней и срабатывает один раз.
      </p>

      <button
        onClick={() => create.mutate()}
        disabled={create.isPending}
        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
      >
        <Plus size={16} />
        {create.isPending ? "Создаём…" : "Создать код"}
      </button>

      {invites && invites.length > 0 && (
        <ul className="mt-4 space-y-2">
          {invites.map((invite) => (
            <li key={invite.id} className="flex items-center gap-3 rounded-xl bg-surface-muted px-3 py-2.5">
              <code className="font-display text-lg font-bold tracking-[0.2em]">{invite.code}</code>
              <span className="text-xs text-text-muted">
                до {new Date(invite.expiresAt).toLocaleDateString("ru-RU")}
              </span>
              <div className="flex-1" />
              <button
                onClick={() => copy(invite.code)}
                aria-label="Скопировать код"
                className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-surface hover:text-primary transition-colors"
              >
                {copiedCode === invite.code ? <Check size={15} /> : <Copy size={15} />}
              </button>
              <button
                onClick={() => revoke.mutate(invite.id)}
                aria-label="Отозвать код"
                className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-surface hover:text-danger transition-colors"
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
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

function NotesPanel({ link }: { link: TeacherStudentLink }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");

  const { data: notes } = useQuery({
    queryKey: ["notes", link.id],
    queryFn: () => linksApi.listNotes(link.id) as Promise<{ id: string; text: string; createdAt: string }[]>,
  });

  const addNote = useMutation({
    mutationFn: () => linksApi.addNote(link.id, text),
    onSuccess: () => {
      setText("");
      queryClient.invalidateQueries({ queryKey: ["notes", link.id] });
    },
  });

  return (
    <div className="sheet p-5">
      <h3 className="font-semibold">Заметки — {link.student?.fullName}</h3>
      <p className="mt-1 text-xs text-text-muted">Видны только вам, ученик их не видит.</p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) addNote.mutate();
        }}
        className="mt-4 flex gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Например: путает падежи, лучше идёт с примерами из жизни"
          className="flex-1 rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <button
          type="submit"
          disabled={addNote.isPending}
          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
        >
          Добавить
        </button>
      </form>

      <ul className="mt-4 space-y-3">
        {notes?.map((note) => (
          <li key={note.id} className="text-sm border-l-2 border-mint pl-3">
            <p className="text-foreground/80">{note.text}</p>
            <p className="text-xs text-text-muted mt-0.5">
              {new Date(note.createdAt).toLocaleString("ru-RU")}
            </p>
          </li>
        ))}
        {notes?.length === 0 && <p className="text-sm text-text-muted">Заметок пока нет.</p>}
      </ul>
    </div>
  );
}
