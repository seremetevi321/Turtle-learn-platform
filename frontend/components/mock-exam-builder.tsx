"use client";
import { VariantShortage, useVariants, Preview } from "./variants";
import { useSearchParams } from "next/navigation";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Globe, Lock, RefreshCw, Trash2 } from "lucide-react";
import { ExamChoice, useExams } from "@/components/exam-select";
import { MathText } from "@/components/math-text";
import { TaskBody } from "@/components/task-body";
import {
  apiError,
  replacementPlan,
  swapTasks,
  type BankScope,
  mockApi,
  trainingsApi,
  type BankTask,
  type MockVariant,
} from "@/lib/bank";
import { DUE_PRESETS, toDateTimeInput } from "@/lib/dates";
import type { TeacherStudentLink } from "@/lib/types";

const inputClass =
  "w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40";

function defaultTitle(examTitle: string) {
  return `Пробник ${examTitle} от ${new Date().toLocaleDateString("ru-RU")}`;
}

/**
 * Пробник из банка: вариант собирается сам — по заданию на каждый номер
 * первой части, — его можно поправить, сохранить (для себя или для коллег)
 * и выдать сразу нескольким ученикам.
 */
export function MockExamBuilder({
  students,
  ready,
  onSaved,
}: {
  students: TeacherStudentLink[];
  ready: boolean;
  onSaved: () => void;
}) {
  const variants = useQuery({
    queryKey: ["mock-variants"],
    queryFn: () => mockApi.variants(),
    enabled: ready,
  });
  return (
    <section className="sheet space-y-4 p-4 sm:p-5">
      {!ready ? (
        <BuildVariant students={students} onSaved={onSaved} />
      ) : variants.isError ? (
        <button className="tool-button" type="button" onClick={() => variants.refetch()}>
          Не удалось загрузить. Повторить
        </button>
      ) : variants.isLoading ? (
        <p>Загружаем варианты…</p>
      ) : (
        <ReadyVariants students={students} variants={variants.data ?? []} />
      )}
    </section>
  );
}

