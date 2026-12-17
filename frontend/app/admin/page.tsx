"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/surfaces";
import { MonthSwitcher } from "@/components/admin-ui";
import { adminApi, monthKey, rub, shortDate } from "@/lib/admin";

export default function AdminOverviewPage() {
  const queryClient = useQueryClient();
  const [cursor, setCursor] = useState(new Date());
  const month = monthKey(cursor);
  const { data } = useQuery({ queryKey: ["admin-overview", month], queryFn: () => adminApi.overview(month) });
  const { data: teachers } = useQuery({
    queryKey: ["admin-teachers", month],
    queryFn: () => adminApi.teachers(month),
  });
  const { data: signals } = useQuery({ queryKey: ["admin-signals"], queryFn: adminApi.signals });

  const approve = useMutation({
    mutationFn: (id: string) => adminApi.approve(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-teachers"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-search"] });
    },
  });

  const pending = (teachers ?? []).filter((t) => t.status === "PENDING");
  const m = data?.money;
  const signalCount = signals ? signals.contacts.length + signals.atRisk.length + signals.checkIns.length : 0;

  return (
    <div>
      <PageHeader
        title="Сводка"
        subtitle="Деньги, занятия и люди центра за месяц."
        action={<MonthSwitcher cursor={cursor} onChange={setCursor} />}
      />

      <div className="space-y-6 px-6 pb-10 md:px-10">
        {pending.length > 0 && (
          <section
            className="sheet marked p-5"
            style={{ "--marker-accent": "var(--marker-yellow)" } as React.CSSProperties}
          >
            <h2 className="font-display font-semibold">Ждут подтверждения: {pending.length}</h2>
            <ul className="mt-3 divide-y divide-border-subtle">
              {pending.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/teachers/${t.id}`} className="font-semibold hover:text-primary">
                      {t.fullName}
                    </Link>
                    <p className="text-xs text-text-muted">
                      {t.email}, зарегистрировался {shortDate(t.registeredAt)}
                      {t.subjects.length ? `, ${t.subjects.join(", ")}` : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => approve.mutate(t.id)}
                    disabled={approve.isPending}
                    className="rounded-xl bg-[var(--pen-green)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    Подтвердить
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {m && data && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile
                value={rub(m.charged)}
                label="Стоимость проведённых занятий"
                hint={`${m.lessons} занятий`}
                tone="blue"
              />
              <StatTile value={rub(m.received)} label="Получено от учеников" tone="green" />
              <StatTile
                value={rub(m.accrued)}
                label="Начислено репетиторам"
                hint={`выплачено ${rub(m.paidOut)}`}
              />
              <StatTile
                value={rub(m.margin)}
                label="Доход центра"
                hint="стоимость занятий минус доля репетиторов"
                tone="yellow"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile value={data.activeStudents} label="Учеников занимается" />
              <StatTile
                value={data.teachers.approved}
                label="Репетиторов работает"
                hint={data.teachers.pending ? `ещё ${data.teachers.pending} ждут подтверждения` : undefined}
              />
              <StatTile
                value={rub(m.owedToTeachers)}
                label="Вы должны репетиторам"
                hint="за всё время"
                tone="coral"
              />
              <StatTile value={rub(m.studentDebt)} label="Долги учеников" hint="за всё время" tone="coral" />
            </div>
          </>
        )}

        {m && m.unpricedLessons > 0 && (
          <p className="rounded-xl bg-[var(--marker-yellow)]/20 px-4 py-3 text-sm">
            {m.unpricedLessons} проведённых занятий без цены — они не попали в деньги. Укажите цены в профилях{" "}
            <Link href="/admin/teachers" className="font-semibold text-primary hover:underline">
              репетиторов
            </Link>
            .
          </p>
        )}

        {signals && (
          <Link href="/admin/signals" className="sheet lift flex flex-wrap items-center gap-4 p-5">
            <span
              className={`grid h-12 w-12 place-items-center rounded-full font-display text-lg font-extrabold ${
                signalCount ? "bg-[var(--pen-red)]/12 text-danger" : "bg-[var(--pen-green)]/12 text-mint"
              }`}
            >
              {signalCount}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Сигналы</span>
              <span className="block text-sm text-text-muted">
                Контакты в переписке: {signals.contacts.length}, ученики в зоне риска: {signals.atRisk.length}
                , расхождения в сверке: {signals.checkIns.length}
              </span>
            </span>
          </Link>
        )}
      </div>
    </div>
  );
}
