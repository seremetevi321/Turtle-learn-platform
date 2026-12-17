"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { TrainingBuilder } from "@/components/training-builder";
import { apiError } from "@/lib/bank";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { FileAttachField } from "@/components/file-attach-field";
import { TopicsField } from "@/components/topics-field";
import { homeworkApi, linksApi } from "@/lib/endpoints";
import { DUE_PRESETS, toDateTimeInput } from "@/lib/dates";

export default function TeacherHomeworkPage() {
  const queryClient = useQueryClient();
  const { data: students } = useQuery({ queryKey: ["teacher-students"], queryFn: linksApi.myStudents });
  const [bank, setBank] = useState(true);
  const { data: homework } = useQuery({
    queryKey: ["teacher-homework"],
    queryFn: homeworkApi.teacherList,
    enabled: !bank,
  });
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

  return (
    <div>
      <PageHeader
        title="Новое домашнее задание"
        action={
          <Link className="text-primary text-sm font-semibold" href="/teacher/homework">
            Выданные ДЗ →
          </Link>
        }
      />

      <div className="max-w-5xl px-4 md:px-10 pb-10">
        <div
          className="mb-4 flex w-fit gap-1 rounded-2xl bg-surface-muted p-1"
          role="group"
          aria-label="Как выдать ДЗ"
        >
          {["Из банка", "Своё задание"].map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={bank === (i === 0)}
              onClick={() => setBank(i === 0)}
              className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${bank === (i === 0) ? "bg-surface text-primary shadow-sm" : "text-text-muted hover:text-foreground"}`}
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
                disabled={!title.trim() || !linkId || createHomework.isPending}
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
      </div>
    </div>
  );
}
