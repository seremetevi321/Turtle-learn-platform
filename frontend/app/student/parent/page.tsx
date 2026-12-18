"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { Sheet, SheetTitle, Empty } from "@/components/surfaces";
import { Turtle } from "@/components/turtle";
import { Retry } from "@/components/feedback";
import {
  getReport,
  coverage,
  outstanding,
  submitted,
  topicResults,
  workRatio,
  workState,
  type Report,
  type Work,
} from "@/lib/parent";

const money = (n: number) => n.toLocaleString("ru-RU") + " ₽";
const date = (s: string) =>
  new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
const time = (s: string) =>
  new Date(s).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const tabs = ["Обзор", "Работы", "Финансы"];
const row =
  "flex flex-wrap justify-between items-center py-3 gap-x-3 gap-y-1 border-b border-border-subtle last:border-0";
const muted = "text-xs text-text-muted";
const select = "bg-surface text-sm border border-border-subtle rounded-xl px-3 py-2 max-w-full";
function Bar({ value }: { value: number }) {
  return (
    <div className="h-2 rounded-full bg-surface-muted overflow-hidden mt-2">
      <div
        className="bg-primary h-full rounded-full"
        style={{ width: Math.min(100, Math.max(0, value)) + "%" }}
      />
    </div>
  );
}
function More({ shown, total, more }: { shown: number; total: number; more: () => void }) {
  return total > shown ? (
    <button className="tool-button text-primary mt-2" onClick={more}>
      Показать ещё · {total - shown}
    </button>
  ) : null;
}
export default function ParentPage() {
  const { data, isError, refetch } = useQuery({
    queryKey: ["student-parent"],
    queryFn: getReport,
    refetchOnMount: "always",
    refetchInterval: 60000,
  });
  return (
    <>
      <PageHeader
        title="Родитель"
        subtitle={
          data
            ? [data.student.fullName, data.student.grade].filter(Boolean).join(" · ")
            : "Отчёт об учёбе и оплатах"
        }
      />
      <div className="px-4 md:px-10 pb-12 text-sm max-w-6xl space-y-4 [overflow-wrap:anywhere]">
        {isError ? (
          <Retry retry={refetch} />
        ) : data ? (
          <ReportView data={data} />
        ) : (
          <p role="status">Собираем отчёт…</p>
        )}
      </div>
    </>
  );
}

