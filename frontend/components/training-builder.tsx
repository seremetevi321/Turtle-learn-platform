"use client";
import { BankSource } from "./bank-source";
import { VariantShortage, useVariants, PlanTemplates } from "./variants";
import { useSearchParams } from "next/navigation";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, RefreshCw, X } from "lucide-react";
import { MathText } from "@/components/math-text";
import { DUE_PRESETS, toDateTimeInput } from "@/lib/dates";
import { ExamChoice, useExams } from "@/components/exam-select";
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
  const params = useSearchParams();
  const [examCode, setExamCode] = useState(params.get("exam") || "EGE_MATH_PROFILE");
  const [plan, setPlan] = useState<Record<number, number>>({});
  const [collection, setCollection] = useState(params.get("collection") ?? "");
  const [repeatMistakes, setRepeat] = useState(true);
  const [scope, setScope] = useState<BankScope>("all");
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const variants = useVariants(scope);
  const { items: picked, setItems: setPicked, shortage } = variants;

  const exam = exams?.find((e) => e.code === examCode);
  const { data: counts, isError: countError } = useQuery({
    queryKey: ["bank-counts", examCode, collection],
    queryFn: () => bankApi.counts(examCode, collection || undefined),
  });
  const { data: stats } = useQuery({
    queryKey: ["training-stats", linkId],
    queryFn: () => trainingsApi.teacherStats(linkId),
    enabled: !!linkId,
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
    onMutate: () => create.reset(),
    mutationFn: () =>
      variants.generate({
        linkId,
        examCode,
        plan: planEntries,
        scope,
        collectionId: collection || undefined,
        repeatMistakes,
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
        collectionId: collection || undefined,
        repeatMistakes,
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
      void queryClient.invalidateQueries({ queryKey: ["repeat-plan", linkId] });
      void queryClient.invalidateQueries({ queryKey: ["teacher-homework"] });
      void queryClient.invalidateQueries({ queryKey: ["teacher-trainings"] });
    },
  });

  const examStats = useMemo(() => (stats ?? []).filter((s) => s.examCode === examCode), [stats, examCode]);
  const totalInBank = counts?.reduce((s, c) => s + taskCount(c, scope), 0) ?? 0;
  const busy = pick.isPending || replace.isPending || create.isPending;
  const { data: due = [] } = useQuery({
    queryKey: ["repeat-plan", linkId, examCode, scope, collection, variants.level],
    enabled: !!linkId,
    queryFn: () =>
      trainingsApi.repeatPlan({
        linkId,
        examCode,
        scope,
        collectionId: collection || undefined,
        level: variants.level,
      }),
  });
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
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-2 text-sm font-semibold">
            Ученик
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
          </label>
          {exams && (
            <ExamChoice
              exams={exams}
              value={examCode}
              onChange={(code) => {
                setExamCode(code);
                setCollection("");
                setScope("all");
                setPlan({});
                setPicked(null);
              }}
            />
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
          <BankSource
            exam={examCode}
            scope={scope}
            collection={collection}
            onChange={(v, id) => {
              setScope(v);
              setCollection(id);
              setPlan({});
              setPicked(null);
            }}
          />
          <label className="flex items-start gap-2 rounded-xl bg-surface-muted p-3 text-sm">
            <input
              type="checkbox"
              className="mt-1 accent-primary"
              checked={repeatMistakes}
              onChange={(e) => {
                setRepeat(e.target.checked);
                setPicked(null);
              }}
            />
            <span>
              <strong>Сначала ошибки</strong>
              <span className="block text-xs text-text-muted">
                По выбранным номерам. Верные решения повторятся после новых задач.
              </span>
            </span>
          </label>
        </div>
        {students && !students.some((s) => s.status === "ACTIVE") && (
          <Link className="text-sm text-primary font-semibold" href="/teacher/students/invite">
            Пригласить первого ученика →
          </Link>
        )}
        {linkId && examStats.length > 0 && exam && (
          <details className="disclosure">
            <summary>Результаты ученика по темам</summary>
            <NumberAccuracy exam={exam} stats={examStats} className="mt-2" />
          </details>
        )}
        {exam && (
          <div>
            <div className="space-y-3 rounded-2xl bg-surface-muted p-3 sm:p-4">
              <p className="text-sm font-bold" aria-live="polite">
                {countError
                  ? "Не удалось загрузить банк"
                  : !counts
                    ? "Загружаем задания…"
                    : planTotal
                      ? "Выбрано заданий · " + planTotal
                      : "Какие задания дать?"}
              </p>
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
                {due.length > 0 && (
                  <button
                    type="button"
                    className={preset}
                    onClick={() => {
                      setRepeat(true);
                      applyPlan(due.map((t) => [t.number, t.count]));
                    }}
                  >
                    Повторить ошибки · {due.reduce((sum, t) => sum + t.count, 0)}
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
              {planTotal === exam.numbers.length && examCode === "OGE_MATH" && scope === "builtin" && (
                <p className="text-xs text-text-muted">
                  В полном варианте у №1–5 общее условие. При замене обновляются сразу пять заданий.
                </p>
              )}
            </div>
            <details className="disclosure mt-2">
              <summary>Выбрать номера вручную</summary>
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
            </details>
            <PlanTemplates
              key={examCode + scope}
              exam={examCode}
              scope={scope}
              plan={plan}
              apply={applyPlan}
            />
          </div>
        )}
        <details className="disclosure">
          <summary>
            Название, срок и настройки{dueAt ? " · до " + new Date(dueAt).toLocaleDateString("ru-RU") : ""}
          </summary>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_14rem] mt-3">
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
          </div>

          <div className="my-3">{variants.controls}</div>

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
          <Link className="block my-3 text-sm text-primary" href="/teacher/bank">
            Открыть банк заданий ↗
          </Link>
        </details>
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
          {linkId && !planTotal && !create.isSuccess && (
            <span className="text-sm text-text-muted">Выберите набор или номера заданий</span>
          )}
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
          <p className="text-sm font-bold break-words">
            Для кого · {students?.find((s) => s.id === linkId)?.student?.fullName}
          </p>
          {variants.toolbar(title.trim() || autoTitle, busy)}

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
          {picked.some((t) => t.repeatMistake) && (
            <p className="text-sm font-bold text-primary">
              На повторение ошибок — {picked.filter((t) => t.repeatMistake).length}
            </p>
          )}
          {picked.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => create.mutate()}
                className="rounded-xl bg-[var(--pen-green)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {create.isPending ? "Выдаём…" : `Выдать · ${picked.length} ${taskWord(picked.length)}`}
              </button>
              {create.isError && (
                <span className="text-sm text-danger">{apiError(create.error, "Не удалось выдать")}</span>
              )}
            </div>
          )}
          <details className="disclosure sheet p-4">
            <summary>Посмотреть и заменить задания · {picked.length}</summary>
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
                      {task.repeatMistake ? "Повтор ошибки" : "Уже попадалось"}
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
          </details>
        </section>
      )}
    </div>
  );
}
