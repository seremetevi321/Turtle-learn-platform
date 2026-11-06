"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, Loader2, X } from "lucide-react";
import { Turtle } from "@/components/turtle";
import { TaskBody } from "@/components/task-body";
import { MathText } from "@/components/math-text";
import {
  ANSWER_INPUT_HINT,
  apiError,
  trainingsApi,
  type StudentTraining,
  type StudentTrainingItem,
} from "@/lib/bank";

export default function StudentTrainingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const { data: training, isLoading, error } = useQuery({
    queryKey: ["student-training", id],
    queryFn: () => trainingsApi.studentGet(id),
  });

  if (isLoading) return <p className="px-6 pt-8 text-sm text-text-muted md:px-10">Загружаем…</p>;
  if (error || !training) {
    return (
      <p className="px-6 pt-8 text-sm text-danger md:px-10">
        {apiError(error, "Тренировка не найдена")}
      </p>
    );
  }

  return (
    <div>
      <div className="px-6 pt-6 md:px-10">
        <Link
          href={training.specialWorkId ? "/student/special-work" : "/student/trainings"}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted transition-colors hover:text-primary"
        >
          <ArrowLeft size={15} /> {training.specialWorkId ? "Спецработы" : "Все тренировки"}
        </Link>
      </div>
      {training.status === "SUBMITTED" ? (
        <Results training={training} />
      ) : (
        <Solver
          training={training}
          onSubmitted={(result) => {
            queryClient.setQueryData(["student-training", id], result);
            void queryClient.invalidateQueries({ queryKey: ["student-trainings"] });
            void queryClient.invalidateQueries({ queryKey: ["student-training-stats"] });
            void queryClient.invalidateQueries({ queryKey: ["student-special-work"] });
            void queryClient.invalidateQueries({ queryKey: ["mock-exam-history"] });
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}

function Header({ training, children }: { training: StudentTraining; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 px-6 pb-5 pt-6 md:px-10">
      <div className="max-w-2xl">
        <h1 className="font-display text-[1.6rem] font-extrabold leading-tight md:text-[1.9rem]">
          {training.title}
        </h1>
        <p className="mt-1 text-sm text-text-muted">
          {training.teacher?.fullName}
          {training.dueAt &&
            `, сдать до ${new Date(training.dueAt).toLocaleString("ru-RU", {
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            })}`}
        </p>
      </div>
      {children}
    </div>
  );
}

/** Бланк ответов: клетка на каждое задание — видно, что осталось */
function AnswerSheet({
  items,
  answers,
  result,
}: {
  items: StudentTrainingItem[];
  answers?: Record<string, string>;
  result?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item, i) => {
        const filled = result ? item.answer : answers?.[item.id]?.trim();
        const bg = result
          ? item.isCorrect
            ? "color-mix(in srgb, var(--pen-green) 22%, transparent)"
            : "color-mix(in srgb, var(--pen-red) 16%, transparent)"
          : filled
            ? "color-mix(in srgb, var(--pen-blue) 14%, transparent)"
            : "var(--surface-muted)";
        return (
          <a
            key={item.id}
            href={`#task-${item.id}`}
            className="flex w-11 flex-col items-center rounded-lg py-1 text-center"
            style={{ background: bg }}
            aria-label={`Задание ${i + 1}, №${item.number}${filled ? ", есть ответ" : ""}`}
          >
            <span className="text-[10px] font-semibold text-text-muted">№{item.number}</span>
            <span className="font-display text-sm font-bold">
              {result ? (item.isCorrect ? "✓" : "✗") : filled ? "•" : "\u00a0"}
            </span>
          </a>
        );
      })}
    </div>
  );
}

function Solver({
  training,
  onSubmitted,
}: {
  training: StudentTraining;
  onSubmitted: (result: StudentTraining) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(training.items.map((i) => [i.id, i.answer ?? ""])),
  );
  /** Изменённые, но ещё не сохранённые ответы */
  const [pending, setPending] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [confirming, setConfirming] = useState(false);

  // Черновик сохраняется сам через секунду после ввода: закрыл вкладку —
  // ответы не пропали
  useEffect(() => {
    const batch = Object.entries(pending);
    if (batch.length === 0) return;
    const timer = setTimeout(async () => {
      setPending({});
      setSaveState("saving");
      try {
        await trainingsApi.saveAnswers(
          training.id,
          batch.map(([itemId, answer]) => ({ itemId, answer })),
        );
        setSaveState("saved");
      } catch {
        setSaveState("error");
        // Вернуть в очередь то, что не перезаписали новым вводом
        setPending((prev) => ({ ...Object.fromEntries(batch), ...prev }));
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [pending, training.id]);

  const change = (itemId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [itemId]: value }));
    setPending((prev) => ({ ...prev, [itemId]: value }));
  };

  const submit = useMutation({
    onMutate: () => setPending({}),
    mutationFn: () =>
      trainingsApi.submit(
        training.id,
        training.items.map((i) => ({ itemId: i.id, answer: answers[i.id] ?? "" })),
      ),
    onSuccess: onSubmitted,
  });

  const unanswered = training.items.filter((i) => !answers[i.id]?.trim()).length;

  return (
    <>
      <Header training={training}>
        <span className="text-xs text-text-muted" aria-live="polite">
          {saveState === "saving" && "Сохраняем…"}
          {saveState === "saved" && "Ответы сохранены"}
          {saveState === "error" && <span className="text-danger">Не сохранилось — повторим</span>}
        </span>
      </Header>

      <div className="space-y-4 px-6 pb-10 md:px-10">
        <div className="sheet sticky top-2 z-10 p-3">
          <AnswerSheet items={training.items} answers={answers} />
        </div>

        <p className="text-sm text-text-muted">
          {training.specialWorkId ? "Это пробник: решайте как на экзамене. " : ""}Ответы проверятся сразу после сдачи — тогда же появятся правильные ответы и решения. Сдать можно один раз.
        </p>

        {training.items.map((item, i) => (
          <article key={item.id} id={`task-${item.id}`} className="sheet scroll-mt-28 p-5">
            <header className="flex items-center gap-3">
              <span className="grid h-9 min-w-9 place-items-center rounded-full border-2 border-primary px-1 font-display text-sm font-extrabold text-primary">
                {i + 1}
              </span>
              <span className="text-sm font-semibold">
                Задание №{item.number}
                <span className="font-normal text-text-muted">
                  , {item.points} {item.points === 1 ? "балл" : "балла"}
                </span>
              </span>
            </header>
            {item.task && (
              <div className="mt-3">
                <TaskBody
                  condition={item.task.condition}
                  images={item.task.images}
                  attachments={item.task.attachments}
                />
              </div>
            )}
            <label className="mt-4 block max-w-md">
              <span className="text-xs font-semibold text-text-muted">Ответ</span>
              {item.task?.answerType === "NUMBER_LIST" ? (
                <textarea
                  value={answers[item.id] ?? ""}
                  onChange={(e) => change(item.id, e.target.value)}
                  rows={2}
                  maxLength={500}
                  className="mt-1 w-full rounded-xl border-2 border-border-subtle bg-surface px-3 py-2 font-display text-lg font-bold focus:border-primary focus:outline-none"
                />
              ) : (
                <input
                  value={answers[item.id] ?? ""}
                  onChange={(e) => change(item.id, e.target.value)}
                  maxLength={500}
                  autoComplete="off"
                  className="mt-1 w-full rounded-xl border-2 border-border-subtle bg-surface px-3 py-2 font-display text-lg font-bold focus:border-primary focus:outline-none"
                />
              )}
              {item.task && (
                <span className="mt-1 block text-xs text-text-muted">{ANSWER_INPUT_HINT[item.task.answerType]}</span>
              )}
            </label>
          </article>
        ))}

        <div className="sheet flex flex-wrap items-center gap-3 p-5">
          {!confirming ? (
            <>
              <button
                type="button"
                onClick={() => (unanswered ? setConfirming(true) : submit.mutate())}
                disabled={submit.isPending}
                className="rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
              >
                {submit.isPending ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={15} className="animate-spin" /> Проверяем…
                  </span>
                ) : (
                  "Сдать и проверить"
                )}
              </button>
              <span className="text-sm text-text-muted">
                {unanswered ? `Без ответа: ${unanswered}` : "Ответы на все задания есть"}
              </span>
            </>
          ) : (
            <>
              <span className="text-sm">
                Без ответа {unanswered} из {training.items.length}. Пустой ответ засчитается как неверный.
              </span>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  submit.mutate();
                }}
                className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white"
              >
                Всё равно сдать
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-primary"
              >
                Вернуться к заданиям
              </button>
            </>
          )}
          {submit.isError && <p className="w-full text-sm text-danger">{apiError(submit.error, "Не удалось сдать")}</p>}
        </div>
      </div>
    </>
  );
}

