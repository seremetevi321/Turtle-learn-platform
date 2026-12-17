"use client";
import Link from "next/link";
import { Failure } from "@/components/feedback";
import { useSearchParams } from "next/navigation";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { FileAttachField } from "@/components/file-attach-field";
import { TopicsField } from "@/components/topics-field";
import { CriteriaEditor, type CriterionDraft } from "@/components/criteria-editor";
import { MockExamBuilder } from "@/components/mock-exam-builder";
import { linksApi, specialWorkApi } from "@/lib/endpoints";
import { DUE_PRESETS, toDateTimeInput } from "@/lib/dates";
import type { SpecialWorkType, ScoreScale } from "@/lib/endpoints";

export default function TeacherSpecialWorkPage() {
  const queryClient = useQueryClient();
  const { data: students } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
  });
  const [mode, setMode] = useState<"manual" | "bank" | "ready">("bank");
  const { data: works } = useQuery({
    queryKey: ["teacher-special-work"],
    queryFn: specialWorkApi.teacherList,
    enabled: mode === "manual",
  });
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
    enabled: mode === "manual",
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

  return (
    <div>
      <PageHeader
        title="Новый пробник или контрольная"
        action={
          <Link className="text-primary text-sm font-semibold" href="/teacher/special-work">
            Выданные работы →
          </Link>
        }
      />
      <div className="max-w-5xl px-4 md:px-10 pb-10">
        <div
          className="mb-4 flex gap-1 rounded-2xl bg-surface-muted p-1 sm:w-fit"
          role="tablist"
          aria-label="Как создать работу"
        >
          {(
            [
              { id: "bank", label: "Из банка" },
              { id: "ready", label: "Готовые варианты" },
              { id: "manual", label: "Своя работа" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`flex-1 min-w-0 rounded-xl px-1 sm:px-4 py-2 text-xs sm:text-sm font-semibold transition-colors sm:flex-none ${
                mode === m.id ? "bg-surface text-primary shadow-sm" : "text-text-muted hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode !== "manual" ? (
          <MockExamBuilder
            ready={mode === "ready"}
            onSaved={() => setMode("ready")}
            students={(students ?? []).filter((s) => s.status === "ACTIVE")}
          />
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
              {students
                ?.filter((s) => s.status === "ACTIVE")
                .map((s) => (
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

            <details className="disclosure sm:col-span-2 lg:col-span-3">
              <summary>Темы и критерии оценки</summary>
              <TopicsField topics={topics} onChange={setTopics} suggestions={topicSuggestions} />

              <CriteriaEditor
                criteria={criteria}
                onChange={setCriteria}
                templateAvailable={(template?.length ?? 0) > 0}
                onUseTemplate={() => setCriteria(template ?? [])}
              />
            </details>

            <button
              type="submit"
              disabled={!title.trim() || !linkId || create.isPending}
              className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60 transition-colors sm:col-span-2 lg:col-span-3 sm:w-fit"
            >
              Назначить работу
            </button>
            <Failure error={create.error} />
            {create.isSuccess && <p role="status">Работа назначена</p>}
          </form>
        )}
      </div>
    </div>
  );
}
