"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { TurtleEmpty } from "@/components/turtle";
import { FileAttachField } from "@/components/file-attach-field";
import { CriteriaCells } from "@/components/criteria-cells";
import { specialWorkApi, workMaxScore } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";
import type { SpecialWork, SpecialWorkType } from "@/lib/endpoints";

const TYPE_LABELS: Record<SpecialWorkType, string> = {
  MOCK_EXAM: "Пробник",
  TEST: "Контрольная работа",
  QUIZ: "Проверочная",
};

export default function StudentSpecialWorkPage() {
  const { data: works, isLoading } = useQuery({
    queryKey: ["student-special-work"],
    queryFn: specialWorkApi.studentList,
  });

  const sorted = works
    ? [...works].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    : [];

  return (
    <div>
      <PageHeader
        title="Спецработы"
        subtitle="Пробники, контрольные и проверочные — здесь же видны ваши баллы."
      />

      <div className="px-6 md:px-10 pb-10 space-y-3">
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
        {sorted.map((work) => (
          <WorkRow key={work.id} work={work} />
        ))}
        {sorted.length === 0 && !isLoading && (
          <TurtleEmpty
            pose="read"
            title="Спецработ пока нет"
            hint="Здесь появятся пробники, контрольные и проверочные с баллами."
          />
        )}
      </div>
    </div>
  );
}

function WorkRow({ work }: { work: SpecialWork }) {
  const queryClient = useQueryClient();
  const [submissionText, setSubmissionText] = useState("");
  const [submissionFile, setSubmissionFile] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [open, setOpen] = useState(false);
  const max = workMaxScore(work);
  const byCriteria = (work.criteria?.length ?? 0) > 0;

  const submit = useMutation({
    mutationFn: () =>
      specialWorkApi.submit(work.id, {
        submissionText,
        submissionFiles: submissionFile ? [submissionFile.url] : undefined,
      }),
    onSuccess: () => {
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["student-special-work"] });
    },
  });

  const statusMap: Record<
    string,
    { label: string; className: string; accent: string }
  > = {
    ASSIGNED: {
      label: "Нужно решить",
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
  const status = statusMap[work.status];

  return (
    <div
      className="sheet marked lift p-4"
      style={{ "--marker-accent": status.accent } as React.CSSProperties}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            {TYPE_LABELS[work.type]}
            {work.subject && ` · ${work.subject}`}
          </p>
          <p className="font-medium truncate">{work.title}</p>
          <p className="text-sm text-text-muted">{work.teacher?.fullName}</p>
          {work.topics?.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {work.topics.map((topic) => (
                <span
                  key={topic}
                  className="rounded-md bg-surface-muted px-2 py-0.5 text-xs text-text-muted"
                >
                  {topic}
                </span>
              ))}
            </div>
          )}
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${status.className}`}
        >
          {status.label}
        </span>
      </div>

      {work.attachments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {work.attachments.map((url) => (
            <a
              key={url}
              href={resolveFileUrl(url)}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-medium text-primary hover:underline"
            >
              📎 Материал к работе
            </a>
          ))}
        </div>
      )}

      {work.training &&
        (work.status === "ASSIGNED" || work.status === "OVERDUE") && (
          <Link
            href={`/student/trainings/${work.training.id}`}
            className="mt-3 inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark"
          >
            Решить пробник на сайте
          </Link>
        )}

      {!work.training && work.status === "ASSIGNED" && (
        <div className="mt-3">
          <button
            onClick={() => setOpen((v) => !v)}
            className="text-sm font-semibold text-primary hover:underline"
          >
            {open ? "Свернуть" : "Отправить решение"}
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
                placeholder="Ваше решение или комментарий…"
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
            </form>
          )}
        </div>
      )}

      {work.status === "CHECKED" && (
        /* Балл — то, ради чего ученик сюда заходит, поэтому он крупный,
           а не строкой мелким шрифтом. Под ним — разбор по критериям:
           видно не «78», а где именно потерян балл. */
        <div className="tile mt-3 bg-[var(--pen-blue)]/8 p-4">
          <div className="flex items-center gap-4">
            <p className="font-display text-[2.3rem] font-extrabold leading-none text-primary">
              {work.score}
              <span className="text-[1.1rem] font-bold text-text-muted">
                /{max}
              </span>
            </p>
            {work.feedback && (
              <p className="min-w-0 text-sm text-foreground/75">
                {work.feedback}
              </p>
            )}
          </div>

          {work.training && (
            <Link
              href={`/student/trainings/${work.training.id}`}
              className="mt-3 inline-flex text-sm font-semibold text-primary hover:underline"
            >
              Разбор: ответы и решения
            </Link>
          )}

          {work.training && byCriteria && (
            <div className="mt-3">
              <CriteriaCells criteria={work.criteria} />
            </div>
          )}
          {!work.training && byCriteria && (
            <ul className="mt-4 space-y-2 border-t border-border-subtle pt-3">
              {work.criteria.map((criterion, i) => {
                const full = criterion.awardedPoints === criterion.maxPoints;
                const zero = criterion.awardedPoints === 0;
                return (
                  <li key={criterion.id}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0">
                        <span className="font-display font-bold text-text-muted">
                          К{i + 1}.{" "}
                        </span>
                        {criterion.title}
                      </span>
                      <span
                        className={`shrink-0 font-display font-bold ${
                          full
                            ? "text-mint"
                            : zero
                              ? "text-danger"
                              : "text-warning"
                        }`}
                      >
                        {criterion.awardedPoints}/{criterion.maxPoints}
                      </span>
                    </div>
                    {criterion.comment && (
                      <p className="mt-0.5 text-xs text-text-muted">
                        {criterion.comment}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
