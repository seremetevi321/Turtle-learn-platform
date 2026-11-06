"use client";

import { use } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessagesSquare, Trash2 } from "lucide-react";
import { StatTile } from "@/components/surfaces";
import { Balance, MoneyForm, PricingEditor, ResetPasswordButton } from "@/components/admin-ui";
import { adminApi, ago, rub, shortDate } from "@/lib/admin";
import { apiError } from "@/lib/bank";

const LESSON_STATUS = {
  COMPLETED: { label: "проведено", className: "text-mint" },
  CANCELLED: { label: "отменено", className: "text-danger" },
  SCHEDULED: { label: "запланировано", className: "text-text-muted" },
} as const;

export default function AdminStudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const { data: s, isLoading, error } = useQuery({ queryKey: ["admin-student", id], queryFn: () => adminApi.student(id) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-student", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin-students"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
  };
  const removePayment = useMutation({ mutationFn: (pid: string) => adminApi.removePayment(pid), onSuccess: refresh });

  if (isLoading) return <p className="px-6 pt-8 text-sm text-text-muted md:px-10">Загружаем…</p>;
  if (error || !s) return <p className="px-6 pt-8 text-sm text-danger md:px-10">{apiError(error, "Не нашли ученика")}</p>;

  const balance = s.money?.balance ?? 0;

  return (
    <div>
      <div className="px-6 pt-6 md:px-10">
        <Link href="/admin/students" className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-primary">
          <ArrowLeft size={15} /> Все ученики
        </Link>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4 px-6 pb-5 pt-5 md:px-10">
        <div>
          <h1 className="font-display text-[1.75rem] font-extrabold leading-tight">{s.fullName}</h1>
          <p className="mt-1 text-sm text-text-muted">
            {[s.grade, s.email].filter(Boolean).join(", ")}
            {s.email ? ", " : ""}заходил {ago(s.lastSeenAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/chats?student=${s.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle px-4 py-2 text-sm font-semibold hover:border-primary/40 hover:text-primary"
          >
            <MessagesSquare size={15} /> Переписка
          </Link>
          {s.email && <ResetPasswordButton kind="students" id={s.id} name={s.fullName} />}
        </div>
      </div>

      <div className="space-y-6 px-6 pb-10 md:px-10">
        <div className="grid gap-4 sm:grid-cols-3">
          <StatTile value={rub(s.money?.charged ?? 0)} label="Занятий на сумму за месяц" hint={`${s.money?.lessons ?? 0} занятий`} tone="blue" />
          <StatTile value={rub(s.money?.paid ?? 0)} label="Оплачено за месяц" tone="green" />
          <StatTile
            value={balance < 0 ? rub(-balance) : rub(balance)}
            label={balance < 0 ? "Долг" : "Оплачено вперёд"}
            hint="за всё время"
            tone={balance < 0 ? "coral" : "ink"}
          />
        </div>

        <section className="sheet p-5">
          <h2 className="font-display font-semibold">Репетиторы и цены</h2>
          <ul className="mt-3 divide-y divide-border-subtle">
            {s.links.map((l) => (
              <li key={l.linkId} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/admin/teachers/${l.teacher.id}`} className="font-semibold hover:text-primary">
                    {l.teacher.fullName}
                  </Link>
                  <span className="text-xs text-text-muted">
                    {l.status === "ARCHIVED" ? `занимался ${shortDate(l.since)} – ${shortDate(l.archivedAt)}` : `с ${shortDate(l.since)}`}
                  </span>
                </div>
                {l.status !== "ARCHIVED" && (
                  <div className="mt-2">
                    <PricingEditor link={l} onSaved={refresh} />
                  </div>
                )}
              </li>
            ))}
            {s.links.length === 0 && <li className="py-3 text-sm text-text-muted">Пока ни к кому не прикреплён.</li>}
          </ul>
        </section>

        <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <section className="sheet space-y-4 p-5">
            <div>
              <h2 className="font-display font-semibold">Оплаты</h2>
              <p className="mt-1 text-xs text-text-muted">Деньги, которые ученик (или родители) заплатили вам.</p>
            </div>
            <MoneyForm
              submitLabel="Внести оплату"
              defaultAmount={balance < 0 ? -balance : undefined}
              onSubmit={async (data) => {
                await adminApi.addPayment({ studentId: id, ...data });
                refresh();
              }}
            />
            <div className="text-sm">
              Баланс: <Balance value={balance} />
            </div>
            <ul className="divide-y divide-border-subtle text-sm">
              {s.payments.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <span className="w-20 shrink-0 tabular-nums text-text-muted">{shortDate(p.paidAt)}</span>
                  <span className="min-w-0 flex-1 truncate text-text-muted">{p.note}</span>
                  <span className="font-semibold tabular-nums">{rub(p.amount)}</span>
                  <button
                    onClick={() => {
                      if (window.confirm("Удалить запись об оплате?")) removePayment.mutate(p.id);
                    }}
                    aria-label="Удалить оплату"
                    className="grid h-7 w-7 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
              {s.payments.length === 0 && <li className="py-2 text-text-muted">Оплат ещё не было.</li>}
            </ul>
          </section>

          <section className="sheet p-5">
            <h2 className="font-display font-semibold">Занятия</h2>
            <ul className="mt-3 divide-y divide-border-subtle text-sm">
              {s.lessons.slice(0, 25).map((l) => (
                <li key={l.id} className="flex items-center gap-3 py-2">
                  <span className="w-28 shrink-0 tabular-nums text-text-muted">
                    {new Date(l.startAt).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{l.teacherName}</span>
                  <span className={`text-xs ${LESSON_STATUS[l.status].className}`}>{LESSON_STATUS[l.status].label}</span>
                  <span className="w-20 text-right tabular-nums">{l.charge !== null ? rub(l.charge) : ""}</span>
                </li>
              ))}
              {s.lessons.length === 0 && <li className="py-2 text-text-muted">Занятий ещё не было.</li>}
            </ul>
          </section>
        </div>

        <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <section className="sheet p-5">
            <h2 className="font-display font-semibold">Пробники</h2>
            <ul className="mt-3 divide-y divide-border-subtle text-sm">
              {s.mockExams.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-2">
                  <span className="w-20 shrink-0 tabular-nums text-text-muted">{shortDate(m.checkedAt)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {m.title}
                    <span className="text-text-muted">, {m.teacher.fullName}</span>
                  </span>
                  <span className="font-display font-bold tabular-nums">
                    {m.score}
                    <span className="text-text-muted">/{m.maxScore ?? 100}</span>
                  </span>
                </li>
              ))}
              {s.mockExams.length === 0 && <li className="py-2 text-text-muted">Проверенных пробников пока нет.</li>}
            </ul>
          </section>

          <section className="sheet p-5">
            <h2 className="font-display font-semibold">Сверка от ученика</h2>
            <p className="mt-1 text-xs text-text-muted">Раз в неделю ученик отвечает, сколько занятий было. Репетитор этого не видит.</p>
            <ul className="mt-3 divide-y divide-border-subtle text-sm">
              {s.checkIns.map((c) => (
                <li key={c.id} className="py-2">
                  <div className="flex items-center gap-3">
                    <span className="w-24 shrink-0 tabular-nums text-text-muted">неделя {shortDate(c.weekStart)}</span>
                    <span className="min-w-0 flex-1 truncate">{c.teacherName}</span>
                    <span className="tabular-nums">{c.reportedLessons} зан.</span>
                    {c.rating && <span className="text-warning">{"★".repeat(c.rating)}</span>}
                  </div>
                  {c.comment && <p className="mt-0.5 text-xs text-text-muted">{c.comment}</p>}
                </li>
              ))}
              {s.checkIns.length === 0 && <li className="py-2 text-text-muted">Ответов ещё не было.</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
