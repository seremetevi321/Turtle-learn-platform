"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { TurtleEmpty } from "@/components/turtle";
import { goalsApi, specialWorkApi } from "@/lib/endpoints";
import type { Goal } from "@/lib/endpoints";
import { MockExamChart } from "@/components/mock-exam-chart";
import { MockExamList } from "@/components/mock-exam-list";
import { StudentStatsPanel } from "@/components/student-stats";
import { daysFromNow, toDateInput } from "@/lib/dates";

export default function StudentGoalsPage() {
  const { data: goals, isLoading } = useQuery({ queryKey: ["goals"], queryFn: goalsApi.list });
  const { data: mockExams } = useQuery({
    queryKey: ["mock-exam-history"],
    queryFn: specialWorkApi.mockExamHistory,
  });
  const [creating, setCreating] = useState(false);

  const targetScores = goals?.map((g) => g.targetScore).filter((s): s is number => s !== null) ?? [];

  return (
    <div>
      <PageHeader
        title="Цели и прогресс"
        subtitle="Большая цель — это просто много маленьких шагов."
      />

      <div className="px-6 md:px-10 pb-6 space-y-4">
        {mockExams && mockExams.length > 0 && (
          <>
            <MockExamChart data={mockExams} targetScore={targetScores[0]} />
            <MockExamList data={mockExams} />
          </>
        )}

        {/* Своя успеваемость: ученик видит те же пробелы, что и преподаватель —
            так понятно, что повторить, а не только «сколько баллов» */}
        <StudentStatsPanel />
      </div>

      <div className="px-6 md:px-10 pb-10">
        <div className="mb-6 flex justify-end">
          <button
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark transition-colors"
          >
            <Plus size={16} />
            Новая цель
          </button>
        </div>

        {creating && <CreateGoalCard onClose={() => setCreating(false)} />}

        <div className="grid md:grid-cols-2 gap-5">
          {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
          {goals?.map((goal) => (
            <GoalCard key={goal.id} goal={goal} />
          ))}
        </div>

        {goals?.length === 0 && !creating && (
          <TurtleEmpty
            pose="dash"
            title="Целей пока нет"
            hint="Поставьте первую — прогресс станет видно, а не просто «стараюсь»."
          />
        )}
      </div>
    </div>
  );
}

function GoalCard({ goal }: { goal: Goal }) {
  const queryClient = useQueryClient();
  const toggleStep = useMutation({
    mutationFn: (stepId: string) => goalsApi.toggleStep(stepId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["goals"] }),
  });
  const remove = useMutation({
    mutationFn: () => goalsApi.remove(goal.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["goals"] }),
  });

  const total = goal.steps.length;
  const done = goal.steps.filter((s) => s.completed).length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <div
      className={`sheet lift p-6 ${percent === 100 ? "marked" : ""}`}
      style={percent === 100 ? ({ "--marker-accent": "var(--pen-green)" } as React.CSSProperties) : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          {goal.subject && (
            <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              {goal.subject}
              {goal.targetDate && ` · до ${new Date(goal.targetDate).toLocaleDateString("ru-RU", { month: "long" })}`}
            </p>
          )}
          <h3 className="mt-1 font-display font-bold text-lg">{goal.title}</h3>
          {goal.targetScore !== null && (
            <p className="mt-0.5 text-sm text-primary font-semibold">Цель: {goal.targetScore} баллов</p>
          )}
        </div>
        <button
          onClick={() => remove.mutate()}
          aria-label="Удалить цель"
          className="shrink-0 grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger transition-colors"
        >
          <Trash2 size={15} />
        </button>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-text-muted">
          {done} из {total} шагов
        </span>
        <span className="font-semibold text-mint">{percent}%</span>
      </div>
      <div className="mt-2 h-2.5 w-full rounded-full bg-surface-sunken overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--pen-green)] transition-[width] duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>

      <ul className="mt-4 space-y-2">
        {goal.steps.map((step) => (
          <li key={step.id}>
            <button
              onClick={() => toggleStep.mutate(step.id)}
              className="flex w-full items-center gap-2.5 text-left text-sm group"
            >
              <span
                className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                  step.completed
                    ? "border-mint bg-mint text-white"
                    : "border-border-subtle group-hover:border-primary"
                }`}
              >
                {step.completed && "✓"}
              </span>
              <span className={step.completed ? "text-text-muted line-through" : ""}>
                {step.title}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CreateGoalCard({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  // Год подставляется сам: по умолчанию месяц от сегодня
  const [targetDate, setTargetDate] = useState(() => toDateInput(daysFromNow(30)));
  const [targetScore, setTargetScore] = useState("");
  const [steps, setSteps] = useState<string[]>(["", ""]);

  const create = useMutation({
    mutationFn: () =>
      goalsApi.create({
        title,
        subject: subject || undefined,
        targetDate: targetDate || undefined,
        targetScore: targetScore ? Number(targetScore) : undefined,
        steps: steps.map((s) => s.trim()).filter(Boolean),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["goals"] });
      onClose();
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() && steps.some((s) => s.trim())) create.mutate();
      }}
      className="mb-6 sheet p-6 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold">Новая цель</h3>
        <button type="button" onClick={onClose} aria-label="Закрыть" className="text-text-muted hover:text-foreground">
          <X size={18} />
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Например: Сдать ОГЭ по математике на 5"
          className="sm:col-span-2 rounded-xl border border-border-subtle px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Предмет (необязательно)"
          className="rounded-xl border border-border-subtle px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <input
          type="date"
          value={targetDate}
          onChange={(e) => setTargetDate(e.target.value)}
          className="rounded-xl border border-border-subtle px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <input
          type="number"
          min={0}
          max={100}
          value={targetScore}
          onChange={(e) => setTargetScore(e.target.value)}
          placeholder="Целевой балл (например 85)"
          className="sm:col-span-2 rounded-xl border border-border-subtle px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      </div>

      <div>
        <span className="text-sm font-medium text-foreground/80">Шаги к цели</span>
        <div className="mt-2 space-y-2">
          {steps.map((step, i) => (
            <div key={i} className="flex gap-2">
              <input
                value={step}
                onChange={(e) => {
                  const next = [...steps];
                  next[i] = e.target.value;
                  setSteps(next);
                }}
                placeholder={`Шаг ${i + 1}`}
                className="flex-1 rounded-xl border border-border-subtle px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              {steps.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSteps(steps.filter((_, idx) => idx !== i))}
                  className="text-text-muted hover:text-danger"
                  aria-label="Убрать шаг"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setSteps([...steps, ""])}
          className="mt-2 text-sm font-medium text-primary hover:underline"
        >
          + добавить шаг
        </button>
      </div>

      <button
        type="submit"
        disabled={create.isPending}
        className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
      >
        {create.isPending ? "Создаём…" : "Создать цель"}
      </button>
    </form>
  );
}