function Results({ training }: { training: StudentTraining }) {
  const correct = training.items.filter((i) => i.isCorrect).length;
  const percent = Math.round(((training.score ?? 0) / (training.maxScore || 1)) * 100);
  const pose = percent >= 80 ? "love" : percent >= 50 ? "dash" : "read";
  const message =
    percent >= 80
      ? "Отличный результат!"
      : percent >= 50
        ? "Хорошо — разберите ошибки ниже, и будет ещё лучше."
        : "Есть над чем поработать — посмотрите решения к ошибкам.";

  return (
    <>
      <Header training={training} />
      <div className="space-y-4 px-6 pb-10 md:px-10">
        <section className="sheet flex flex-wrap items-center gap-5 p-5">
          <Turtle pose={pose} size={92} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-4xl font-extrabold tabular-nums">
              {training.score}
              <span className="text-xl text-text-muted">/{training.maxScore}</span>
            </p>
            <p className="mt-1 text-sm text-text-muted">
              Верно {correct} из {training.items.length}. {message}
            </p>
          </div>
          <div className="w-full">
            <AnswerSheet items={training.items} result />
          </div>
        </section>

        {training.items.map((item, i) => (
          <ResultCard key={item.id} item={item} index={i} />
        ))}
      </div>
    </>
  );
}