function ReportView({ data }: { data: Report }) {
  const [tab, setTab] = useState(0);
  const [lateOnly, setLateOnly] = useState(false);
  const [days, setDays] = useState(0);
  const now = Date.parse(data.asOf);
  const since = days ? now - days * 86400000 : 0;
  const inPeriod = (w: Work) => Date.parse(w.createdAt) >= since;
  const hw = data.homework.filter(inPeriod),
    works = data.works.filter(inPeriod),
    training = data.training.filter(inPeriod);
  const completed = hw.filter(submitted);
  const missed = hw.filter((w) => workState(w, now) === "Просрочено");
  const timed = completed.filter((w) => w.submittedAt && w.dueAt);
  const timely = timed.filter((w) => w.submittedAt! <= w.dueAt!);
  const lessons = data.lessons.filter((l) => Date.parse(l.startAt) >= since && Date.parse(l.startAt) <= now);
  const held = lessons.filter((l) => l.status === "COMPLETED");
  const minutes = Math.round(
    held.reduce((n, l) => n + Date.parse(l.endAt) - Date.parse(l.startAt), 0) / 60000,
  );
  const next = data.lessons.find((l) => l.status === "SCHEDULED" && Date.parse(l.endAt) > now);
  const topics = topicResults([...hw, ...works]);
  const balance = data.totals.balance;
  const pendingClose = data.lessons.filter(
    (l) => l.status === "SCHEDULED" && Date.parse(l.endAt) <= now,
  ).length;
  const exams = works
    .filter((w) => w.type === "MOCK_EXAM" && w.percent != null)
    .sort((a, b) => (b.checkedAt ?? b.createdAt).localeCompare(a.checkedAt ?? a.createdAt));
  const latest = exams[0],
    previous =
      latest &&
      exams.slice(1).find((w) => w.subject === latest.subject && w.teacher.id === latest.teacher.id);
  const delta = previous ? latest.percent! - previous.percent! : null;
  return (
    <>
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div role="group" aria-label="Раздел отчёта" className="inline-flex p-1 rounded-2xl bg-surface-muted">
          {tabs.map((name, i) => (
            <button
              key={name}
              onClick={() => {
                setLateOnly(false);
                setTab(i);
              }}
              aria-pressed={i === tab}
              className={`rounded-xl font-semibold py-2.5 px-3 sm:px-5 ${tab === i ? "bg-surface text-primary shadow-sm" : "text-text-muted"}`}
            >
              {name}
            </button>
          ))}
        </div>
        {tab !== 2 && (
          <select
            className={select}
            aria-label="Период учёбы"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={0}>Всё время</option>
            <option value={30}>За 30 дней</option>
            <option value={90}>За 90 дней</option>
          </select>
        )}
      </div>
      {pendingClose > 0 && (
        <p className="text-sm text-text-muted" role="status">
          Ожидают закрытия или сверки · {pendingClose}. До закрытия эти уроки не включены в расчёты.
        </p>
      )}
      {tab === 0 && (
        <>
          <Sheet className="flex gap-4 items-center" accent="var(--marker-yellow)">
            <div className="flex-1 min-w-0">
              <h2 className="font-display text-xl font-bold">
                {!hw.length
                  ? "Домашних заданий пока нет"
                  : `Сдано ${completed.length} из ${hw.length} домашних заданий`}
              </h2>
              {!!hw.length && (
                <>
                  <Bar value={(100 * completed.length) / hw.length} />
                  <p className="mt-2">
                    {missed.length ? (
                      <button
                        className="font-semibold text-danger underline"
                        onClick={() => {
                          setLateOnly(true);
                          setTab(1);
                        }}
                      >
                        Просрочено · {missed.length}
                      </button>
                    ) : (
                      "Нет просроченных домашних заданий"
                    )}
                  </p>
                </>
              )}
              <p className="mt-2 text-text-muted">
                {next
                  ? `${Date.parse(next.startAt) < now ? "Сейчас" : "Ближайшее занятие"} · ${time(next.startAt)} · ${next.subject ?? next.teacher}`
                  : "Новых занятий в расписании пока нет"}
              </p>
            </div>
            <Turtle
              pose={missed.length ? "read" : hw.length ? "love" : "wave"}
              size={94}
              className="max-w-[22%] h-auto"
            />
          </Sheet>
          <div className="grid sm:grid-cols-2 gap-4">
            <Sheet>
              <SheetTitle>Занятия</SheetTitle>
              <Line name="Проведено" value={held.length} />
              <Line name="Время занятий" value={`${Math.floor(minutes / 60)} ч ${minutes % 60} мин`} />
              <Line name="Отменено" value={lessons.filter((l) => l.status === "CANCELLED").length} />
              <Line
                name="Перенесено"
                value={lessons.filter((l) => l.movedFrom && l.movedFrom !== l.startAt).length}
              />
              <Link className="inline-block text-primary font-semibold mt-3" href="/student/schedule">
                Расписание →
              </Link>
            </Sheet>
            <Sheet>
              <SheetTitle>Домашние задания</SheetTitle>
              <Line name="Проверено" value={hw.filter((w) => w.status === "CHECKED").length} />
              <Line name="На проверке" value={hw.filter((w) => w.status === "SUBMITTED").length} />
              <Line name="Ещё есть время" value={hw.length - completed.length - missed.length} />
              <Line name="Сдано в срок" value={timely.length} />
              <Line name="Сдано с опозданием" value={timed.length - timely.length} />
              <p className={muted + " mt-2"}>
                Задания учитываются по дате выдачи. Сданные с опозданием входят в число выполненных.
              </p>
            </Sheet>
            <Sheet>
              <SheetTitle>Пробники и практика</SheetTitle>
              {latest ? (
                <>
                  <p className="mt-3 font-semibold">
                    {latest.title} · {latest.score}/{latest.maxScore}
                  </p>
                  <Bar value={latest.percent!} />
                  <p className="mt-2">
                    {latest.percent}%{" "}
                    {delta !== null && ` · ${delta > 0 ? "+" : ""}${delta} п. п. к предыдущему пробнику`}
                  </p>
                </>
              ) : (
                <p className="my-3 text-text-muted">
                  Здесь появится результат первого проверенного пробника.
                </p>
              )}
              <Line
                name="Сдано пробников и других работ"
                value={`${works.filter(submitted).length} из ${works.length}`}
              />
              <Line
                name="Самостоятельные тренировки"
                value={`${training.filter(submitted).length} из ${training.length}`}
              />
              <button
                className="font-semibold mt-2 text-primary"
                onClick={() => {
                  setLateOnly(false);
                  setTab(1);
                }}
              >
                Все работы →
              </button>
            </Sheet>
            <Sheet>
              <SheetTitle>Расчёты за всё время</SheetTitle>
              <Line name="Начислено" value={money(data.totals.charged)} />
              <Line name="Внесено" value={money(data.totals.received)} />
              <Line name={balance > 0 ? "Аванс" : "К оплате"} value={money(Math.abs(balance))} />
              <button className="font-semibold mt-2 text-primary" onClick={() => setTab(2)}>
                Оплаты по занятиям →
              </button>
            </Sheet>
          </div>
          {!!topics.length && (
            <Sheet>
              <SheetTitle>Результаты по темам</SheetTitle>
              <p className="text-text-muted mt-1">
                Сначала темы, которые стоит повторить. Для школьной оценки 5 соответствует 100%.
              </p>
              <div className="grid sm:grid-cols-2 gap-x-8 gap-y-4 mt-4">
                {topics.slice(0, 6).map((t) => (
                  <div key={t.name}>
                    <div className="flex gap-2 justify-between">
                      <span>
                        {t.name} · работ {t.count}
                      </span>
                      <b>{t.percent}%</b>
                    </div>
                    <Bar value={t.percent} />
                  </div>
                ))}
              </div>
            </Sheet>
          )}
        </>
      )}
      {tab === 1 && (
        <Works key={days} lateOnly={lateOnly} now={now} hw={hw} works={works} training={training} />
      )}
      {tab === 2 && <Finance data={data} />}
      <p className={muted}>Обновлено {time(data.asOf)} · Данные доступны в кабинете ученика.</p>
    </>
  );
}

