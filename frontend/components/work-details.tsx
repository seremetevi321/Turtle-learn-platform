"use client";
import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Failure } from "./feedback";
import { TaskBody } from "./task-body";
import { CriteriaCells } from "./criteria-cells";
import { trainingsApi } from "@/lib/bank";
import { resolveFileUrl } from "@/lib/uploads";
import type { Homework } from "@/lib/types";
import {
  homeworkApi,
  specialWorkApi,
  workMaxScore,
  type SpecialWork,
  type SpecialWorkType,
} from "@/lib/endpoints";
export function HomeworkRow({ homework }: { homework: Homework }) {
  const queryClient = useQueryClient();
  const [grade, setGrade] = useState(homework.grade ?? "");
  const [feedback, setFeedback] = useState(homework.feedback ?? "");
  const [open, setOpen] = useState(true);

  const trainingId = homework.training?.id;
  const { data: detail, isError } = useQuery({
    queryKey: ["teacher-training", trainingId, homework.status],
    enabled: !!trainingId && open,
    queryFn: () => trainingsApi.teacherGet(trainingId!),
  });

  const gradeMutation = useMutation({
    mutationFn: () => homeworkApi.grade(homework.id, { grade, feedback }),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["teacher-homework"] });
    },
  });

  const statusMap: Record<string, { label: string; className: string; accent: string }> = {
    ASSIGNED: {
      label: "Задано",
      className: "bg-yellow/20 text-warning",
      accent: "var(--marker-yellow)",
    },
    SUBMITTED: {
      label: "На проверке",
      className: "bg-mint/15 text-mint",
      accent: "var(--marker-coral)",
    },
    CHECKED: {
      label: "Проверено",
      className: "bg-primary/10 text-primary",
      accent: "var(--pen-blue)",
    },
    OVERDUE: {
      label: "Просрочено",
      className: "bg-danger/10 text-danger",
      accent: "var(--pen-red)",
    },
  };
  const status = statusMap[homework.status];

  return (
    <div className="sheet marked p-4" style={{ "--marker-accent": status.accent } as React.CSSProperties}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 break-words">
          <p className="font-medium">{homework.title}</p>
          <p className="text-sm text-text-muted">{homework.student?.fullName}</p>
          {homework.topics?.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {homework.topics.map((topic) => (
                <span key={topic} className="rounded-md bg-surface-muted px-2 py-0.5 text-xs text-text-muted">
                  {topic}
                </span>
              ))}
            </div>
          )}
        </div>
        <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${status.className}`}>
          {status.label}
        </span>
      </div>

      {homework.dueAt && (
        <p className="mt-2 text-xs text-text-muted">
          Срок сдачи · {new Date(homework.dueAt).toLocaleString("ru-RU")}
        </p>
      )}
      {trainingId && (
        <div className="mt-3 text-sm">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="font-semibold text-primary"
          >
            {open ? "Свернуть" : "Задания и ответы"}
          </button>
          {open &&
            (isError ? (
              <p role="alert">Не удалось загрузить работу</p>
            ) : !detail ? (
              <p>Загрузка…</p>
            ) : (
              detail.items.map((item) => (
                <article key={item.id} className="mt-3 space-y-2 border-t border-border-subtle pt-3">
                  <strong>
                    №{item.number} · {item.task.topic}
                  </strong>
                  <TaskBody {...item.task} />
                  <p>Ключ · {item.task.answer.split("|").join(" или ")}</p>
                  {detail.status === "SUBMITTED" && (
                    <p className={item.isCorrect ? "text-mint" : "text-danger"}>
                      {item.isCorrect ? "Верно" : "Ошибка"} · {item.answer || "Без ответа"}
                    </p>
                  )}
                </article>
              ))
            ))}
        </div>
      )}
      {homework.status === "SUBMITTED" && (
        <div className="mt-3">
          {homework.submissionText && (
            <p className="text-sm text-foreground/80 rounded-xl bg-surface-muted p-3">
              {homework.submissionText}
            </p>
          )}
          {homework.submissionFiles.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {homework.submissionFiles.map((url) => (
                <a
                  key={url}
                  href={resolveFileUrl(url)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  📎 Решение ученика
                </a>
              ))}
            </div>
          )}
          <button
            onClick={() => setOpen((v) => !v)}
            className="mt-2 text-sm font-semibold text-primary hover:underline"
          >
            {open ? "Свернуть" : "Оценить"}
          </button>
          {open && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                gradeMutation.mutate();
              }}
              className="mt-3 flex flex-wrap gap-2"
            >
              <input
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                placeholder="Оценка"
                className="w-28 rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <input
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Комментарий"
                className="flex-1 min-w-[180px] rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <button
                type="submit"
                disabled={gradeMutation.isPending}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
              >
                Сохранить
              </button>
              <Failure error={gradeMutation.error} />
            </form>
          )}
        </div>
      )}

      {homework.status === "CHECKED" && (
        <div className="mt-3 text-sm text-foreground/80 rounded-xl bg-background p-3">
          <p>
            <span className="font-semibold">Оценка:</span> {homework.grade ?? "—"}
          </p>
          {homework.feedback && <p className="mt-1">{homework.feedback}</p>}
        </div>
      )}
    </div>
  );
}

export const TYPE_LABELS: Record<SpecialWorkType, string> = {
  MOCK_EXAM: "Пробник",
  TEST: "Контрольная работа",
  QUIZ: "Проверочная",
};

export function WorkRow({ work }: { work: SpecialWork }) {
  const queryClient = useQueryClient();
  const [score, setScore] = useState(work.score?.toString() ?? "");
  const [feedback, setFeedback] = useState(work.feedback ?? "");
  const [open, setOpen] = useState(true);
  const max = workMaxScore(work);
  const byCriteria = (work.criteria?.length ?? 0) > 0;

  // Баллы по критериям: ключ — id критерия, значение — строка из поля ввода
  const [points, setPoints] = useState<Record<string, string>>(() =>
    Object.fromEntries((work.criteria ?? []).map((c) => [c.id, c.awardedPoints?.toString() ?? ""])),
  );
  const criteriaTotal = (work.criteria ?? []).reduce((sum, c) => sum + (Number(points[c.id]) || 0), 0);
  const allCriteriaFilled = (work.criteria ?? []).every(
    (c) => points[c.id] !== undefined && points[c.id] !== "",
  );

  const grade = useMutation({
    mutationFn: () =>
      byCriteria
        ? specialWorkApi.grade(work.id, {
            feedback,
            criteria: (work.criteria ?? []).map((c) => ({
              id: c.id,
              awardedPoints: Number(points[c.id]) || 0,
            })),
          })
        : specialWorkApi.grade(work.id, { score: Number(score), feedback }),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["teacher-special-work"] });
    },
  });

  const statusMap: Record<string, { label: string; className: string; accent: string }> = {
    ASSIGNED: {
      label: "Назначено",
      className: "bg-yellow/20 text-warning",
      accent: "var(--marker-yellow)",
    },
    SUBMITTED: {
      label: "На проверке",
      className: "bg-mint/15 text-mint",
      accent: "var(--marker-coral)",
    },
    CHECKED: {
      label: "Проверено",
      className: "bg-primary/10 text-primary",
      accent: "var(--pen-blue)",
    },
    OVERDUE: {
      label: "Просрочено",
      className: "bg-danger/10 text-danger",
      accent: "var(--pen-red)",
    },
  };
  const status = statusMap[work.status];
  const auto = Boolean(work.training);

  return (
    <div className="sheet marked p-4" style={{ "--marker-accent": status.accent } as React.CSSProperties}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            {TYPE_LABELS[work.type]}
            {auto && " · автопроверка"}
          </p>
          <p className="font-medium truncate">{work.title}</p>
          <p className="text-sm text-text-muted">{work.student?.fullName}</p>
          {work.topics?.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {work.topics.map((topic) => (
                <span key={topic} className="rounded-md bg-surface-muted px-2 py-0.5 text-xs text-text-muted">
                  {topic}
                </span>
              ))}
            </div>
          )}
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${status.className}`}>
          {auto && work.status === "ASSIGNED" ? "Решает" : status.label}
        </span>
      </div>

      {work.status === "SUBMITTED" && (
        <div className="mt-3">
          {work.submissionText && (
            <p className="text-sm rounded-xl bg-surface-muted p-3">{work.submissionText}</p>
          )}
          {work.submissionFiles.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {work.submissionFiles.map((url) => (
                <a
                  key={url}
                  href={resolveFileUrl(url)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  📎 Решение ученика
                </a>
              ))}
            </div>
          )}
          <button
            onClick={() => setOpen((v) => !v)}
            className="mt-2 text-sm font-semibold text-primary hover:underline"
          >
            {open ? "Свернуть" : "Оценить"}
          </button>
          {open && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                grade.mutate();
              }}
              className="mt-3 space-y-2"
            >
              {byCriteria ? (
                <>
                  {/* Проходим по пунктам, как по бланку: сумма считается сама */}
                  {work.criteria.map((criterion, i) => (
                    <div key={criterion.id} className="flex items-center gap-2">
                      <span className="w-8 shrink-0 font-display text-sm font-bold text-text-muted">
                        К{i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm">{criterion.title}</span>
                      <input
                        type="number"
                        min={0}
                        max={criterion.maxPoints}
                        value={points[criterion.id] ?? ""}
                        onChange={(e) =>
                          setPoints((prev) => ({
                            ...prev,
                            [criterion.id]: e.target.value,
                          }))
                        }
                        aria-label={`Балл за критерий ${i + 1}`}
                        className="w-16 shrink-0 rounded-xl border border-border-subtle px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                      <span className="w-12 shrink-0 text-sm text-text-muted">из {criterion.maxPoints}</span>
                    </div>
                  ))}
                  <p className="border-t border-border-subtle pt-2 text-sm">
                    Итого:{" "}
                    <span className="font-display font-bold">
                      {criteriaTotal} из {max}
                    </span>
                  </p>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={max}
                    value={score}
                    onChange={(e) => setScore(e.target.value)}
                    placeholder={`0–${max}`}
                    className="w-24 rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <span className="text-sm text-text-muted">из {max}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Комментарий"
                  className="flex-1 min-w-[180px] rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                <button
                  type="submit"
                  disabled={grade.isPending || (byCriteria && !allCriteriaFilled)}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
                >
                  Сохранить
                </button>
              </div>
              <Failure error={grade.error} />
              {byCriteria && !allCriteriaFilled && (
                <p className="text-xs text-text-muted">Проставьте балл по каждому критерию.</p>
              )}
            </form>
          )}
        </div>
      )}

      {work.status === "CHECKED" && (
        <div className="mt-3 rounded-xl bg-mint/10 p-3 text-sm">
          <span className="font-semibold">
            {work.score} из {max}
          </span>
          {work.training && byCriteria && (
            <div className="mt-3">
              <CriteriaCells criteria={work.criteria} />
            </div>
          )}
          {!work.training && byCriteria && (
            <ul className="mt-2 space-y-1">
              {work.criteria.map((criterion, i) => (
                <li key={criterion.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-foreground/75">
                    К{i + 1}. {criterion.title}
                  </span>
                  <span
                    className={`shrink-0 font-medium ${
                      criterion.awardedPoints === criterion.maxPoints
                        ? "text-mint"
                        : criterion.awardedPoints === 0
                          ? "text-danger"
                          : "text-warning"
                    }`}
                  >
                    {criterion.awardedPoints} / {criterion.maxPoints}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!auto && work.feedback && <p className="mt-2">{work.feedback}</p>}
          {auto && <FeedbackField work={work} />}
        </div>
      )}
    </div>
  );
}

/** Комментарий к пробнику с автопроверкой: баллы поставила система, вердикт — за учителем */
function FeedbackField({ work }: { work: SpecialWork }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState(work.feedback ?? "");
  const save = useMutation({
    mutationFn: () => specialWorkApi.setFeedback(work.id, text),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["teacher-special-work"] }),
  });
  const changed = text.trim() !== (work.feedback ?? "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="mt-3 flex flex-wrap items-center gap-2"
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={3000}
        placeholder="Ваш вердикт ученику: что получилось, что повторить"
        className="min-w-[200px] flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
      />
      <button
        type="submit"
        disabled={!changed || save.isPending}
        className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
      >
        {save.isSuccess && !changed ? "Сохранено" : "Сохранить"}
      </button>
      <Failure error={save.error} />
    </form>
  );
}
