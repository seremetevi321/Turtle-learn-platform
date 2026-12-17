"use client";
import { Retry, Failure } from "@/components/feedback";
import { useSearchParams } from "next/navigation";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { FileAttachField } from "@/components/file-attach-field";
import { TopicsField } from "@/components/topics-field";
import { CriteriaEditor, type CriterionDraft } from "@/components/criteria-editor";
import { MockExamBuilder } from "@/components/mock-exam-builder";
import { CriteriaCells } from "@/components/criteria-cells";
import { linksApi, specialWorkApi, workMaxScore } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";
import { DUE_PRESETS, toDateTimeInput } from "@/lib/dates";
import type { SpecialWork, SpecialWorkType, ScoreScale } from "@/lib/endpoints";

const TYPE_LABELS: Record<SpecialWorkType, string> = {
  MOCK_EXAM: "Пробник",
  TEST: "Контрольная работа",
  QUIZ: "Проверочная",
};

export default function TeacherSpecialWorkPage() {
  const queryClient = useQueryClient();
  const { data: students } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
  });
  const {
    data: works,
    isLoading,
    isError: failed,
    refetch,
  } = useQuery({
    queryKey: ["teacher-special-work"],
    queryFn: specialWorkApi.teacherList,
  });

  const [mode, setMode] = useState<"manual" | "bank">(
    useSearchParams().get("bank") === "1" ? "bank" : "manual",
  );
  const params = useSearchParams();
  const [linkId, setLinkId] = useState(params.get("link") ?? "");
  const [type, setType] = useState<SpecialWorkType>("MOCK_EXAM");
  const [scale, setScale] = useState<ScoreScale>("POINTS_100");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [attachment, setAttachment] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [dueAt, setDueAt] = useState("");
  const [topics, setTopics] = useState<string[]>([]);
  const [criteria, setCriteria] = useState<CriterionDraft[]>([]);

  // Критерии прошлой работы того же типа — чтобы не вбивать К1–К12 заново
  const { data: template } = useQuery({
    queryKey: ["criteria-template", type],
    queryFn: () => specialWorkApi.criteriaTemplate(type),
  });

  // Темы, которые уже встречались — подсказки, чтобы не плодить «производная»
  // и «производные» как разные темы
  const topicSuggestions = [...new Set((works ?? []).flatMap((w) => w.topics ?? []))];

  const create = useMutation({
    mutationFn: () =>
      specialWorkApi.create({
        linkId,
        type,
        scale,
        title,
        subject: subject || undefined,
        attachments: attachment ? [attachment.url] : undefined,
        dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
        topics: topics.length ? topics : undefined,
        criteria: criteria.filter((c) => c.title.trim()).length
          ? criteria.filter((c) => c.title.trim())
          : undefined,
      }),
    onSuccess: () => {
      setTitle("");
      setSubject("");
      setAttachment(null);
      setDueAt("");
      setTopics([]);
      setCriteria([]);
      queryClient.invalidateQueries({ queryKey: ["teacher-special-work"] });
    },
  });

  const sorted = works ? [...works].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)) : [];

  return (
    <div>
      <PageHeader
        title="Спецработы"
        subtitle="Пробники, контрольные и проверочные — с балльной оценкой, отдельно от обычных ДЗ."
      />

      <div className="px-6 md:px-10 pb-10">
        <div
          className="mb-4 flex gap-1 rounded-2xl bg-surface-muted p-1 sm:w-fit"
          role="tablist"
          aria-label="Как создать работу"
        >
          {(
            [
              { id: "manual", label: "Своя работа" },
              { id: "bank", label: "Пробник из банка — с автопроверкой" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`flex-1 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-none ${
                mode === m.id ? "bg-surface text-primary shadow-sm" : "text-text-muted hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === "bank" ? (
          <MockExamBuilder students={(students ?? []).filter((s) => s.status === "ACTIVE")} />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (linkId && title) create.mutate();
            }}
            className="grid gap-3 sheet p-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            <select
              value={linkId}
              onChange={(e) => setLinkId(e.target.value)}
              className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="">Ученик…</option>
              {students?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.student?.fullName}
                </option>
              ))}
            </select>

            <select
              value={type}
              onChange={(e) => setType(e.target.value as SpecialWorkType)}
              className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="MOCK_EXAM">Пробник</option>
              <option value="TEST">Контрольная работа</option>
              <option value="QUIZ">Проверочная</option>
            </select>

            <select
              value={scale}
              onChange={(e) => setScale(e.target.value as ScoreScale)}
              className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="POINTS_100">Шкала 100 баллов</option>
              <option value="POINTS_5">Шкала 5 баллов</option>
            </select>

            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Название работы"
              className="sm:col-span-2 lg:col-span-1 rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Предмет (необязательно)"
              className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2">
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

            <div className="sm:col-span-2 lg:col-span-3">
              <FileAttachField attachment={attachment} onChange={setAttachment} label="Прикрепить условие" />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <TopicsField topics={topics} onChange={setTopics} suggestions={topicSuggestions} />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 border-t border-border-subtle pt-4">
              <CriteriaEditor
                criteria={criteria}
                onChange={setCriteria}
                templateAvailable={(template?.length ?? 0) > 0}
                onUseTemplate={() => setCriteria(template ?? [])}
              />
            </div>

            <button
              type="submit"
              disabled={create.isPending}
              className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors sm:col-span-2 lg:col-span-3 sm:w-fit"
            >
              Назначить работу
            </button>
            <Failure error={create.error} />
            {create.isSuccess && <p role="status">Работа назначена</p>}
          </form>
        )}

        <div className="mt-6 space-y-3">
          {failed && <Retry retry={refetch} />}
          {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
          {sorted.map((work) => (
            <div key={work.id} id={"work-" + work.id}>
              <WorkRow work={work} />
            </div>
          ))}
          {sorted.length === 0 && !failed && !isLoading && (
            <p className="text-sm text-text-muted">Пока нет назначенных спецработ.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function WorkRow({ work }: { work: SpecialWork }) {
  const queryClient = useQueryClient();
  const [score, setScore] = useState(work.score?.toString() ?? "");
  const [feedback, setFeedback] = useState(work.feedback ?? "");
  const [open, setOpen] = useState(useSearchParams().get("focus") === work.id);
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