function Line({ name, value }: { name: string; value: string | number }) {
  return (
    <div className={row}>
      <span>{name}</span>
      <b className="tabular-nums">{value}</b>
    </div>
  );
}

function Works({
  hw,
  works,
  training,
  now,
  lateOnly,
}: {
  lateOnly: boolean;
  hw: Work[];
  works: Work[];
  training: Work[];
  now: number;
}) {
  const [kind, setKind] = useState(lateOnly ? "lateHw" : "all"),
    [limit, setLimit] = useState(12);
  const all = [
    ...hw.map((w) => ({ ...w, category: "ДЗ", href: "/student/homework?focus=" + w.id })),
    ...works.map((w) => ({
      ...w,
      category: w.type === "MOCK_EXAM" ? "Пробник" : w.type === "TEST" ? "Контрольная" : "Проверочная",
      href: "/student/special-work?focus=" + w.id,
    })),
    ...training.map((w) => ({ ...w, category: "Тренировка", href: "/student/trainings/" + w.id })),
  ];
  const overdue = (w: Work) => workState(w, now) === "Просрочено";
  const list = all
    .filter(
      (w) =>
        kind === "all" ||
        (kind === "lateHw"
          ? w.category === "ДЗ" && overdue(w)
          : kind === "late"
            ? overdue(w)
            : kind === w.category),
    )
    .sort((a, b) => Number(overdue(b)) - Number(overdue(a)) || b.createdAt.localeCompare(a.createdAt));
  return (
    <Sheet>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <SheetTitle>Выданные работы · {list.length}</SheetTitle>
        <select
          aria-label="Вид работы"
          className={select}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setLimit(12);
          }}
        >
          <option value="all">Все работы</option>
          <option value="lateHw">Просроченные ДЗ</option>
          <option value="late">Все просроченные</option>
          {[...new Set(all.map((w) => w.category))].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {!list.length && <p className="mt-4 text-text-muted">За этот период таких работ нет.</p>}
      {list.slice(0, limit).map((w) => (
        <div className={row} key={w.id}>
          <div>
            <p className={muted}>
              {w.category} · {w.teacher.fullName} · {date(w.createdAt)}
            </p>
            <Link className="font-bold text-primary hover:underline" href={w.href}>
              {w.title} ↗
            </Link>
            <p className={muted}>
              {w.dueAt && `Срок до ${time(w.dueAt)} `}
              {w.submittedAt && ` · Сдано ${time(w.submittedAt)}`}
            </p>
          </div>
          <div className={overdue(w) ? "text-danger" : "text-foreground"}>
            {workState(w, now)}{" "}
            {w.score !== null ? (
              <b>
                {" "}
                · {w.score}/{w.maxScore} ({workRatio(w)}%)
              </b>
            ) : w.grade ? (
              <b> · {w.grade}</b>
            ) : null}
          </div>
        </div>
      ))}
      <More shown={limit} total={list.length} more={() => setLimit(limit + 12)} />
    </Sheet>
  );
}

