"use client";
import { Retry } from "@/components/feedback";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { financeApi } from "@/lib/endpoints";
import type { FinanceLessonRow } from "@/lib/endpoints";

const money = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function TeacherFinancePage() {
  const [cursor, setCursor] = useState(new Date());
  const month = monthKey(cursor);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["finance", month],
    refetchOnMount: "always",
    refetchInterval: 60_000,
    queryFn: () => financeApi.report(month),
  });

  const summary = data?.summary;
  const [filter, setFilter] = useState("");
  const matches = (s: string) => s.toLowerCase().includes(filter.trim().toLowerCase());
  const shown = data?.lessons.filter((l) => matches(l.studentName));

  return (
    <div>
      {isError && <Retry retry={refetch} />}
      <PageHeader
        title="Финансы"
        subtitle="Проведённые занятия и ваш заработок за месяц. Оплату за занятия указывает руководитель."
      />

      <div className="px-6 md:px-10 pb-10">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            aria-label="Предыдущий месяц"
            className="grid h-9 w-9 place-items-center rounded-xl border border-border-subtle hover:bg-surface-muted transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-[160px] text-center font-display font-semibold capitalize">
            {cursor.toLocaleDateString("ru-RU", { month: "long", year: "numeric" })}
          </span>
          <button
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            aria-label="Следующий месяц"
            className="grid h-9 w-9 place-items-center rounded-xl border border-border-subtle hover:bg-surface-muted transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {isLoading && <p className="mt-6 text-sm text-text-muted">Загружаем…</p>}

        {summary && (
          <>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Заработано"
                value={money(summary.earned)}
                accent="text-mint"
                hint={
                  data.lessons.some((l) => l.rate === null)
                    ? "Часть занятий без оплаты — руководитель ещё не указал сумму"
                    : undefined
                }
              />
              <StatCard label="Занятий проведено" value={String(summary.completedCount)} />
              <StatCard
                label="Отменено"
                value={String(summary.cancelledCount)}
                accent={summary.cancelledCount > 0 ? "text-danger" : undefined}
              />
              <StatCard
                label="Средний чек"
                value={money(summary.averagePerLesson)}
                hint={`Учеников: ${summary.activeStudents} · впереди: ${summary.scheduledCount}`}
              />
            </div>

            {!!data.lessons.length && (
              <input
                className="sheet p-3 w-full mt-4"
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Найти ученика в отчёте"
                aria-label="Найти ученика в отчёте"
              />
            )}
            {summary.perStudent.length > 0 && (
              <div className="mt-6 sheet p-5">
                <h3 className="font-display font-semibold">По ученикам</h3>
                <ul className="mt-3 space-y-2">
                  {summary.perStudent
                    .filter((s) => matches(s.studentName))
                    .map((s, i) => (
                      <li
                        key={s.studentName + i}
                        className="flex items-center justify-between border-b border-border-subtle pb-2 text-sm last:border-0"
                      >
                        <span>{s.studentName}</span>
                        <span className="text-text-muted">
                          {s.lessons} зан. ·{" "}
                          <span className="font-semibold text-foreground">{money(s.earned)}</span>
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <h3 className="mt-8 font-display font-semibold">Проведённые занятия</h3>
            <p className="mt-1 text-sm text-text-muted">
              Сумма за занятие — та, что указал руководитель для этого ученика.
            </p>

            <div className="mt-3 space-y-2">
              {filter && shown?.length === 0 && <p>Нет совпадений</p>}
              {shown?.map((row) => (
                <PaymentRow key={row.lessonId} row={row} />
              ))}
              {data.lessons.length === 0 && (
                <p className="text-sm text-text-muted">
                  В этом месяце ещё нет проведённых занятий. После окончания урока по расписанию начисление
                  появится здесь автоматически.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  accent,
  hint,
}: {
  label: string;
  value: string;
  accent?: string;
  hint?: string;
}) {
  return (
    <div className="sheet lift p-5">
      <p className={`font-display text-2xl font-extrabold ${accent ?? "text-foreground"}`}>{value}</p>
      <p className="mt-1 text-sm text-text-muted">{label}</p>
      {hint && <p className="mt-1 text-xs text-text-muted">{hint}</p>}
    </div>
  );
}

function PaymentRow({ row }: { row: FinanceLessonRow }) {
  return (
    <div className="sheet flex flex-wrap items-center gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {row.studentName}
          {row.subject && <span className="text-text-muted">, {row.subject}</span>}
        </p>
        <p className="text-sm text-text-muted">
          {new Date(row.startAt).toLocaleString("ru-RU", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      </div>
      {row.rate === null ? (
        <span className="rounded-full bg-surface-muted px-3 py-1.5 text-xs font-semibold text-text-muted">
          сумму ещё не указал руководитель
        </span>
      ) : (
        <span className="rounded-full bg-mint/15 px-3 py-1.5 text-sm font-semibold text-mint">
          {money(row.effectiveAmount)}
        </span>
      )}
    </div>
  );
}
