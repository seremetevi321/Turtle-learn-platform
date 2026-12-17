"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/surfaces";
import { MonthSwitcher } from "@/components/admin-ui";
import { adminApi, monthKey, rub } from "@/lib/admin";

export default function AdminOverviewPage() {
  const [cursor, setCursor] = useState(new Date());
  const month = monthKey(cursor);
  const { data } = useQuery({ queryKey: ["admin-overview", month], queryFn: () => adminApi.overview(month) });
  const { data: signals } = useQuery({ queryKey: ["admin-signals"], queryFn: adminApi.signals });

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
        {m && data && (
          <>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Link href="/admin/students">
                <StatTile value={data.activeStudents} label="Учеников" tone="blue" />
              </Link>
              <Link href="/admin/teachers">
                <StatTile value={data.teachers.approved} label="Репетиторов" />
              </Link>
              <Link href={`/admin/finance?month=${month}`}>
                <StatTile value={m.lessons} label="Проведено уроков" tone="green" />
              </Link>
              <Link href={`/admin/finance?month=${month}`}>
                <StatTile value={rub(m.margin)} label="Доход центра" tone="yellow" />
              </Link>
            </div>
            <Link href="/admin/requests" className="sheet lift flex items-center gap-4 p-5">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 font-display text-lg font-bold text-primary">
                {data.teachers.pending}
              </span>
              <span className="font-semibold">Заявки репетиторов</span>
              <span className="ml-auto text-primary">→</span>
            </Link>
            <div className="grid gap-3 sm:grid-cols-2">
              <Link className="sheet lift p-5" href={`/admin/finance/payments?month=${month}`}>
                Долги учеников <strong className="block text-lg mt-1">{rub(m.studentDebt)} →</strong>
              </Link>
              <Link className="sheet lift p-5" href={`/admin/finance/payouts?month=${month}`}>
                К выплате репетиторам{" "}
                <strong className="block text-lg mt-1">{rub(m.owedToTeachers)} →</strong>
              </Link>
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
              <span className="block font-semibold">Требуют внимания</span>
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