function Finance({ data }: { data: Report }) {
  const [debts, setDebts] = useState(false),
    [limit, setLimit] = useState(12),
    [payLimit, setPayLimit] = useState(8);
  const { charged, balance, received } = data.totals;
  const rows = data.lessons.filter((l) => (debts ? outstanding(l) : l.status !== "SCHEDULED")).reverse();
  const unknown = data.lessons.filter((l) => l.status === "COMPLETED" && l.cost === null).length;
  return (
    <>
      <Sheet accent="var(--marker-yellow)">
        <h2 className="text-xl font-display font-bold">
          {balance > 0 ? "Аванс" : balance < 0 ? "К оплате" : "Баланс"} · {money(Math.abs(balance))}
        </h2>
        <p className="mt-2">
          За всё время начислено {money(charged)} · Внесено {money(received)}
        </p>
        <p className="mt-2 text-text-muted">
          Платежи засчитываются по порядку, начиная с самого раннего проведённого урока. При отмене или
          переносе сумма распределяется заново.
        </p>
        {!!unknown && (
          <p className="mt-2 text-warning">Занятий без цены · {unknown}. Они пока не входят в расчёт.</p>
        )}
      </Sheet>
      <Sheet>
        <div className="flex flex-wrap justify-between items-center gap-2">
          <SheetTitle>Оплата занятий</SheetTitle>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={debts}
              onChange={(e) => {
                setDebts(e.target.checked);
                setLimit(12);
              }}
            />
            Только с долгом
          </label>
        </div>
        {!rows.length && (
          <Empty>{debts ? "Неоплаченных занятий нет." : "Проведённых и отменённых уроков пока нет."}</Empty>
        )}
        {rows.slice(0, limit).map((l) => (
          <div className={row} key={l.id}>
            <div>
              <p className={muted}>
                {time(l.startAt)} · {l.teacher}
              </p>
              <b>{l.subject ?? "Занятие"}</b>
              {l.movedFrom && l.movedFrom !== l.startAt && (
                <p className={muted}>Перенос с {time(l.movedFrom)}</p>
              )}
            </div>
            <div>
              <p className={outstanding(l) ? "font-bold text-danger" : "font-semibold"}>
                {coverage(l)}
                {l.cost !== null && l.cost > 0 && ` · ${money(l.cost)}`}
              </p>
              {outstanding(l) && (
                <p className={muted}>
                  Зачтено {money(l.covered ?? 0)} · Осталось {money(l.cost! - (l.covered ?? 0))}
                </p>
              )}
            </div>
          </div>
        ))}
        <More shown={limit} total={rows.length} more={() => setLimit(limit + 12)} />
      </Sheet>
      <Sheet>
        <SheetTitle>История платежей</SheetTitle>
        {data.payments.slice(0, payLimit).map((p) => (
          <Line key={p.id} name={date(p.paidAt)} value={money(p.amount)} />
        ))}
        {!data.payments.length && <Empty>Платежи ещё не внесены.</Empty>}
        <More shown={payLimit} total={data.payments.length} more={() => setPayLimit(payLimit + 8)} />
      </Sheet>
    </>
  );
}
