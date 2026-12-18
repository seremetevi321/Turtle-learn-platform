"use client";
import { Retry, Failure } from "@/components/feedback";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/surfaces";
import { Balance, MoneyForm, MonthSwitcher } from "@/components/admin-ui";
import { adminApi, monthKey, rub, shortDate } from "@/lib/admin";

import { useSearchParams } from "next/navigation";
const views = {
  overview: "Финансы за месяц",
  payments: "Оплаты учеников",
  payouts: "Выплаты репетиторам",
  history: "История операций",
};
export function Accounts({ view }: { view: keyof typeof views }) {
  const initial = useSearchParams().get("month");
  const overview = view === "overview",
    history = view === "history";

  const queryClient = useQueryClient();
  const [cursor, setCursor] = useState(() =>
    initial && /^20\d\d-(0[1-9]|1[0-2])$/.test(initial) ? new Date(initial + "-01T12:00:00") : new Date(),
  );
  const month = monthKey(cursor);
  const {
    data: ledger,
    isError: ledgerFailed,
    refetch: retryLedger,
  } = useQuery({
    enabled: !history,
    queryKey: ["admin-ledger", month],
    refetchOnMount: "always",
    queryFn: () => adminApi.ledger(month),
  });
  const {
    data: records,
    isError: recordsFailed,
    refetch: retryRecords,
  } = useQuery({
    enabled: history,
    queryKey: ["admin-records", month],
    queryFn: () => adminApi.records(month),
  });
  const [payTo, setPayTo] = useState<string | null>(null);
  const [payFrom, setPayFrom] = useState<string | null>(null);

  const refresh = () => {
    for (const key of [
      "admin-ledger",
      "admin-records",
      "admin-overview",
      "admin-teachers",
      "admin-students",
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
  const removePayment = useMutation({ mutationFn: adminApi.removePayment, onSuccess: refresh });
  const removePayout = useMutation({ mutationFn: adminApi.removePayout, onSuccess: refresh });
  const t = ledger?.totals;
  const [name, setName] = useState("");
  const [debt, setDebt] = useState(false);
  const matches = (s: string) => s.toLowerCase().includes(name.trim().toLowerCase());
  const teachers = ledger?.teachers.filter((r) => matches(r.name) && (!debt || r.owed > 0));
  const students = ledger?.students.filter((r) => matches(r.name) && (!debt || r.balance < 0));

  return (
    <div>
      <PageHeader
        title={views[view]}
        subtitle={
          overview
            ? "Итоги за выбранный месяц. Остатки и долги учитывают весь период."
            : history
              ? "Поступления и выплаты за выбранный месяц."
              : "Остатки и долги рассчитаны за всё время."
        }
        action={
          <MonthSwitcher
            cursor={cursor}
            onChange={(next) => {
              setPayTo(null);
              setPayFrom(null);
              setCursor(next);
            }}
          />
        }
      />
      <div className="space-y-6 px-6 pb-10 md:px-10">
        {history
          ? !records && !recordsFailed && <p role="status">Загружаем операции…</p>
          : !ledger && !ledgerFailed && <p role="status">Загружаем расчёты…</p>}
        {!history && ledgerFailed && <Retry retry={retryLedger} />}
        {history && recordsFailed && <Retry retry={retryRecords} />}
        <Failure error={removePayment.error ?? removePayout.error} />
        {overview && t && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              value={rub(t.charged)}
              label="Стоимость занятий"
              hint={`${t.lessons} проведено`}
              tone="blue"
            />
            <StatTile value={rub(t.received)} label="Получено от учеников" tone="green" />
            <StatTile
              value={rub(t.accrued)}
              label="Начислено репетиторам"
              hint={`выплачено ${rub(t.paidOut)}`}
            />
            <StatTile value={rub(t.margin)} label="Доход центра" tone="yellow" />
          </div>
        )}
        {overview && t && (
          <section className="sheet space-y-4 p-4">
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <p>
                Поступления минус выплаты за месяц
                <strong className="block text-lg">{rub(t.received - t.paidOut)}</strong>
              </p>
              <p>
                Долги учеников за всё время<strong className="block text-lg">{rub(t.studentDebt)}</strong>
              </p>
              <p>
                К выплате за всё время<strong className="block text-lg">{rub(t.owedToTeachers)}</strong>
              </p>
            </div>
          </section>
        )}
        {overview && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Link
              className="sheet lift p-4 text-primary font-semibold"
              href={`/admin/finance/payments?month=${month}`}
            >
              Внести оплату →
            </Link>
            <Link
              className="sheet lift p-4 text-primary font-semibold"
              href={`/admin/finance/payouts?month=${month}`}
            >
              Записать выплату →
            </Link>
            <Link
              className="sheet lift p-4 text-primary font-semibold"
              href={`/admin/finance/history?month=${month}`}
            >
              История операций →
            </Link>
          </div>
        )}
        {!overview && !history && (
          <section className="sheet p-3">
            <div className="flex gap-3 flex-wrap items-center">
              <input
                type="search"
                className="flex-1 rounded-xl p-3 min-w-0 bg-surface-muted"
                placeholder={view === "payments" ? "Найти ученика" : "Найти репетитора"}
                aria-label="Поиск по расчётам"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <label className="text-sm flex items-center gap-2 py-2">
                <input type="checkbox" checked={debt} onChange={(e) => setDebt(e.target.checked)} />
                Только с задолженностью
              </label>
            </div>
          </section>
        )}
        {!history && t && t.unpricedLessons > 0 && (
          <p className="rounded-xl bg-[var(--marker-yellow)]/20 px-4 py-3 text-sm">
            {t.unpricedLessons} занятий без цены — они посчитаны как 0 ₽. Укажите цены в профилях репетиторов.
          </p>
        )}

        {view === "payouts" && ledger && (
          <section className="sheet p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display font-semibold">Репетиторы</h2>
              {overview && t && (
                <span className="text-sm text-text-muted">
                  вы должны всего: <b className="text-foreground">{rub(t.owedToTeachers)}</b>
                </span>
              )}
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="finance-table staff w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs text-text-muted">
                  <tr>
                    <th className="py-1.5 pr-3 font-semibold">Репетитор</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Занятий</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Начислено</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Выплачено</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Должны</th>
                    <th className="py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {teachers?.map((r) => (
                    <Fragment key={r.teacherId}>
                      <tr className="border-t border-border-subtle">
                        <td className="py-2 pr-3">
                          <Link
                            href={`/admin/teachers/${r.teacherId}`}
                            className="font-medium hover:text-primary"
                          >
                            {r.name}
                          </Link>
                          {r.unpricedLessons > 0 && (
                            <span className="ml-2 text-xs text-warning">без цены: {r.unpricedLessons}</span>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.lessons}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{rub(r.accrued)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{rub(r.paidOut)}</td>
                        <td
                          className={`py-2 pr-3 text-right font-semibold tabular-nums ${r.owed > 0 ? "" : "text-text-muted"}`}
                        >
                          {rub(r.owed)}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            onClick={() => setPayTo(payTo === r.teacherId ? null : r.teacherId)}
                            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
                          >
                            Выплатить
                          </button>
                        </td>
                      </tr>
                      {payTo === r.teacherId && (
                        <tr>
                          <td colSpan={6} className="pb-3">
                            <MoneyForm
                              submitLabel="Записать выплату"
                              defaultAmount={r.owed}
                              onSubmit={async (data) => {
                                await adminApi.addPayout({ teacherId: r.teacherId, ...data });
                                setPayTo(null);
                                refresh();
                              }}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                  {teachers?.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-text-muted">
                        {name || debt ? "Нет совпадений" : "В этом месяце начислений нет."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {view === "payments" && ledger && (
          <section className="sheet p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display font-semibold">Ученики</h2>
              {overview && t && (
                <span className="text-sm text-text-muted">
                  долги учеников: <b className="text-danger">{rub(t.studentDebt)}</b>
                </span>
              )}
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="finance-table pupils w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs text-text-muted">
                  <tr>
                    <th className="py-1.5 pr-3 font-semibold">Ученик</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Занятий</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">На сумму</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Оплачено</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Баланс</th>
                    <th className="py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {students?.map((r) => (
                    <Fragment key={r.studentId}>
                      <tr className="border-t border-border-subtle">
                        <td className="py-2 pr-3">
                          <Link
                            href={`/admin/students/${r.studentId}`}
                            className="font-medium hover:text-primary"
                          >
                            {r.name}
                          </Link>
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">{r.lessons}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{rub(r.charged)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{rub(r.paid)}</td>
                        <td className="py-2 pr-3 text-right">
                          <Balance value={r.balance} />
                        </td>
                        <td className="py-2 text-right">
                          <button
                            onClick={() => setPayFrom(payFrom === r.studentId ? null : r.studentId)}
                            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
                          >
                            Внести оплату
                          </button>
                        </td>
                      </tr>
                      {payFrom === r.studentId && (
                        <tr>
                          <td colSpan={6} className="pb-3">
                            <MoneyForm
                              submitLabel="Внести оплату"
                              defaultAmount={r.balance < 0 ? -r.balance : undefined}
                              onSubmit={async (data) => {
                                await adminApi.addPayment({ studentId: r.studentId, ...data });
                                setPayFrom(null);
                                refresh();
                              }}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                  {students?.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-text-muted">
                        {name || debt ? "Нет совпадений" : "В этом месяце занятий и оплат нет."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-text-muted">
              Оплату от ученика, которого нет в списке за этот месяц, можно внести в его профиле в разделе
              «Ученики».
            </p>
          </section>
        )}

        {history && records && (
          <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            <section className="sheet p-5">
              <h2 className="font-display font-semibold">Оплаты учеников за месяц</h2>
              <ul className="mt-3 divide-y divide-border-subtle text-sm">
                {records?.payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2">
                    <span className="w-16 shrink-0 tabular-nums text-text-muted">{shortDate(p.paidAt)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {p.student.fullName}
                      {p.note && <span className="text-text-muted">, {p.note}</span>}
                    </span>
                    <span className="font-semibold tabular-nums">{rub(p.amount)}</span>
                    <button
                      onClick={() =>
                        window.confirm("Удалить запись об оплате?") && removePayment.mutate(p.id)
                      }
                      aria-label="Удалить оплату"
                      className="grid h-7 w-7 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
                {records?.payments.length === 0 && <li className="py-2 text-text-muted">Оплат не было.</li>}
              </ul>
            </section>
            <section className="sheet p-5">
              <h2 className="font-display font-semibold">Выплаты репетиторам за месяц</h2>
              <ul className="mt-3 divide-y divide-border-subtle text-sm">
                {records?.payouts.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2">
                    <span className="w-16 shrink-0 tabular-nums text-text-muted">{shortDate(p.paidAt)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {p.teacher.fullName}
                      {p.note && <span className="text-text-muted">, {p.note}</span>}
                    </span>
                    <span className="font-semibold tabular-nums">{rub(p.amount)}</span>
                    <button
                      onClick={() => window.confirm("Удалить запись о выплате?") && removePayout.mutate(p.id)}
                      aria-label="Удалить выплату"
                      className="grid h-7 w-7 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
                {records?.payouts.length === 0 && <li className="py-2 text-text-muted">Выплат не было.</li>}
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
