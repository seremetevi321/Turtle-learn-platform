"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Balance, inputClass } from "@/components/admin-ui";
import { adminApi, shortDate } from "@/lib/admin";

export default function AdminStudentsPage() {
  const [q, setQ] = useState("");
  const [onlyDebt, setOnlyDebt] = useState(false);
  const { data: students, isLoading } = useQuery({
    queryKey: ["admin-students"],
    queryFn: () => adminApi.students(),
  });

  const query = q.trim().toLowerCase();
  const shown = (students ?? []).filter(
    (s) =>
      (!onlyDebt || s.balance < 0) &&
      (!query ||
        s.fullName.toLowerCase().includes(query) ||
        s.teachers.some((t) => t.name.toLowerCase().includes(query))),
  );

  return (
    <div>
      <PageHeader
        title="Ученики"
        subtitle="Все ученики центра: у кого занимаются, сколько занятий в этом месяце и баланс оплат."
      />
      <div className="space-y-4 px-6 pb-10 md:px-10">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[240px] flex-1 sm:max-w-sm">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ученик или репетитор"
              className={`${inputClass} w-full pl-9`}
            />
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyDebt} onChange={(e) => setOnlyDebt(e.target.checked)} />
            Только с долгом
          </label>
          <span className="text-sm text-text-muted">
            {shown.length} из {students?.length ?? 0}
          </span>
        </div>

        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}

        <div className="sheet overflow-x-auto">
          <table className="roster-table w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs text-text-muted">
              <tr className="border-b border-border-subtle">
                <th className="px-4 py-3 font-semibold">Ученик</th>
                <th className="px-3 py-3 font-semibold">Репетиторы</th>
                <th className="px-3 py-3 font-semibold">Занятий в месяце</th>
                <th className="px-3 py-3 font-semibold">Последнее</th>
                <th className="px-4 py-3 text-right font-semibold">Баланс</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr
                  key={s.id}
                  className="border-b border-border-subtle last:border-0 hover:bg-surface-muted/50"
                >
                  <td data-label="Ученик" className="px-4 py-3">
                    <Link href={`/admin/students/${s.id}`} className="font-semibold hover:text-primary">
                      {s.fullName}
                    </Link>
                    <p className="text-xs text-text-muted">{[s.grade, s.email].filter(Boolean).join(", ")}</p>
                  </td>
                  <td data-label="Репетиторы" className="px-3 py-3">
                    {s.teachers.length === 0 && <span className="text-text-muted">без репетитора</span>}
                    {s.teachers.map((t) => (
                      <Link
                        key={t.linkId}
                        href={`/admin/teachers/${t.teacherId}`}
                        className={`mr-2 inline-block hover:text-primary ${t.status === "ARCHIVED" ? "text-text-muted line-through" : ""}`}
                      >
                        {t.name}
                      </Link>
                    ))}
                  </td>
                  <td data-label="Занятий в месяце" className="px-3 py-3 tabular-nums">
                    {s.lessonsThisMonth}
                  </td>
                  <td data-label="Последнее" className="px-3 py-3 text-text-muted">
                    {shortDate(s.lastLessonAt)}
                  </td>
                  <td data-label="Баланс" className="px-4 py-3 text-right">
                    <Balance value={s.balance} />
                  </td>
                </tr>
              ))}
              {shown.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-text-muted">
                    Никого не нашли.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