function ResultCard({ item, index }: { item: StudentTrainingItem; index: number }) {
  // Ошибки — сразу с решением: ради них и смотрят разбор
  const [showSolution, setShowSolution] = useState(item.isCorrect === false);
  const ok = item.isCorrect === true;
  return (
    <article
      id={`task-${item.id}`}
      className="sheet marked scroll-mt-6 p-5"
      style={{ "--marker-accent": ok ? "var(--pen-green)" : "var(--pen-red)" } as React.CSSProperties}
    >
      <header className="flex items-center gap-3">
        <span
          className="grid h-9 w-9 place-items-center rounded-full text-white"
          style={{ background: ok ? "var(--pen-green)" : "var(--pen-red)" }}
        >
          {ok ? <Check size={17} /> : <X size={17} />}
        </span>
        <span className="text-sm font-semibold">
          {index + 1}. Задание №{item.number}
          <span className="font-normal text-text-muted">
            {ok ? `, +${item.points} ${item.points === 1 ? "балл" : "балла"}` : ", 0 баллов"}
          </span>
        </span>
      </header>

      {item.task && (
        <div className="mt-3">
          <TaskBody condition={item.task.condition} images={item.task.images} attachments={item.task.attachments} />
        </div>
      )}

      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        <div className="rounded-xl bg-surface-muted px-4 py-2.5">
          <span className="text-xs text-text-muted">Ваш ответ</span>
          <p className={`font-display text-lg font-bold ${ok ? "text-mint" : "text-danger"}`}>
            {item.answer || "—"}
          </p>
        </div>
        <div className="rounded-xl bg-[var(--pen-green)]/10 px-4 py-2.5">
          <span className="text-xs text-text-muted">Правильный ответ</span>
          <p className="font-display text-lg font-bold">{item.task?.answer?.split("|").join(" или ")}</p>
        </div>
      </div>

      {item.task?.solution && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowSolution(!showSolution)}
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary"
          >
            Решение <ChevronDown size={14} className={showSolution ? "rotate-180" : ""} />
          </button>
          {showSolution && (
            <MathText text={item.task.solution} className="mt-2 rounded-xl bg-surface-muted p-4 text-sm" />
          )}
        </div>
      )}
    </article>
  );
}
