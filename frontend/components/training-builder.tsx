"use client";
import { VariantShortage, useVariants, PlanTemplates } from "./variants";
import { useSearchParams } from "next/navigation";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Minus, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { MathText } from "@/components/math-text";
import { DUE_PRESETS, toDateTimeInput } from "@/lib/dates";
import { ExamSelect, useExams } from "@/components/exam-select";
import { TaskBody } from "@/components/task-body";
import { NumberAccuracy } from "@/components/number-accuracy";
import { linksApi } from "@/lib/endpoints";
import {
  apiError,
  taskCount,
  replacementPlan,
  swapTasks,
  bankApi,
  trainingsApi,
  type BankScope,
  type BankTask,
  type Training,
} from "@/lib/bank";

const plural = new Intl.PluralRules("ru");
function taskWord(count: number) {
  const form = plural.select(count);
  return form === "one" ? "задание" : form === "few" ? "задания" : "заданий";
}

const inputClass =
  "w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40";

export function TrainingBuilder({ homework = false }: { homework?: boolean }) {
  const queryClient = useQueryClient();
  const { data: exams } = useExams();
  const { data: students } = useQuery({ queryKey: ["teacher-students"], queryFn: linksApi.myStudents });

  const [linkId, setLinkId] = useState(useSearchParams().get("link") ?? "");
  const [examCode, setExamCode] = useState("EGE_MATH_PROFILE");
  const [plan, setPlan] = useState<Record<number, number>>({});
  const [scope, setScope] = useState<BankScope>("builtin");
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const variants = useVariants(scope);
  const { items: picked, setItems: setPicked, shortage } = variants;

  const exam = exams?.find((e) => e.code === examCode);
  const { data: counts, isError: countError } = useQuery({
    queryKey: ["bank-counts", examCode],
    queryFn: () => bankApi.counts(examCode),
  });
  const { data: stats } = useQuery({
    queryKey: ["training-stats", linkId],
    queryFn: () => trainingsApi.teacherStats(linkId),
    enabled: !!linkId,
  });
  const { data: trainings } = useQuery({
    queryKey: ["teacher-trainings", linkId],
    queryFn: () => trainingsApi.teacherList(linkId || undefined),
    enabled: !homework,
  });

  const planEntries = Object.entries(plan)
    .map(([number, count]) => ({ number: Number(number), count }))
    .filter((p) => p.count > 0)
    .sort((a, b) => a.number - b.number);
  const planTotal = planEntries.reduce((s, p) => s + p.count, 0);
  const available = (n: number) =>
    taskCount(
      counts?.find((c) => c.number === n),
      scope,
    );
  const titlePlan = picked?.length
    ? [...new Set(picked.map((t) => t.number))].map((number) => ({
        number,
        count: picked.filter((t) => t.number === number).length,
      }))
    : planEntries;
  const autoTitle = titlePlan.length
    ? `${homework ? "ДЗ" : "Тренировка"} · ${exam?.title ?? ""} · ${titlePlan.length === exam?.numbers.length && titlePlan.every((p) => p.count === 1) ? "Весь вариант" : titlePlan.map((p) => "№" + p.number + (p.count > 1 ? " × " + p.count : "")).join(", ")}`.slice(
        0,
        200,
      )
    : "";
  const applyPlan = (entries: [number, number][]) => {
    setPicked(null);
    setPlan(Object.fromEntries(entries));
  };

  const setCount = (n: number, value: number) => {
    setPicked(null);
    setPlan((prev) => ({ ...prev, [n]: Math.max(0, Math.min(20, available(n), value)) }));
  };

  const pick = useMutation({
    mutationFn: () =>
      variants.generate({
        linkId,
        examCode,
        plan: planEntries,
        scope,
        exclude:
          picked && planEntries.every((p) => available(p.number) >= 2 * p.count)
            ? picked.map((t) => t.id)
            : undefined,
      }),
  });

  const replace = useMutation({
    mutationFn: (task: BankTask) =>
      trainingsApi.pick({
        linkId,
        examCode,
        plan: replacementPlan(picked ?? [], task),
        scope,
        exclude: variants.exclude,
        level: variants.level,
      }),
    onSuccess: (res, task) => {
      if (!res.shortage.length && res.tasks.length) {
        setPicked((prev) => prev && swapTasks(prev, task, res.tasks));
      }
    },
  });

  const create = useMutation({
    mutationFn: () =>
      trainingsApi.create({
        asHomework: homework,
        linkId,
        examCode,
        title: variants.name(title.trim() || autoTitle),
        taskIds: picked!.map((t) => t.id),
        dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
      }),
    onSuccess: () => {
      if (!variants.finish()) {
        setPlan({});
        setTitle("");
        setDueAt("");
      }
      void queryClient.invalidateQueries({ queryKey: ["teacher-homework"] });
      void queryClient.invalidateQueries({ queryKey: ["teacher-trainings"] });
    },
  });

  const examStats = useMemo(() => (stats ?? []).filter((s) => s.examCode === examCode), [stats, examCode]);
  const totalInBank = counts?.reduce((s, c) => s + taskCount(c, scope), 0) ?? 0;
  const visibleTrainings = (trainings ?? []).filter((t) => !linkId || t.linkId === linkId);

  const busy = pick.isPending || replace.isPending || create.isPending;
  const weakest = [...examStats]
    .filter((s) => s.correct < s.total && available(s.number))
    .sort((a, b) => a.correct / a.total - b.correct / b.total)
    .slice(0, 3);
  const byTopic = [...(exam?.numbers ?? [])].filter((n) => available(n.number));
  const short = byTopic.length
    ? Array.from(
        { length: Math.min(5, byTopic.length) },
        (_, i) => byTopic[Math.floor((i * byTopic.length) / Math.min(5, byTopic.length))],
      )
    : [];
  const preset =
    "rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm font-semibold transition-colors hover:border-primary hover:text-primary disabled:opacity-50";
  return (
    <div className="min-w-0 space-y-6">
      <fieldset disabled={busy} className="sheet min-w-0 space-y-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">
            {homework ? "Домашняя работа из банка" : "Новая тренировка"}
          </h2>
          <Link href="/teacher/bank" className="text-sm font-semibold text-primary hover:underline">
            Открыть банк ↗
          </Link>
        </div>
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
            {students
              ?.filter((s) => s.status === "ACTIVE")
              .map((s) => (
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
                setScope(code.endsWith("_INF") ? "all" : "builtin");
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
            <div className="space-y-3 rounded-2xl bg-surface-muted p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">Быстрый выбор</p>
                <span className="text-xs text-text-muted" aria-live="polite">
                  {counts
                    ? `Доступно заданий · ${totalInBank}`
                    : countError
                      ? "Ошибка загрузки банка"
                      : "Загружаем банк…"}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={preset}
                  disabled={!short.length}
                  onClick={() => applyPlan(short.map((t) => [t.number, 1]))}
                >
                  Разминка · {short.length}
                </button>
                <button
                  type="button"
                  className={preset}
                  disabled={!totalInBank}
                  onClick={() => applyPlan(exam.numbers.map((n) => [n.number, 1]))}
                >
                  Вариант целиком · {exam.numbers.length}
                </button>
                {weakest.length > 0 && (
                  <button
                    type="button"
                    className={preset}
                    onClick={() =>
                      applyPlan(weakest.map((t) => [t.number, Math.min(2, available(t.number))]))
                    }
                  >
                    Повторить ошибки
                  </button>
                )}
                {planTotal > 0 && (
                  <button
                    type="button"
                    className="px-2 text-xs font-semibold text-text-muted hover:text-danger"
                    onClick={() => applyPlan([])}
                  >
                    Очистить
                  </button>
                )}
              </div>
              {counts && !totalInBank && (
                <p className="text-sm">
                  В выбранном источнике нет заданий. Выберите другой или{" "}
                  <Link className="text-primary underline" href="/teacher/bank">
                    добавьте свои
                  </Link>
                  .
                </p>
              )}
              {examCode === "OGE_MATH" && scope === "builtin" && (
                <p className="text-xs text-text-muted">
                  В полном варианте у №1–5 общее условие. При замене обновляются сразу пять заданий.
                </p>
              )}
            </div>
            <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))] gap-2">
              {exam.numbers.map((n) => {
                const count = plan[n.number] ?? 0;
                const avail = available(n.number);
                return (
                  <div
                    key={n.number}
                    title={n.topic}
                    className={`flex flex-col rounded-xl border-2 p-2.5 transition-colors ${
                      count ? "border-primary bg-primary/5" : "border-border-subtle"
                    } ${avail === 0 ? "opacity-45" : ""}`}
                  >
                    <div className="flex items-baseline justify-between">
                      <span className="font-display font-extrabold">№{n.number}</span>
                      <span className="text-[10px] tabular-nums text-text-muted">в банке {avail}</span>
                    </div>
                    <p className="mt-1 flex-1 text-xs leading-snug text-text-muted">
                      {n.topic ?? "Задание " + n.number}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <button
                        type="button"
                        disabled={!count}
                        onClick={() => setCount(n.number, count - 1)}
                        aria-label={`Меньше заданий №${n.number}`}
                        className="grid h-9 w-9 place-items-center rounded-lg bg-surface-muted disabled:opacity-40"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="font-display text-lg font-bold tabular-nums">{count}</span>
                      <button
                        type="button"
                        disabled={count >= avail || count >= 20 || planTotal >= 60}
                        onClick={() => setCount(n.number, count + 1)}
                        aria-label={`Больше заданий №${n.number}`}
                        className="grid h-9 w-9 place-items-center rounded-lg bg-surface-muted disabled:opacity-40"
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

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_14rem_13rem]">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Название работы"
            placeholder={autoTitle || "Название работы"}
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
              setPlan({});
              setPicked(null);
            }}
            className={inputClass}
            aria-label="Из какого банка"
          >
            {exam?.subject === "Математика" && <option value="builtin">Встроенные · 2027</option>}
            <option value="all">Весь банк</option>
            <option value="base">Только базовый</option>
            <option value="own">Только мои</option>
          </select>
        </div>

        {variants.controls}
        <PlanTemplates key={examCode + scope} exam={examCode} scope={scope} plan={plan} apply={applyPlan} />
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
          <span>Срок сдачи</span>
          {DUE_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setDueAt(toDateTimeInput(p.get()))}
              className="rounded-lg bg-surface-muted px-3 py-2 hover:text-primary"
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!linkId || !planTotal || !totalInBank || planTotal > 60 || busy}
            onClick={() => pick.mutate()}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
          >
            {pick.isPending
              ? "Подбираем…"
              : picked
                ? "Подобрать заново"
                : `Подобрать задания${planTotal ? ` (${planTotal})` : ""}`}
          </button>
          {!linkId && <span className="text-sm text-text-muted">Сначала выберите ученика</span>}
          {pick.isError && (
            <span className="text-sm text-danger">
              {apiError(
                pick.error,
                pick.error instanceof VariantShortage ? pick.error.message : "Не удалось подобрать",
              )}
            </span>
          )}
          {create.isSuccess && !pick.isPending && (
            <span role="status" className="text-sm font-semibold text-mint">
              Работа выдана{picked ? " · открыт следующий вариант" : ""}
            </span>
          )}
        </div>
      </fieldset>

      {picked && (
        <section className="space-y-4">
          {variants.toolbar(title.trim() || autoTitle, busy)}
          <h2 className="font-display text-lg font-bold">Предпросмотр · {picked.length}</h2>
          {replace.isError && (
            <p role="alert" className="text-sm text-danger">
              {apiError(replace.error, "Не удалось заменить")}
            </p>
          )}
          {replace.data?.shortage.length ? <p role="status">Других заданий этого номера нет.</p> : null}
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
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10"
                  >
                    <RefreshCw size={13} />{" "}
                    {replacementPlan(picked, task).length > 1 ? "Заменить №1–5" : "Заменить"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPicked(picked.filter((t) => t.id !== task.id))}
                    aria-label="Убрать из работы"
                    className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
                  >
                    <X size={15} />
                  </button>
                </span>
              </header>
              <div className="mt-3">
                <TaskBody
                  diagram={task.diagram}
                  condition={task.condition}
                  images={task.images}
                  attachments={task.attachments}
                />
              </div>
              <p className="mt-3 border-t border-border-subtle pt-2 text-sm">
                <span className="text-text-muted">Ответ: </span>
                <b className="font-display">{task.answer.split("|").join(" или ")}</b>
              </p>
              {task.solution && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-primary">Показать решение</summary>
                  <MathText text={task.solution} className="mt-2" />
                </details>
              )}
            </article>
          ))}
          {picked.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => create.mutate()}
                className="rounded-xl bg-[var(--pen-green)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {create.isPending ? "Выдаём…" : `Выдать ученику: ${picked.length} ${taskWord(picked.length)}`}
              </button>
              {create.isError && (
                <span className="text-sm text-danger">{apiError(create.error, "Не удалось выдать")}</span>
              )}
            </div>
          )}
        </section>
      )}

      {!homework && (
        <section>
          <h2 className="font-display text-lg font-bold">Выданные тренировки</h2>
          <div className="mt-3 space-y-3">
            {visibleTrainings.map((t) => (
              <div key={t.id} id={"work-" + t.id}>
                <TrainingRow training={t} />
              </div>
            ))}
            {visibleTrainings.length === 0 && trainings && (
              <p className="text-sm text-text-muted">
                {linkId ? "Этому ученику тренировок ещё не выдавали." : "Пока ни одной."}
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function TrainingRow({ training }: { training: Training }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(useSearchParams().get("focus") === training.id);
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
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <ChevronDown
            size={16}
            className={`shrink-0 text-text-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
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
          <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-text-muted">
            решает
          </span>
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
                    <td className="py-1.5 pr-3">
                      {item.answer ?? <span className="text-text-muted">—</span>}
                    </td>
                    <td className="py-1.5 pr-3 text-text-muted">
                      {item.task.answer.split("|").join(" или ")}
                    </td>
                    <td className="py-1.5">
                      {item.isCorrect === true && (
                        <Check size={16} className="text-mint" aria-label="верно" />
                      )}
                      {item.isCorrect === false && (
                        <X size={16} className="text-danger" aria-label="неверно" />
                      )}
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
