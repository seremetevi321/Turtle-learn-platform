"use client";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Retry } from "@/components/feedback";
import { trainingsApi, type Training } from "@/lib/bank";
export default function Page() {
  const [student, setStudent] = useState("");
  const link = useSearchParams().get("link") ?? "";
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["teacher-trainings", link],
    queryFn: () => trainingsApi.teacherList(link || undefined),
  });
  const filtered = data?.filter((t) =>
    [t.title, t.student?.fullName].join(" ").toLowerCase().includes(student.trim().toLowerCase()),
  );
  return (
    <>
      <PageHeader
        title="Тренировки"
        action={
          <Link className="quick-action" href="/teacher/trainings/new">
            + Новая тренировка
          </Link>
        }
      />
      <div className="px-4 md:px-10 pb-10 space-y-3">
        {link && (
          <Link className="text-primary" href="/teacher/trainings">
            Все ученики
          </Link>
        )}
        {isLoading && <p role="status">Загружаем…</p>}
        {isError && <Retry retry={refetch} />}
        {!!data?.length && (
          <input
            className="sheet p-3 w-full"
            type="search"
            placeholder="Ученик или название"
            aria-label="Найти тренировку"
            value={student}
            onChange={(e) => setStudent(e.target.value)}
          />
        )}
        {filtered?.map((t) => (
          <div key={t.id} id={"work-" + t.id}>
            <TrainingRow training={t} />
          </div>
        ))}
        {filtered?.length === 0 && (
          <p className="sheet p-6 text-sm text-text-muted">
            {student ? "Нет совпадений" : "Здесь появятся выданные тренировки и результаты учеников."}
          </p>
        )}
      </div>
    </>
  );
}
function TrainingRow({ training }: { training: Training }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(useSearchParams().get("focus") === training.id);
  const { data: detail } = useQuery({
    queryKey: ["teacher-training", training.id],
    queryFn: () => trainingsApi.teacherGet(training.id),
    enabled: open,
  });
  const remove = useMutation({
    mutationFn: () => trainingsApi.remove(training.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["teacher-trainings"] }),
  });
  const submitted = training.status === "SUBMITTED";
  const percent = submitted ? Math.round(((training.score ?? 0) / (training.maxScore || 1)) * 100) : null;

  return (
    <div className="sheet">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <ChevronDown
            size={16}
            className={`shrink-0 text-text-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{training.title}</span>
            <span className="block text-xs text-text-muted">
              {training.student?.fullName},{" "}
              {new Date(training.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })},{" "}
              {training._count?.items ?? 0} заданий
            </span>
          </span>
        </button>
        {submitted ? (
          <span className="font-display text-lg font-extrabold tabular-nums">
            {training.score}
            <span className="text-sm text-text-muted">/{training.maxScore}</span>
            <span className="ml-2 text-xs font-semibold text-text-muted">{percent}%</span>
          </span>
        ) : (
          <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-text-muted">
            решает
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            if (window.confirm("Удалить тренировку вместе с ответами ученика?")) remove.mutate();
          }}
          aria-label="Удалить тренировку"
          className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {open && (
        <div className="border-t border-border-subtle px-4 py-3">
          {!detail ? (
            <p className="text-sm text-text-muted">Загружаем…</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-text-muted">
                <tr>
                  <th className="py-1 pr-3 font-semibold">№</th>
                  <th className="py-1 pr-3 font-semibold">Ответ ученика</th>
                  <th className="py-1 pr-3 font-semibold">Верный</th>
                  <th className="py-1 font-semibold" />
                </tr>
              </thead>
              <tbody>
                {detail.items.map((item) => (
                  <tr key={item.id} className="border-t border-border-subtle">
                    <td className="py-1.5 pr-3 font-semibold tabular-nums">{item.number}</td>
                    <td className="py-1.5 pr-3">
                      {item.answer ?? <span className="text-text-muted">—</span>}
                    </td>
                    <td className="py-1.5 pr-3 text-text-muted">
                      {item.task.answer.split("|").join(" или ")}
                    </td>
                    <td className="py-1.5">
                      {item.isCorrect === true && (
                        <Check size={16} className="text-mint" aria-label="верно" />
                      )}
                      {item.isCorrect === false && (
                        <X size={16} className="text-danger" aria-label="неверно" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
