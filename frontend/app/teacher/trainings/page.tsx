"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Minus, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ExamSelect, useExams } from "@/components/exam-select";
import { TaskBody } from "@/components/task-body";
import { NumberAccuracy } from "@/components/number-accuracy";
import { linksApi } from "@/lib/endpoints";
import {
  apiError,
  bankApi,
  trainingsApi,
  type BankScope,
  type BankTask,
  type Training,
} from "@/lib/bank";

const inputClass =
  "w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40";

export default function TeacherTrainingsPage() {
  const queryClient = useQueryClient();
  const { data: exams } = useExams();
  const { data: students } = useQuery({ queryKey: ["teacher-students"], queryFn: linksApi.myStudents });

  const [linkId, setLinkId] = useState("");
  const [examCode, setExamCode] = useState("EGE_MATH_PROFILE");
  const [plan, setPlan] = useState<Record<number, number>>({});
  const [scope, setScope] = useState<BankScope>("all");
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [picked, setPicked] = useState<BankTask[] | null>(null);
  const [shortage, setShortage] = useState<{ number: number; requested: number; found: number }[]>([]);

  const exam = exams?.find((e) => e.code === examCode);
  const { data: counts } = useQuery({
    queryKey: ["bank-counts", examCode],
    queryFn: () => bankApi.counts(examCode),
  });
  const { data: stats } = useQuery({
    queryKey: ["training-stats", linkId],
    queryFn: () => trainingsApi.teacherStats(linkId),
    enabled: !!linkId,
  });
  const { data: trainings } = useQuery({
    queryKey: ["teacher-trainings"],
    queryFn: () => trainingsApi.teacherList(),
  });

  const planEntries = Object.entries(plan)
    .map(([number, count]) => ({ number: Number(number), count }))
    .filter((p) => p.count > 0)
    .sort((a, b) => a.number - b.number);
  const planTotal = planEntries.reduce((s, p) => s + p.count, 0);
  const autoTitle = planEntries.length
    ? `Тренировка: ${planEntries.map((p) => (p.count > 1 ? `№${p.number}×${p.count}` : `№${p.number}`)).join(", ")}`
    : "";

  const available = (n: number) => {
    const c = counts?.find((x) => x.number === n);
    if (!c) return 0;
    return scope === "base" ? c.base : scope === "own" ? c.own : c.base + c.own;
  };

  const setCount = (n: number, value: number) => {
    setPicked(null);
    setPlan((prev) => ({ ...prev, [n]: Math.max(0, Math.min(20, value)) }));
  };

  const pick = useMutation({
    mutationFn: () => trainingsApi.pick({ linkId, examCode, plan: planEntries, scope }),
    onSuccess: (res) => {
      setPicked(res.tasks);
      setShortage(res.shortage);
    },
  });

  const replace = useMutation({
    mutationFn: (task: BankTask) =>
      trainingsApi.pick({
        linkId,
        examCode,
        plan: [{ number: task.number, count: 1 }],
        scope,
        exclude: picked?.map((t) => t.id),
      }),
    onSuccess: (res, task) => {
      const next = res.tasks[0];
      if (!next) {
        window.alert(`Других заданий №${task.number} в банке нет`);
        return;
      }
      setPicked((prev) => prev?.map((t) => (t.id === task.id ? next : t)) ?? null);
    },
  });

  const create = useMutation({
    mutationFn: () =>
      trainingsApi.create({
        linkId,
        examCode,
        title: title.trim() || autoTitle,
        taskIds: picked!.map((t) => t.id),
        dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
      }),
    onSuccess: () => {
      setPicked(null);
      setPlan({});
      setTitle("");
      setDueAt("");
      void queryClient.invalidateQueries({ queryKey: ["teacher-trainings"] });
    },
  });

  const examStats = useMemo(() => (stats ?? []).filter((s) => s.examCode === examCode), [stats, examCode]);
  const totalInBank = counts?.reduce((s, c) => s + c.base + c.own, 0) ?? 0;
  const visibleTrainings = (trainings ?? []).filter((t) => !linkId || t.linkId === linkId);

  return (
    <div>
      <PageHeader
        title="Тренировки"
        subtitle="Выберите номера — задания подберутся из банка сами, без повторов для ученика. Тестовая часть проверяется автоматически."
      />

      <div className="space-y-6 px-6 pb-10 md:px-10">
        <section className="sheet space-y-5 p-5">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,16rem)_1fr] sm:items-center">
            <select
              value={linkId}
              onChange={(e) => {
                setLinkId(e.target.value);
                setPicked(null);
              }}
              className={inputClass}
              aria-label="Ученик"
            >
              <option value="">Выберите ученика</option>
              {students?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.student?.fullName}
                </option>
              ))}
            </select>
            {exams && (
              <ExamSelect
                exams={exams}
                value={examCode}
                onChange={(code) => {
                  setExamCode(code);
                  setPlan({});
                  setPicked(null);
                }}
              />
            )}
          </div>

          {linkId && examStats.length > 0 && exam && (
            <div>
              <p className="text-xs font-semibold text-text-muted">
                Как ученик решал раньше — подсказка, что дать
              </p>
              <NumberAccuracy exam={exam} stats={examStats} className="mt-2" />
            </div>
          )}

          {exam && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-text-muted">Сколько заданий каждого номера</p>
                <div className="flex gap-3 text-xs font-semibold">
                  <button
                    type="button"
                    className="text-primary hover:underline"
                    onClick={() => {
                      setPicked(null);
                      setPlan(Object.fromEntries(exam.numbers.map((n) => [n.number, 1])));
                    }}
                  >
                    Вариант целиком
                  </button>
                  {planTotal > 0 && (
                    <button
                      type="button"
                      className="text-text-muted hover:text-danger"
                      onClick={() => {
                        setPlan({});
                        setPicked(null);
                      }}
                    >
                      Очистить
                    </button>
                  )}
                </div>
              </div>
              {totalInBank === 0 && (
                <p className="mt-2 text-sm text-text-muted">
                  В банке по этому экзамену пока нет заданий.{" "}
                  <Link href="/teacher/bank" className="font-semibold text-primary hover:underline">
                    Добавить в банк
                  </Link>
                </p>
              )}
              <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
                {exam.numbers.map((n) => {
                  const count = plan[n.number] ?? 0;
                  const avail = available(n.number);
                  return (
                    <div
                      key={n.number}
                      title={n.topic}
                      className={`rounded-xl border-2 p-2 transition-colors ${
                        count ? "border-primary bg-primary/5" : "border-border-subtle"
                      } ${avail === 0 ? "opacity-45" : ""}`}
                    >
                      <div className="flex items-baseline justify-between">
                        <span className="font-display font-extrabold">№{n.number}</span>
                        <span className="text-[10px] tabular-nums text-text-muted">в банке {avail}</span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between">
                        <button
                          type="button"
                          disabled={!count}
                          onClick={() => setCount(n.number, count - 1)}
                          aria-label={`Меньше заданий №${n.number}`}
                          className="grid h-7 w-7 place-items-center rounded-lg bg-surface-muted disabled:opacity-40"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="font-display text-lg font-bold tabular-nums">{count}</span>
                        <button
                          type="button"
                          disabled={avail === 0}
                          onClick={() => setCount(n.number, count + 1)}
                          aria-label={`Больше заданий №${n.number}`}
                          className="grid h-7 w-7 place-items-center rounded-lg bg-surface-muted disabled:opacity-40"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-[1fr_12rem_10rem]">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={autoTitle || "Название тренировки"}
              maxLength={200}
              className={inputClass}
            />
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className={inputClass}
              aria-label="Срок (необязательно)"
            />
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as BankScope);
                setPicked(null);
              }}
              className={inputClass}
              aria-label="Из какого банка"
            >
              <option value="all">Весь банк</option>
              <option value="base">Только базовый</option>
              <option value="own">Только мои</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!linkId || !planTotal || pick.isPending}
              onClick={() => pick.mutate()}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
            >
              {pick.isPending ? "Подбираем…" : picked ? "Подобрать заново" : `Подобрать задания${planTotal ? ` (${planTotal})` : ""}`}
            </button>
            {!linkId && <span className="text-sm text-text-muted">Сначала выберите ученика</span>}
            {pick.isError && <span className="text-sm text-danger">{apiError(pick.error, "Не удалось подобрать")}</span>}
          </div>
        </section>

        {picked && (
          <section className="space-y-4">
            {shortage.length > 0 && (
              <p className="rounded-xl bg-[var(--marker-yellow)]/20 px-4 py-3 text-sm">
                Не хватило заданий:{" "}
                {shortage.map((s) => `№${s.number} — нашлось ${s.found} из ${s.requested}`).join("; ")}.
              </p>
            )}
            {picked.map((task, i) => (
              <article key={task.id} className="sheet p-5">
                <header className="flex flex-wrap items-center gap-3">
                  <span className="grid h-9 min-w-9 place-items-center rounded-full border-2 border-primary px-1 font-display text-sm font-extrabold text-primary">
                    {i + 1}
                  </span>
                  <span className="text-sm font-semibold">
                    №{task.number}
                    {task.topic ? `, ${task.topic}` : ""}
                  </span>
                  {task.seenBefore && (
                    <span className="rounded-full bg-[var(--marker-yellow)]/30 px-2 py-0.5 text-[11px] font-bold text-warning">
                      уже попадалось
                    </span>
                  )}
                  <span className="ml-auto flex gap-1">
                    <button
                      type="button"
                      onClick={() => replace.mutate(task)}
                      disabled={replace.isPending}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10"
                    >
                      <RefreshCw size={13} /> Заменить
                    </button>
                    <button
                      type="button"
                      onClick={() => setPicked(picked.filter((t) => t.id !== task.id))}
                      aria-label="Убрать из тренировки"
                      className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
                    >
                      <X size={15} />
                    </button>
                  </span>
                </header>
                <div className="mt-3">
                  <TaskBody condition={task.condition} images={task.images} attachments={task.attachments} />
                </div>
                <p className="mt-3 border-t border-border-subtle pt-2 text-sm">
                  <span className="text-text-muted">Ответ: </span>
                  <b className="font-display">{task.answer.split("|").join(" или ")}</b>
                </p>
              </article>
            ))}
            {picked.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={create.isPending}
                  onClick={() => create.mutate()}
                  className="rounded-xl bg-[var(--pen-green)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {create.isPending ? "Выдаём…" : `Выдать ученику: ${picked.length} ${picked.length === 1 ? "задание" : picked.length < 5 ? "задания" : "заданий"}`}
                </button>
                {create.isError && (
                  <span className="text-sm text-danger">{apiError(create.error, "Не удалось выдать")}</span>
                )}
              </div>
            )}
          </section>
        )}

        <section>
          <h2 className="font-display text-lg font-bold">Выданные тренировки</h2>
          <div className="mt-3 space-y-3">
            {visibleTrainings.map((t) => (
              <TrainingRow key={t.id} training={t} />
            ))}
            {visibleTrainings.length === 0 && trainings && (
              <p className="text-sm text-text-muted">
                {linkId ? "Этому ученику тренировок ещё не выдавали." : "Пока ни одной."}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function TrainingRow({ training }: { training: Training }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data: detail } = useQuery({
    queryKey: ["teacher-training", training.id],
    queryFn: () => trainingsApi.teacherGet(training.id),
    enabled: open,
  });
  const remove = useMutation({
    mutationFn: () => trainingsApi.remove(training.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["teacher-trainings"] }),
  });
  const submitted = training.status === "SUBMITTED";
  const percent = submitted ? Math.round(((training.score ?? 0) / (training.maxScore || 1)) * 100) : null;

  return (
    <div className="sheet">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <ChevronDown size={16} className={`shrink-0 text-text-muted transition-transform ${open ? "rotate-180" : ""}`} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{training.title}</span>
            <span className="block text-xs text-text-muted">
              {training.student?.fullName},{" "}
              {new Date(training.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })},{" "}
              {training._count?.items ?? 0} заданий
            </span>
          </span>
        </button>
        {submitted ? (
          <span className="font-display text-lg font-extrabold tabular-nums">
            {training.score}
            <span className="text-sm text-text-muted">/{training.maxScore}</span>
            <span className="ml-2 text-xs font-semibold text-text-muted">{percent}%</span>
          </span>
        ) : (
          <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-text-muted">решает</span>
        )}
        <button
          type="button"
          onClick={() => {
            if (window.confirm("Удалить тренировку вместе с ответами ученика?")) remove.mutate();
          }}
          aria-label="Удалить тренировку"
          className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {open && (
        <div className="border-t border-border-subtle px-4 py-3">
          {!detail ? (
            <p className="text-sm text-text-muted">Загружаем…</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-text-muted">
                <tr>
                  <th className="py-1 pr-3 font-semibold">№</th>
                  <th className="py-1 pr-3 font-semibold">Ответ ученика</th>
                  <th className="py-1 pr-3 font-semibold">Верный</th>
                  <th className="py-1 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {detail.items.map((item) => (
                  <tr key={item.id} className="border-t border-border-subtle">
                    <td className="py-1.5 pr-3 font-semibold tabular-nums">{item.number}</td>
                    <td className="py-1.5 pr-3">{item.answer ?? <span className="text-text-muted">—</span>}</td>
                    <td className="py-1.5 pr-3 text-text-muted">{item.task.answer.split("|").join(" или ")}</td>
                    <td className="py-1.5">
                      {item.isCorrect === true && <Check size={16} className="text-mint" aria-label="верно" />}
                      {item.isCorrect === false && <X size={16} className="text-danger" aria-label="неверно" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