function BuildVariant({ students, onSaved }: { students: TeacherStudentLink[]; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const { data: exams } = useExams();
  const [examCode, setExamCode] = useState("EGE_MATH_PROFILE");
  const [scope, setScope] = useState<BankScope>("builtin");
  const [forLink, setForLink] = useState(useSearchParams().get("link") ?? "");
  const variants = useVariants(scope);
  const { items: tasks, setItems: setTasks } = variants;
  const missing = variants.shortage.map((s) => s.number);
  const [title, setTitle] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const exam = exams?.find((e) => e.code === examCode);

  const pick = useMutation({
    mutationFn: () =>
      variants.generate({
        linkId: forLink || undefined,
        scope,
        examCode,
        exclude: scope === "builtin" ? tasks?.map((t) => t.id) : undefined,
        plan: (exam?.numbers ?? []).map((n) => ({
          number: n.number,
          count: 1,
        })),
      }),
    onSuccess: () => {
      if (!title && exam) setTitle(defaultTitle(exam.title));
    },
  });

  const replace = useMutation({
    mutationFn: (task: BankTask) =>
      trainingsApi.pick({
        linkId: forLink || undefined,
        scope,
        examCode,
        plan: replacementPlan(tasks ?? [], task),
        exclude: variants.exclude,
        level: variants.level,
      }),
    onSuccess: (res, task) => {
      if (!res.shortage.length && res.tasks.length) {
        setTasks((prev) => prev && swapTasks(prev, task, res.tasks));
      }
    },
  });

  const save = useMutation({
    mutationFn: () =>
      mockApi.saveVariant({
        title: variants.name(title.trim()),
        examCode,
        taskIds: tasks!.map((t) => t.id),
        isPublic,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["mock-variants"] });
      if (!variants.finish()) {
        setTitle("");
        onSaved();
      }
    },
  });

  const busy = pick.isPending || replace.isPending || save.isPending;

  return (
    <div className="space-y-4">
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-2 text-sm font-semibold">
            Ученик{" "}
            <select
              value={forLink}
              onChange={(e) => {
                setForLink(e.target.value);
                setTasks(null);
              }}
              className="max-w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm"
              aria-label="Ученик"
            >
              <option value="">Выбрать позже</option>
              {students.map((s) => (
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
                setScope(code.endsWith("_INF") ? "all" : "builtin");
                setTasks(null);
                setTitle("");
              }}
            />
          )}
        </div>
        <p className="text-sm text-text-muted">
          {forLink
            ? "Учтём, какие задания ученик уже решал."
            : "Можно сохранить вариант или выдать его группе."}
        </p>
        <details className="disclosure">
          <summary>Источник, сложность и число вариантов</summary>
          <div className="flex flex-wrap gap-3 items-end py-2">
            {" "}
            <select
              aria-label="Источник пробника"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as BankScope);
                setTasks(null);
              }}
              className="max-w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm"
            >
              {exam?.subject === "Математика" && <option value="builtin">Встроенные · 2027</option>}
              <option value="all">Весь банк</option>
              <option value="base">Базовый банк</option>
              <option value="own">Только мои</option>
            </select>
            {variants.controls}
          </div>
        </details>
        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={() => pick.mutate()}
            disabled={pick.isPending || !exam}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
          >
            {pick.isPending
              ? "Собираем…"
              : tasks
                ? "Собрать заново"
                : `Собрать вариант (${exam?.numbers.length ?? 0} заданий)`}
          </button>
          {pick.isError && (
            <span className="text-sm text-danger">
              {apiError(
                pick.error,
                pick.error instanceof VariantShortage ? pick.error.message : "Не удалось собрать",
              )}
            </span>
          )}
        </div>

        {examCode === "OGE_MATH" && scope === "builtin" && (
          <p className="text-sm text-text-muted">У заданий №1–5 общее условие. Заменить их можно вместе.</p>
        )}
      </fieldset>
      {replace.isError && (
        <p role="alert" className="text-sm text-danger">
          {apiError(replace.error, "Не удалось заменить")}
        </p>
      )}
      {replace.data?.shortage.length ? <p role="status">Других заданий этого номера нет.</p> : null}
      {tasks && (
        <>
          {variants.toolbar(title, busy)}
          {save.isSuccess && <p role="status">Вариант сохранён</p>}
          {missing.length > 0 && (
            <p className="rounded-xl bg-[var(--marker-yellow)]/20 px-4 py-3 text-sm">
              В банке нет заданий: {missing.map((n) => `№${n}`).join(", ")}. Вариант собран без них.
            </p>
          )}
          <details className="disclosure">
            <summary>Посмотреть и заменить задания · {tasks.length}</summary>
            <VariantTasks tasks={tasks} onReplace={(t) => replace.mutate(t)} replacing={busy} />
          </details>

          <details className="disclosure">
            <summary>Переименовать или сохранить в готовые варианты</summary>
            <div className="grid gap-3 pt-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="Название пробника"
                className={inputClass}
              />
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
                  Открыть коллегам
                </label>
                <button
                  type="button"
                  onClick={() => save.mutate()}
                  disabled={!title.trim() || busy || tasks.length === 0}
                  className="rounded-xl border border-border-subtle px-4 py-2.5 text-sm font-semibold hover:border-primary/40 hover:text-primary disabled:opacity-60"
                >
                  {save.isPending ? "Сохраняем…" : "Сохранить вариант"}
                </button>
              </div>
            </div>
            {save.isError && (
              <p className="text-sm text-danger">{apiError(save.error, "Не удалось сохранить")}</p>
            )}
          </details>
          <AssignPanel
            key={tasks.map((t) => t.id).join(",")}
            students={students}
            payload={{
              title: variants.name(title.trim()),
              examCode,
              taskIds: tasks.map((t) => t.id),
            }}
            defaultLink={forLink}
            disabled={!title.trim() || busy || tasks.length === 0}
          />
        </>
      )}
    </div>
  );
}

