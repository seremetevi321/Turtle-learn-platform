"use client";
import { Retry, Failure } from "@/components/feedback";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { MonthSwitcher, TeacherStatusChip } from "@/components/admin-ui";
import { adminApi, ago, monthKey, rub } from "@/lib/admin";
import type { TeacherStatus } from "@/lib/types";

const TABS: { id: TeacherStatus; label: string }[] = [
  { id: "APPROVED", label: "Работают" },
  { id: "PENDING", label: "Ждут подтверждения" },
  { id: "DISMISSED", label: "Уволены" },
];

export default function AdminTeachersPage() {
  const queryClient = useQueryClient();
  const [cursor, setCursor] = useState(new Date());
  const [tab, setTab] = useState<TeacherStatus>("APPROVED");
  const month = monthKey(cursor);
  const {
    data: teachers,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["admin-teachers", month],
    queryFn: () => adminApi.teachers(month),
  });
  const approve = useMutation({
    mutationFn: (id: string) => adminApi.approve(id),
    onSuccess: () => {
      for (const key of ["admin-teachers", "admin-overview", "admin-search"])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  const [q, setQ] = useState("");
  const shown = (teachers ?? []).filter(
    (t) =>
      t.status === tab &&
      [t.fullName, t.email, ...t.subjects].join(" ").toLowerCase().includes(q.trim().toLowerCase()),
  );
  const count = (s: TeacherStatus) => (teachers ?? []).filter((t) => t.status === s).length;

  return (
    <div>
      <PageHeader
        title="Репетиторы"
        subtitle="Нагрузка, ученики и деньги каждого. Нажмите на имя, чтобы открыть профиль и указать оплату по ученикам."
        action={<MonthSwitcher cursor={cursor} onChange={setCursor} />}
      />
      <div className="space-y-4 px-6 pb-10 md:px-10">
        <div className="flex flex-wrap gap-1 rounded-xl bg-surface-muted p-1 sm:w-fit" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                tab === t.id ? "bg-surface text-primary shadow-sm" : "text-text-muted hover:text-foreground"
              }`}
            >
              {t.label}
              {count(t.id) > 0 && <span className="ml-1.5 tabular-nums text-text-muted">{count(t.id)}</span>}
            </button>
          ))}
        </div>

        <input
          type="search"
          className="sheet w-full p-3"
          aria-label="Поиск преподавателя"
          placeholder="Имя, почта или предмет"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {isError && <Retry retry={refetch} />}
        <Failure error={approve.error} />
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}

        <div className="sheet overflow-x-auto">
          <table className="roster-table w-full min-w-[860px] text-left text-sm">
            <thead className="text-xs text-text-muted">
              <tr className="border-b border-border-subtle">
                <th className="px-4 py-3 font-semibold">Репетитор</th>
                <th className="px-3 py-3 font-semibold">Учеников</th>
                <th className="px-3 py-3 font-semibold">Занятия</th>
                <th className="px-3 py-3 font-semibold">Часов</th>
                <th className="px-3 py-3 font-semibold">Проверка ДЗ</th>
                <th className="px-3 py-3 font-semibold">Заходил</th>
                <th className="px-3 py-3 text-right font-semibold">Начислено</th>
                <th className="px-4 py-3 text-right font-semibold">Вы должны</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <tr
                  key={t.id}
                  className="border-b border-border-subtle last:border-0 hover:bg-surface-muted/50"
                >
                  <td data-label="Репетитор" className="px-4 py-3">
                    <Link href={`/admin/teachers/${t.id}`} className="font-semibold hover:text-primary">
                      {t.fullName}
                    </Link>
                    <p className="text-xs text-text-muted">{t.email}</p>
                  </td>
                  <td data-label="Учеников" className="px-3 py-3 tabular-nums">
                    {t.activeStudents}
                  </td>
                  <td data-label="Занятия" className="px-3 py-3 tabular-nums">
                    <span className="text-mint">{t.lessons.completed} проведено</span>
                    {t.lessons.cancelled > 0 && (
                      <span className="text-danger">, {t.lessons.cancelled} отменено</span>
                    )}
                    {t.lessons.scheduled > 0 && (
                      <span className="text-text-muted">, {t.lessons.scheduled} впереди</span>
                    )}
                  </td>
                  <td data-label="Часов" className="px-3 py-3 tabular-nums">
                    {t.hours}
                  </td>
                  <td data-label="Проверка ДЗ" className="px-3 py-3 text-xs">
                    {t.avgCheckHours !== null ? `в среднем ${t.avgCheckHours} ч` : "—"}
                    {t.homeworkWaiting > 0 && (
                      <span className={`block ${t.homeworkWaiting > 3 ? "text-danger" : "text-text-muted"}`}>
                        ждут проверки: {t.homeworkWaiting}
                      </span>
                    )}
                  </td>
                  <td data-label="Заходил" className="px-3 py-3 text-xs text-text-muted">
                    {ago(t.lastSeenAt)}
                  </td>
                  <td data-label="Начислено" className="px-3 py-3 text-right tabular-nums">
                    {rub(t.accrued)}
                  </td>
                  <td data-label="Вы должны" className="px-4 py-3 text-right font-semibold tabular-nums">
                    {t.status === "PENDING" ? (
                      <button
                        onClick={() => approve.mutate(t.id)}
                        disabled={approve.isPending}
                        className="rounded-xl bg-[var(--pen-green)] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Подтвердить
                      </button>
                    ) : (
                      rub(t.owed)
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && !isError && !isLoading && (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-sm text-text-muted">
                    {q
                      ? "Нет совпадений"
                      : tab === "PENDING"
                        ? "Новых заявок нет."
                        : tab === "DISMISSED"
                          ? "Уволенных нет."
                          : "Пока никого."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {tab !== "APPROVED" && shown.length > 0 && (
          <p className="text-xs text-text-muted">
            <TeacherStatusChip status={tab} /> Статус меняется в профиле репетитора.
          </p>
        )}
      </div>
    </div>
  );
}
