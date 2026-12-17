"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessagesSquare, Trash2 } from "lucide-react";
import { StatTile } from "@/components/surfaces";
import {
  MoneyForm,
  MonthSwitcher,
  PricingEditor,
  ResetPasswordButton,
  TeacherStatusChip,
} from "@/components/admin-ui";
import { adminApi, ago, monthKey, rub, shortDate } from "@/lib/admin";
import { apiError } from "@/lib/bank";

const LESSON_STATUS = {
  COMPLETED: { label: "проведено", className: "text-mint" },
  CANCELLED: { label: "отменено", className: "text-danger" },
  SCHEDULED: { label: "запланировано", className: "text-text-muted" },
} as const;

export default function AdminTeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const [cursor, setCursor] = useState(new Date());
  const month = monthKey(cursor);
  const {
    data: t,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["admin-teacher", id, month],
    queryFn: () => adminApi.teacher(id, month),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-teacher", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin-teachers"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
  };
  const approve = useMutation({ mutationFn: () => adminApi.approve(id), onSuccess: refresh });
  const dismiss = useMutation({ mutationFn: () => adminApi.dismiss(id), onSuccess: refresh });
  const removePayout = useMutation({
    mutationFn: (pid: string) => adminApi.removePayout(pid),
    onSuccess: refresh,
  });
  const settle = useMutation({
    mutationFn: ({ lessonId, done }: { lessonId: string; done: boolean }) =>
      done ? adminApi.completeLesson(lessonId) : adminApi.cancelLesson(lessonId),
    onSuccess: refresh,
  });

  if (isLoading) return <p className="px-6 pt-8 text-sm text-text-muted md:px-10">Загружаем…</p>;
  if (error || !t)
    return <p className="px-6 pt-8 text-sm text-danger md:px-10">{apiError(error, "Не нашли репетитора")}</p>;

  const active = t.students.filter((s) => s.status !== "ARCHIVED");
  const archived = t.students.filter((s) => s.status === "ARCHIVED");

  return (
    <div>
      <div className="px-6 pt-6 md:px-10">
        <Link
          href="/admin/teachers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-primary"
        >
          <ArrowLeft size={15} /> Все репетиторы
        </Link>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 px-6 pb-5 pt-5 md:px-10">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-[1.75rem] font-extrabold leading-tight">{t.fullName}</h1>
            <TeacherStatusChip status={t.status} />
          </div>
          <p className="mt-1 text-sm text-text-muted">
            {t.email}
            {t.subjects.length ? `, ${t.subjects.join(", ")}` : ""}, заходил {ago(t.lastSeenAt)}
            {t.status === "DISMISSED" && t.dismissedAt ? `, уволен ${shortDate(t.dismissedAt)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/chats?teacher=${t.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle px-4 py-2 text-sm font-semibold hover:border-primary/40 hover:text-primary"
          >
            <MessagesSquare size={15} /> Переписка
          </Link>
          {t.status !== "DISMISSED" && <ResetPasswordButton kind="teachers" id={t.id} name={t.fullName} />}
          {t.status !== "APPROVED" && (
            <button
              onClick={() => approve.mutate()}
              disabled={approve.isPending}
              className="rounded-xl bg-[var(--pen-green)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {t.status === "PENDING" ? "Подтвердить" : "Вернуть на работу"}
            </button>
          )}
          {t.status !== "DISMISSED" && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `Уволить ${t.fullName}? Вход закроется сразу, ${active.length} учеников уйдут в архив у этого репетитора. История и деньги останутся у вас.`,
                  )
                )
                  dismiss.mutate();
              }}
              disabled={dismiss.isPending}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-danger hover:bg-danger/10"
            >
              {t.status === "PENDING" ? "Отклонить" : "Уволить"}
            </button>
          )}
        </div>
      </div>
      {(approve.isError || dismiss.isError) && (
        <p className="px-6 pb-3 text-sm text-danger md:px-10">
          {apiError(approve.error ?? dismiss.error, "Не получилось")}
        </p>
      )}

      <div className="space-y-6 px-6 pb-10 md:px-10">
        <div className="flex justify-end">
          <MonthSwitcher cursor={cursor} onChange={setCursor} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            value={t.lessons.completed}
            label="Занятий проведено"
            hint={`${t.hours} ч, отменено ${t.lessons.cancelled}`}
            tone="blue"
          />
          <StatTile
            value={rub(t.money?.accrued ?? 0)}
            label="Начислено за месяц"
            hint={`выплачено ${rub(t.money?.paidOut ?? 0)}`}
          />
          <StatTile value={rub(t.owed)} label="Вы должны" hint="за всё время, с учётом выплат" tone="coral" />
          <StatTile
            value={t.avgCheckHours !== null ? `${t.avgCheckHours} ч` : "—"}
            label="Проверка домашек"
            hint={t.homeworkWaiting ? `ждут проверки: ${t.homeworkWaiting}` : "всё проверено"}
          />
        </div>

        <section className="sheet p-5">
          <h2 className="font-display font-semibold">Ученики и оплата</h2>
          <p className="mt-1 text-xs text-text-muted">
            Сколько ученик платит вам за занятие и сколько из этого получает репетитор. Репетитор видит только
            свою сумму; цену для ученика — нет.
          </p>
          <ul className="mt-4 divide-y divide-border-subtle">
            {active.map((s) => (
              <li key={s.linkId} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/admin/students/${s.student.id}`} className="font-semibold hover:text-primary">
                    {s.student.fullName}
                    {s.student.grade && (
                      <span className="font-normal text-text-muted">, {s.student.grade}</span>
                    )}
                  </Link>
                  <span className="text-xs text-text-muted">
                    с {shortDate(s.since)}, в этом месяце {s.lessonsThisMonth} зан., последнее{" "}
                    {shortDate(s.lastLessonAt)}
                    {s.nextLessonAt ? `, следующее ${shortDate(s.nextLessonAt)}` : ", следующего нет"}
                  </span>
                </div>
                <div className="mt-2">
                  <PricingEditor link={s} onSaved={refresh} />
                </div>
              </li>
            ))}
            {active.length === 0 && <li className="py-3 text-sm text-text-muted">Сейчас учеников нет.</li>}
          </ul>
          {archived.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-text-muted">Бывшие ученики: {archived.length}</summary>
              <ul className="mt-2 space-y-1">
                {archived.map((s) => (
                  <li key={s.linkId}>
                    <Link href={`/admin/students/${s.student.id}`} className="hover:text-primary">
                      {s.student.fullName}
                    </Link>
                    <span className="text-text-muted">
                      {" "}
                      {shortDate(s.since)} – {shortDate(s.archivedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-[3fr_2fr] [&>*]:min-w-0">
          <section className="sheet p-5">
            <h2 className="font-display font-semibold">Занятия за месяц</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="roster-table w-full min-w-[480px] text-left text-sm">
                <thead className="text-xs text-text-muted">
                  <tr>
                    <th className="py-1.5 pr-3 font-semibold">Когда</th>
                    <th className="py-1.5 pr-3 font-semibold">Ученик</th>
                    <th className="py-1.5 pr-3 font-semibold">Статус</th>
                    <th className="py-1.5 pr-3 text-right font-semibold">Ученик платит</th>
                    <th className="py-1.5 text-right font-semibold">Репетитору</th>
                  </tr>
                </thead>
                <tbody>
                  {t.lessonList.map((l) => (
                    <tr key={l.id} className="border-t border-border-subtle">
                      <td data-label="Когда" className="py-2 pr-3 tabular-nums">
                        {new Date(l.startAt).toLocaleString("ru-RU", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td data-label="Ученик" className="py-2 pr-3">
                        {l.studentName}
                      </td>
                      <td
                        data-label="Статус"
                        className={`py-2 pr-3 text-xs ${LESSON_STATUS[l.status].className}`}
                      >
                        {l.status === "SCHEDULED" && new Date(l.startAt) < new Date() ? (
                          // Прошедшее, но не отмеченное занятие — руководитель может отметить сам
                          <span className="inline-flex items-center gap-1">
                            <span className="text-warning">не отмечено</span>
                            <button
                              onClick={() => settle.mutate({ lessonId: l.id, done: true })}
                              disabled={settle.isPending}
                              className="rounded-md px-1.5 py-0.5 font-semibold text-mint hover:bg-[var(--pen-green)]/10"
                            >
                              проведено
                            </button>
                            <button
                              onClick={() => settle.mutate({ lessonId: l.id, done: false })}
                              disabled={settle.isPending}
                              className="rounded-md px-1.5 py-0.5 font-semibold text-danger hover:bg-danger/10"
                            >
                              отменено
                            </button>
                          </span>
                        ) : (
                          LESSON_STATUS[l.status].label
                        )}
                      </td>
                      <td data-label="Ученик платит" className="py-2 pr-3 text-right tabular-nums">
                        {l.status === "COMPLETED" ? rub(l.charge) : ""}
                      </td>
                      <td data-label="Репетитору" className="py-2 text-right tabular-nums">
                        {l.status === "COMPLETED" ? rub(l.pay) : ""}
                      </td>
                    </tr>
                  ))}
                  {t.lessonList.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-text-muted">
                        В этом месяце занятий нет.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="sheet space-y-4 p-5">
            <div>
              <h2 className="font-display font-semibold">Выплаты</h2>
              <p className="mt-1 text-xs text-text-muted">
                Отметьте, сколько и когда вы перевели репетитору.
              </p>
            </div>
            <MoneyForm
              submitLabel="Записать выплату"
              defaultAmount={t.owed}
              onSubmit={async (data) => {
                await adminApi.addPayout({ teacherId: id, ...data });
                refresh();
              }}
            />
            <ul className="divide-y divide-border-subtle text-sm">
              {t.payouts.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <span className="w-20 shrink-0 tabular-nums text-text-muted">{shortDate(p.paidAt)}</span>
                  <span className="min-w-0 flex-1 truncate text-text-muted">{p.note}</span>
                  <span className="font-semibold tabular-nums">{rub(p.amount)}</span>
                  <button
                    onClick={() => {
                      if (window.confirm("Удалить запись о выплате?")) removePayout.mutate(p.id);
                    }}
                    aria-label="Удалить выплату"
                    className="grid h-7 w-7 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
              {t.payouts.length === 0 && <li className="py-2 text-text-muted">Выплат ещё не было.</li>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
