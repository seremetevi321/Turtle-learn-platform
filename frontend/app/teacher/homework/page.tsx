"use client";
import { Retry, Failure } from "@/components/feedback";
import { useSearchParams } from "next/navigation";

import { TrainingBuilder } from "@/components/training-builder";
import { apiError, trainingsApi } from "@/lib/bank";
import { TaskBody } from "@/components/task-body";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { FileAttachField } from "@/components/file-attach-field";
import { TopicsField } from "@/components/topics-field";
import { homeworkApi, linksApi } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";
import { DUE_PRESETS, toDateTimeInput } from "@/lib/dates";
import type { Homework } from "@/lib/types";

export default function TeacherHomeworkPage() {
  const queryClient = useQueryClient();
  const { data: students } = useQuery({ queryKey: ["teacher-students"], queryFn: linksApi.myStudents });
  const {
    data: homework,
    isLoading,
    isError: failed,
    refetch,
  } = useQuery({
    queryKey: ["teacher-homework"],
    queryFn: homeworkApi.teacherList,
  });

  const [bank, setBank] = useState(useSearchParams().get("bank") === "1");
  const params = useSearchParams();
  const [linkId, setLinkId] = useState(params.get("link") ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);
  const [topics, setTopics] = useState<string[]>([]);

  const createHomework = useMutation({
    mutationFn: () =>
      homeworkApi.create({
        linkId,
        title,
        description: description || undefined,
        dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
        attachments: attachment ? [attachment.url] : undefined,
        topics: topics.length ? topics : undefined,
      }),
    onSuccess: () => {
      setTitle("");
      setDescription("");
      setDueAt("");
      setAttachment(null);
      setTopics([]);
      queryClient.invalidateQueries({ queryKey: ["teacher-homework"] });
    },
  });

  // Сверху — то, что требует действия учителя: сданные работы ждут проверки,
  // остальное идёт по дате. Иначе проверка тонет в общем списке.
  const STATUS_WEIGHT: Record<string, number> = { SUBMITTED: 0, OVERDUE: 1, ASSIGNED: 2, CHECKED: 3 };
  const sorted = homework
    ? [...homework].sort(
        (a, b) =>
          (STATUS_WEIGHT[a.status] ?? 9) - (STATUS_WEIGHT[b.status] ?? 9) ||
          +new Date(b.createdAt) - +new Date(a.createdAt),
      )
    : [];

  return (
    <div>
      <PageHeader title="Домашние задания" subtitle="Ставьте задания и проверяйте ответы учеников." />

      <div className="px-4 md:px-8 pb-10">
        <div
          className="mb-4 flex w-fit gap-1 rounded-2xl bg-surface-muted p-1"
          role="group"
          aria-label="Как выдать ДЗ"
        >
          {["Своё задание", "Из банка · автопроверка"].map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={bank === !!i}
              onClick={() => setBank(!!i)}
              className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${bank === !!i ? "bg-surface text-primary shadow-sm" : "text-text-muted hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {bank ? (
          <TrainingBuilder homework />
        ) : (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (linkId && title) createHomework.mutate();
              }}
              className="grid gap-3 sheet p-5 sm:grid-cols-2"
            >
              <select
                value={linkId}
                onChange={(e) => setLinkId(e.target.value)}
                className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 sm:col-span-1"
              >
                <option value="">Ученик…</option>
                {students
                  ?.filter((s) => s.status === "ACTIVE")
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.student?.fullName}
                    </option>
                  ))}
              </select>
              <input
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Название задания"
                className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 sm:col-span-2"
              />
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Описание (необязательно)"
                rows={2}
                className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 sm:col-span-2"
              />
              <div className="sm:col-span-2 flex flex-wrap gap-2">
                {DUE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDueAt(toDateTimeInput(preset.get()))}
                    className="rounded-lg bg-surface-muted px-3 py-1.5 text-xs font-medium text-text-muted hover:text-primary transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="sm:col-span-2">
                <FileAttachField attachment={attachment} onChange={setAttachment} />
              </div>
              <div className="sm:col-span-2">
                <TopicsField
                  topics={topics}
                  onChange={setTopics}
                  suggestions={[...new Set((homework ?? []).flatMap((h) => h.topics ?? []))]}
                />
              </div>
              <button
                type="submit"
                disabled={createHomework.isPending}
                className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 sm:col-span-2 sm:w-fit"
              >
                Задать
              </button>
              {createHomework.isSuccess && <p role="status">Задание выдано</p>}
              {createHomework.isError && (
                <p role="alert" className="text-sm text-danger">
                  {apiError(createHomework.error, "Не удалось выдать задание")}
                </p>
              )}
            </form>
          </>
        )}
        <h2 className="mt-7 font-display text-lg font-bold">Выданные работы</h2>
        <div className="mt-3 space-y-3">
          {failed && <Retry retry={refetch} />}
          {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
          {sorted.map((hw) => (
            <div key={hw.id} id={"work-" + hw.id}>
              <HomeworkRow homework={hw} />
            </div>
          ))}
          {sorted.length === 0 && !failed && !isLoading && (
            <p className="text-sm text-text-muted">Пока нет заданий.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function HomeworkRow({ homework }: { homework: Homework }) {
  const queryClient = useQueryClient();
  const [grade, setGrade] = useState(homework.grade ?? "");
  const [feedback, setFeedback] = useState(homework.feedback ?? "");
  const [open, setOpen] = useState(useSearchParams().get("focus") === homework.id);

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
