"use client";
import { Retry } from "@/components/feedback";
import { useSearchParams } from "next/navigation";

import Link from "next/link";
import { apiError } from "@/lib/bank";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { TurtleEmpty } from "@/components/turtle";
import { FileAttachField } from "@/components/file-attach-field";
import { homeworkApi } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";
import type { Homework } from "@/lib/types";

export default function StudentHomeworkPage() {
  const {
    data: homework,
    isLoading,
    isError: failed,
    refetch,
  } = useQuery({
    queryKey: ["student-homework"],
    queryFn: homeworkApi.studentList,
  });

  const sorted = homework
    ? [...homework].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    : [];

  return (
    <div>
      <PageHeader title="Домашние задания" subtitle="Всё, что задали учителя, и что вы уже сдали." />

      <div className="px-6 md:px-10 pb-10 space-y-3">
        {failed && <Retry retry={refetch} />}
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
        {sorted.map((hw) => (
          <div key={hw.id} id={"work-" + hw.id}>
            <HomeworkRow homework={hw} />
          </div>
        ))}
        {sorted.length === 0 && !failed && !isLoading && (
          <TurtleEmpty
            pose="sleep"
            title="Заданий пока нет"
            hint="Как только преподаватель что-то задаст, оно появится здесь."
          />
        )}
      </div>
    </div>
  );
}

function HomeworkRow({ homework }: { homework: Homework }) {
  const queryClient = useQueryClient();
  const [submissionText, setSubmissionText] = useState("");
  const [submissionFile, setSubmissionFile] = useState<{ url: string; name: string } | null>(null);
  const [open, setOpen] = useState(useSearchParams().get("focus") === homework.id);

  const submit = useMutation({
    mutationFn: () =>
      homeworkApi.submit(homework.id, {
        submissionText,
        submissionFiles: submissionFile ? [submissionFile.url] : undefined,
      }),
    onSuccess: () => {
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["student-homework"] });
    },
  });

  // Полоса-маркер слева кодирует состояние, поэтому список читается
  // сканированием, а не чтением каждой плашки
  const statusMap: Record<string, { label: string; className: string; accent: string }> = {
    ASSIGNED: {
      label: "Нужно сдать",
      className: "bg-yellow/20 text-warning",
      accent: "var(--marker-yellow)",
    },
    SUBMITTED: {
      label: "На проверке",
      className: "bg-mint/15 text-mint",
      accent: "var(--pen-green)",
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
    <div
      className="sheet marked lift p-4"
      style={{ "--marker-accent": status.accent } as React.CSSProperties}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium truncate">{homework.title}</p>
          <p className="text-sm text-text-muted">{homework.teacher?.fullName}</p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${status.className}`}>
          {status.label}
        </span>
      </div>

      {homework.description && <p className="mt-2 text-sm text-foreground/70">{homework.description}</p>}
      {homework.attachments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {homework.attachments.map((url) => (
            <a
              key={url}
              href={resolveFileUrl(url)}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-medium text-primary hover:underline"
            >
              📎 Материал к заданию
            </a>
          ))}
        </div>
      )}
      {homework.dueAt && (
        <p className="mt-1 text-xs text-text-muted">
          Срок: {new Date(homework.dueAt).toLocaleString("ru-RU")}
        </p>
      )}

      {homework.training && (
        <Link
          href={`/student/trainings/${homework.training.id}`}
          className="mt-3 inline-flex rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark"
        >
          {homework.status === "CHECKED" ? "Посмотреть разбор" : "Решать на сайте"}
        </Link>
      )}
      {!homework.training && (homework.status === "ASSIGNED" || homework.status === "OVERDUE") && (
        <div className="mt-3">
          <button
            onClick={() => setOpen((v) => !v)}
            className="text-sm font-semibold text-primary hover:underline"
          >
            {open ? "Свернуть" : "Сдать задание"}
          </button>
          {open && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (submissionText.trim() || submissionFile) submit.mutate();
              }}
              className="mt-3 flex flex-col gap-2"
            >
              <textarea
                value={submissionText}
                onChange={(e) => setSubmissionText(e.target.value)}
                placeholder="Ваш ответ…"
                rows={3}
                className="rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <FileAttachField
                attachment={submissionFile}
                onChange={setSubmissionFile}
                label="Прикрепить решение"
              />
              <button
                type="submit"
                disabled={submit.isPending}
                className="self-start rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors"
              >
                Отправить
              </button>
              {submit.isError && (
                <p role="alert" className="text-sm text-danger">
                  {apiError(submit.error, "Не удалось отправить ответ")}
                </p>
              )}
            </form>
          )}
        </div>
      )}

      {(homework.status === "SUBMITTED" || homework.status === "CHECKED") && homework.submissionText && (
        <p className="mt-3 text-sm text-foreground/70 rounded-xl bg-surface-muted p-3">
          Ваш ответ: {homework.submissionText}
        </p>
      )}

      {homework.status === "CHECKED" && (
        <div className="mt-2 text-sm rounded-xl bg-mint/10 p-3">
          <p>
            <span className="font-semibold">Оценка:</span> {homework.grade ?? "—"}
          </p>
          {homework.feedback && <p className="mt-1">{homework.feedback}</p>}
        </div>
      )}
    </div>
  );
}
