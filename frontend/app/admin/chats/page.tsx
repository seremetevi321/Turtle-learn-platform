"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BadgeAlert, Paperclip, Search, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { inputClass } from "@/components/admin-ui";
import { adminApi, shortDate, type AdminMessage } from "@/lib/admin";
import { resolveFileUrl } from "@/lib/uploads";

export default function AdminChatsPage() {
  return (
    <Suspense fallback={null}>
      <Chats />
    </Suspense>
  );
}

function Chats() {
  const params = useSearchParams();
  const teacherId = params.get("teacher") ?? undefined;
  const studentId = params.get("student") ?? undefined;
  const [q, setQ] = useState("");
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [openId, setOpenId] = useState<string | null>(params.get("open"));

  const { data: conversations, isLoading } = useQuery({
    queryKey: ["admin-conversations", teacherId, studentId],
    queryFn: () => adminApi.conversations({ teacherId, studentId }),
  });

  const query = q.trim().toLowerCase();
  const shown = (conversations ?? []).filter(
    (c) =>
      (!onlyFlagged || c.flagged > 0) &&
      (!query || c.title.toLowerCase().includes(query) || c.participants.some((p) => p.toLowerCase().includes(query))),
  );
  const open = conversations?.find((c) => c.id === openId) ?? null;

  return (
    <div>
      <PageHeader
        title="Переписка"
        subtitle="Все беседы репетиторов с учениками, только для чтения. Участники не видят, что вы открывали беседу."
      />
      <div className="grid gap-4 px-6 pb-10 md:px-10 lg:grid-cols-[minmax(0,22rem)_1fr]">
        <section className="sheet flex max-h-[75vh] flex-col overflow-hidden">
          <div className="space-y-2 border-b border-border-subtle p-3">
            <label className="relative block">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Имя ученика или репетитора" className={`${inputClass} w-full pl-9`} />
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
              Только с сигналами
            </label>
          </div>
          <ul className="flex-1 overflow-y-auto">
            {isLoading && <li className="p-4 text-sm text-text-muted">Загружаем…</li>}
            {shown.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => setOpenId(c.id)}
                  className={`w-full border-b border-border-subtle px-4 py-3 text-left transition-colors ${
                    openId === c.id ? "bg-primary/8" : "hover:bg-surface-muted/60"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {c.type === "GROUP" && <Users size={13} className="shrink-0 text-text-muted" />}
                    <span className="min-w-0 flex-1 truncate font-semibold">{c.title}</span>
                    {c.flagged > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--pen-red)]/12 px-2 py-0.5 text-[11px] font-bold text-danger">
                        <BadgeAlert size={11} /> {c.flagged}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-text-muted">
                    {c.messages} сообщ., последнее {shortDate(c.lastMessageAt)}
                  </span>
                </button>
              </li>
            ))}
            {!isLoading && shown.length === 0 && <li className="p-4 text-sm text-text-muted">Бесед не найдено.</li>}
          </ul>
        </section>

        <section className="sheet flex max-h-[75vh] min-h-[20rem] flex-col overflow-hidden">
          {open ? (
            <>
              <div className="border-b border-border-subtle px-5 py-3">
                <p className="font-semibold">{open.title}</p>
                <p className="text-xs text-text-muted">{open.participants.join(", ")}</p>
              </div>
              <Messages conversationId={open.id} />
            </>
          ) : (
            <p className="m-auto p-6 text-sm text-text-muted">Выберите беседу слева.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Messages({ conversationId }: { conversationId: string }) {
  const { data: messages, isLoading } = useQuery({
    queryKey: ["admin-messages", conversationId],
    queryFn: () => adminApi.messages(conversationId),
  });
  if (isLoading) return <p className="p-5 text-sm text-text-muted">Загружаем…</p>;
  return (
    <ol className="flex-1 space-y-3 overflow-y-auto p-5">
      {messages?.map((m) => <MessageRow key={m.id} m={m} />)}
      {messages?.length === 0 && <li className="text-sm text-text-muted">Сообщений нет.</li>}
    </ol>
  );
}

function MessageRow({ m }: { m: AdminMessage }) {
  const teacher = m.senderRole === "TEACHER";
  const flagged = m.hits.length > 0;
  return (
    <li className={`flex flex-col ${teacher ? "items-start" : "items-end"}`}>
      <span className="mb-0.5 text-[11px] text-text-muted">
        {m.senderName},{" "}
        {new Date(m.createdAt).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
      </span>
      <div
        className={`max-w-[80%] whitespace-pre-line rounded-2xl px-3.5 py-2 text-sm ${
          flagged
            ? "border-2 border-[var(--pen-red)] bg-[var(--pen-red)]/8"
            : teacher
              ? "bg-surface-muted"
              : "bg-primary/10"
        }`}
      >
        {m.text}
        {m.attachmentUrl && (
          <a href={resolveFileUrl(m.attachmentUrl)} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            <Paperclip size={12} /> вложение
          </a>
        )}
      </div>
      {flagged && <span className="mt-0.5 text-[11px] font-semibold text-danger">{m.hits.map((h) => h.label).join(", ")}</span>}
    </li>
  );
}