/** Задания варианта: компактно, условие раскрывается по клику */
function VariantTasks({
  tasks,
  onReplace,
  replacing,
}: {
  tasks: BankTask[];
  onReplace?: (task: BankTask) => void;
  replacing?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ol className="divide-y divide-border-subtle rounded-xl border border-border-subtle">
      {tasks.map((task) => (
        <li key={task.id} className="px-3 py-2.5">
          <div className="flex items-start gap-3">
            <span className="grid h-8 min-w-8 shrink-0 place-items-center rounded-full border-2 border-primary px-1 font-display text-xs font-extrabold text-primary">
              №{task.number}
            </span>
            <button
              type="button"
              onClick={() => setOpen(open === task.id ? null : task.id)}
              className="min-w-0 flex-1 text-left"
              aria-expanded={open === task.id}
            >
              {task.topic && (
                <span className="mb-1 block text-xs font-semibold text-primary">
                  {task.topic}
                  {task.seenBefore ? " · уже встречалось" : ""}
                </span>
              )}
              {open !== task.id && <MathText text={task.condition} className="line-clamp-2 text-sm" />}
              {open === task.id && <span className="text-xs text-text-muted">Свернуть условие</span>}
            </button>
            <span className="max-w-[25%] shrink-0 break-words text-right text-xs">
              <span className="block text-text-muted">ответ</span>
              <b className="font-display text-sm">{task.answer.split("|").join(" или ")}</b>
            </span>
            {onReplace && (
              <button
                type="button"
                onClick={() => onReplace(task)}
                disabled={replacing}
                aria-label={
                  replacementPlan(tasks, task).length > 1
                    ? "Заменить блок №1–5"
                    : `Заменить задание №${task.number}`
                }
                title={replacementPlan(tasks, task).length > 1 ? "Заменить блок №1–5" : "Заменить задание"}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-muted hover:bg-primary/10 hover:text-primary"
              >
                <RefreshCw size={14} />
              </button>
            )}
          </div>
          {open === task.id && (
            <div className="mt-3 text-sm">
              <TaskBody
                diagram={task.diagram}
                condition={task.condition}
                images={task.images}
                attachments={task.attachments}
              />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function AssignPanel({
  students,
  payload,
  defaultLink,
  disabled,
}: {
  students: TeacherStudentLink[];
  payload: {
    title: string;
    variantId?: string;
    examCode?: string;
    taskIds?: string[];
  };
  defaultLink?: string;
  disabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(defaultLink && students.some((s) => s.id === defaultLink) ? [defaultLink] : []),
  );
  const [dueAt, setDueAt] = useState("");
  const [filter, setFilter] = useState("");
  const [done, setDone] = useState<number | null>(null);

  const assign = useMutation({
    mutationFn: () =>
      mockApi.assign({
        ...payload,
        linkIds: [...selected],
        dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
      }),
    onSuccess: (res) => {
      setDone(res.created);
      setSelected(new Set());
      void queryClient.invalidateQueries({
        queryKey: ["teacher-special-work"],
      });
      void queryClient.invalidateQueries({ queryKey: ["mock-variants"] });
    },
  });

  const toggle = (id: string) => {
    setDone(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-3 rounded-xl bg-surface-muted p-4">
      <details className="disclosure" open={!defaultLink || !students.some((s) => s.id === defaultLink)}>
        <summary>
          {selected.size === 1
            ? "Получатель · " + students.find((s) => selected.has(s.id))?.student?.fullName
            : selected.size
              ? "Выбрано учеников · " + selected.size
              : "Выбрать учеников"}
        </summary>
        <div className="flex flex-wrap items-center justify-between gap-2 py-2">
          {students.length > 6 && (
            <input
              aria-label="Найти ученика"
              type="search"
              className="p-2 rounded-xl bg-surface"
              placeholder="Имя ученика"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          {students.length > 1 && !filter && (
            <button
              type="button"
              onClick={() =>
                setSelected(
                  selected.size === students.length ? new Set() : new Set(students.map((s) => s.id)),
                )
              }
              className="text-xs font-semibold text-primary hover:underline"
            >
              {selected.size === students.length ? "Снять всех" : "Выбрать всех"}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 max-h-56 overflow-y-auto">
          {students
            .filter((s) => !filter || s.student?.fullName.toLowerCase().includes(filter.trim().toLowerCase()))
            .map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => toggle(s.id)}
                aria-pressed={selected.has(s.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  selected.has(s.id)
                    ? "border-primary bg-primary text-white"
                    : "border-border-subtle bg-surface hover:border-primary/40"
                }`}
              >
                {selected.has(s.id) && <Check size={13} />}
                {s.student?.fullName}
              </button>
            ))}
          {students.length === 0 && <span className="text-sm text-text-muted">Пока нет учеников</span>}
        </div>
      </details>
      <details className="disclosure">
        <summary>
          {dueAt ? "Сдать до " + new Date(dueAt).toLocaleString("ru-RU") : "Указать срок сдачи"}
        </summary>
        <div className="flex flex-wrap items-center gap-2 py-2">
          <input
            type="datetime-local"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            aria-label="Срок сдачи"
            className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm"
          />
          {DUE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setDueAt(toDateTimeInput(preset.get()))}
              className="rounded-lg bg-surface px-3 py-1.5 text-xs font-medium text-text-muted hover:text-primary"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => assign.mutate()}
          disabled={disabled || selected.size === 0 || assign.isPending}
          className="rounded-xl bg-[var(--pen-green)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {assign.isPending
            ? "Выдаём…"
            : selected.size > 1
              ? `Выдать пробник ${selected.size} ученикам`
              : "Выдать пробник"}
        </button>
        {done !== null && (
          <span role="status" className="text-sm text-mint">
            Выдано: {done}. Пробник доступен в заданиях ученика.
          </span>
        )}
        {assign.isError && (
          <span className="text-sm text-danger">{apiError(assign.error, "Не удалось выдать")}</span>
        )}
      </div>
    </div>
  );
}

function ReadyVariants({ students, variants }: { students: TeacherStudentLink[]; variants: MockVariant[] }) {
  const { data: exams } = useExams();
  const [examCode, setExamCode] = useState<string | null>(null);
  const shown = examCode ? variants.filter((v) => v.examCode === examCode) : variants;
  const usedExams = (exams ?? []).filter((e) => variants.some((v) => v.examCode === e.code));

  if (variants.length === 0) {
    return (
      <p className="text-sm text-text-muted">
        Сохранённых вариантов пока нет. Соберите вариант и нажмите «Сохранить вариант» — он появится здесь, и
        его можно будет выдавать снова.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {usedExams.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setExamCode(null)}
            aria-pressed={examCode === null}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${examCode === null ? "bg-primary text-white" : "bg-surface-muted text-text-muted"}`}
          >
            Все
          </button>
          {usedExams.map((e) => (
            <button
              key={e.code}
              type="button"
              onClick={() => setExamCode(e.code)}
              aria-pressed={examCode === e.code}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${examCode === e.code ? "bg-primary text-white" : "bg-surface-muted text-text-muted"}`}
            >
              {e.title}
            </button>
          ))}
        </div>
      )}
      {shown.map((v) => (
        <VariantRow
          key={v.id}
          variant={v}
          students={students}
          examTitle={exams?.find((e) => e.code === v.examCode)?.title}
        />
      ))}
    </div>
  );
}

function VariantRow({
  variant,
  students,
  examTitle,
}: {
  variant: MockVariant;
  students: TeacherStudentLink[];
  examTitle?: string;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<"none" | "tasks" | "assign">("none");
  const { data: detail } = useQuery({
    queryKey: ["mock-variant", variant.id],
    queryFn: () => mockApi.variant(variant.id),
    enabled: open === "tasks",
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["mock-variants"] });
  const togglePublic = useMutation({
    mutationFn: () => mockApi.updateVariant(variant.id, { isPublic: !variant.isPublic }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => mockApi.removeVariant(variant.id),
    onSuccess: refresh,
  });

  return (
    <div className="rounded-xl border border-border-subtle">
      <div className="flex flex-wrap items-center gap-3 p-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{variant.title}</p>
          <p className="text-xs text-text-muted">
            {examTitle}, {variant._count?.items ?? 0} заданий,{" "}
            {variant.own ? "ваш вариант" : `автор: ${variant.author?.fullName}`}
            {variant._count?.trainings ? `, выдан ${variant._count.trainings} раз` : ""}
          </p>
        </div>
        {variant.isPublic ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pen-green)]/12 px-2.5 py-1 text-[11px] font-bold text-mint">
            <Globe size={11} /> виден коллегам
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-1 text-[11px] font-bold text-text-muted">
            <Lock size={11} /> только мой
          </span>
        )}
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setOpen(open === "tasks" ? "none" : "tasks")}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-text-muted hover:bg-surface-muted hover:text-foreground"
          >
            Задания <ChevronDown size={13} className={open === "tasks" ? "rotate-180" : ""} />
          </button>
          <button
            type="button"
            onClick={() => setOpen(open === "assign" ? "none" : "assign")}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-dark"
          >
            Выдать
          </button>
          {variant.own && (
            <>
              <button
                type="button"
                onClick={() => togglePublic.mutate()}
                disabled={togglePublic.isPending}
                className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10"
              >
                {variant.isPublic ? "Скрыть от коллег" : "Открыть коллегам"}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Удалить вариант? Уже выданные пробники останутся у учеников."))
                    remove.mutate();
                }}
                aria-label="Удалить вариант"
                className="grid h-7 w-7 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
              >
                <Trash2 size={14} />
              </button>
            </>
          )}
        </div>
      </div>
      {open === "tasks" && (
        <div className="border-t border-border-subtle p-3">
          {detail?.items ? (
            <>
              <Preview title={variant.title} tasks={detail.items.map((i) => i.task)} />
              <VariantTasks tasks={detail.items.map((i) => i.task)} />
            </>
          ) : (
            <p className="text-sm text-text-muted">Загружаем…</p>
          )}
        </div>
      )}
      {open === "assign" && (
        <div className="border-t border-border-subtle p-3">
          <AssignPanel students={students} payload={{ title: variant.title, variantId: variant.id }} />
        </div>
      )}
    </div>
  );
}
