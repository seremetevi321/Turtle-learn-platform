"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { adminApi, shortDate } from "@/lib/admin";

export default function AdminSignalsPage() {
  const { data, isLoading } = useQuery({ queryKey: ["admin-signals"], queryFn: adminApi.signals });

  return (
    <div>
      <PageHeader
        title="Требуют внимания"
        subtitle="Проверьте детали и обсудите их с учеником, прежде чем делать выводы."
      />
      <div className="space-y-6 px-6 pb-10 md:px-10">
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}

        <details className="sheet disclosure p-4" open={!!data?.contacts.length}>
          <summary>Контакты и договорённости в переписке · {data?.contacts.length ?? "…"}</summary>
          <p className="mt-1 text-xs text-text-muted">
            Телефоны, ники и ссылки на мессенджеры, номера карт, фразы вроде «напрямую» и «переведи мне» за
            последние 90 дней.
          </p>
          <ul className="mt-3 divide-y divide-border-subtle">
            {data?.contacts.map((c) => (
              <li key={c.messageId} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-text-muted">
                  <span>
                    <b className="text-foreground">{c.senderName}</b>
                    {c.senderRole === "TEACHER" ? " (репетитор)" : " (ученик)"}
                    {c.teacher && c.senderRole !== "TEACHER" ? `, беседа с ${c.teacher.fullName}` : ""}
                    {", "}
                    {shortDate(c.createdAt)}
                  </span>
                  <Link
                    href={`/admin/chats?open=${c.conversationId}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    Открыть переписку
                  </Link>
                </div>
                <p className="mt-1 whitespace-pre-line rounded-xl bg-surface-muted px-3 py-2 text-sm">
                  {c.text}
                </p>
                <p className="mt-1 text-xs font-semibold text-danger">
                  {c.hits.map((h) => `${h.label}: «${h.match}»`).join("; ")}
                </p>
              </li>
            ))}
            {data?.contacts.length === 0 && (
              <li className="py-3 text-sm text-text-muted">Ничего подозрительного.</li>
            )}
          </ul>
        </details>

        <details className="sheet disclosure p-4" open={!!data?.atRisk.length}>
          <summary>Ученики в зоне риска · {data?.atRisk.length ?? "…"}</summary>
          <p className="mt-1 text-xs text-text-muted">
            Числятся у репетитора, но занятий нет две недели; частые отмены; недавно ушли от репетитора.
          </p>
          <ul className="mt-3 divide-y divide-border-subtle text-sm">
            {data?.atRisk.map((r) => (
              <li
                key={`${r.linkId}-${r.reason}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"
              >
                <Link href={`/admin/students/${r.student.id}`} className="font-semibold hover:text-primary">
                  {r.student.fullName}
                </Link>
                <span className="text-text-muted">у</span>
                <Link href={`/admin/teachers/${r.teacher.id}`} className="hover:text-primary">
                  {r.teacher.fullName}
                </Link>
                <span className="ml-auto rounded-full bg-[var(--marker-yellow)]/25 px-2.5 py-0.5 text-xs font-semibold text-warning">
                  {r.reason}
                  {r.since ? `, с ${shortDate(r.since)}` : ""}
                </span>
              </li>
            ))}
            {data?.atRisk.length === 0 && (
              <li className="py-3 text-text-muted">Все ученики занимаются регулярно.</li>
            )}
          </ul>
        </details>

        <details className="sheet disclosure p-4" open={!!data?.checkIns.length}>
          <summary>Расхождения в сверке · {data?.checkIns.length ?? "…"}</summary>
          <p className="mt-1 text-xs text-text-muted">
            Ученик назвал больше занятий, чем репетитор отметил на платформе. Самый надёжный признак занятий
            «на стороне».
          </p>
          <ul className="mt-3 divide-y divide-border-subtle text-sm">
            {data?.checkIns.map((c) => (
              <li key={c.checkInId} className="py-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={`/admin/students/${c.student.id}`} className="font-semibold hover:text-primary">
                    {c.student.fullName}
                  </Link>
                  <span className="text-text-muted">у</span>
                  <Link href={`/admin/teachers/${c.teacher.id}`} className="hover:text-primary">
                    {c.teacher.fullName}
                  </Link>
                  <span className="text-text-muted">неделя с {shortDate(c.weekStart)}</span>
                  <span className="ml-auto font-semibold">
                    ученик: {c.reported}, отмечено: <span className="text-danger">{c.recorded}</span>
                  </span>
                </div>
                {c.comment && <p className="mt-0.5 text-xs text-text-muted">«{c.comment}»</p>}
              </li>
            ))}
            {data?.checkIns.length === 0 && <li className="py-3 text-text-muted">Расхождений нет.</li>}
          </ul>
        </details>
      </div>
    </div>
  );
}
