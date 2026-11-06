"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { TurtleEmpty } from "@/components/turtle";
import { NumberAccuracy } from "@/components/number-accuracy";
import { useExams } from "@/components/exam-select";
import { trainingsApi, type Training } from "@/lib/bank";

function dateLabel(iso: string) {
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

export default function StudentTrainingsPage() {
  const { data: trainings, isLoading } = useQuery({
    queryKey: ["student-trainings"],
    queryFn: trainingsApi.studentList,
  });
  const { data: stats } = useQuery({
    queryKey: ["student-training-stats"],
    queryFn: trainingsApi.studentStats,
  });
  const { data: exams } = useExams();

  const todo = trainings?.filter((t) => t.status === "ASSIGNED") ?? [];
  const done = trainings?.filter((t) => t.status === "SUBMITTED") ?? [];
  const examsWithStats = (exams ?? []).filter((e) => stats?.some((s) => s.examCode === e.code));

  return (
    <div>
      <PageHeader
        title="Тренировки"
        subtitle="Задания в формате экзамена. Вписываете ответ — после сдачи сразу видно, что верно, и разбор ошибок."
      />

      <div className="space-y-6 px-6 pb-10 md:px-10">
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}

        {todo.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-lg font-bold">Нужно решить</h2>
            {todo.map((t) => (
              <TrainingLink key={t.id} training={t} />
            ))}
          </section>
        )}

        {examsWithStats.length > 0 && (
          <section className="sheet space-y-4 p-5">
            <div>
              <h2 className="font-display font-semibold">Точность по номерам</h2>
              <p className="mt-1 text-xs text-text-muted">
                Доля верных ответов по всем тренировкам. Красные клетки — что стоит повторить.
              </p>
            </div>
            {examsWithStats.map((exam) => (
              <div key={exam.code}>
                {examsWithStats.length > 1 && <p className="mb-1.5 text-xs font-semibold">{exam.title}</p>}
                <NumberAccuracy exam={exam} stats={stats!.filter((s) => s.examCode === exam.code)} />
              </div>
            ))}
          </section>
        )}

        {done.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-lg font-bold">Решённые</h2>
            {done.map((t) => (
              <TrainingLink key={t.id} training={t} />
            ))}
          </section>
        )}

        {trainings?.length === 0 && (
          <TurtleEmpty
            pose="read"
            title="Тренировок пока нет"
            hint="Когда преподаватель выдаст задания, они появятся здесь."
          />
        )}
      </div>
    </div>
  );
}

function TrainingLink({ training }: { training: Training }) {
  const total = training._count?.items ?? 0;
  const answered = training.items?.filter((i) => i.answer?.trim()).length ?? 0;
  const submitted = training.status === "SUBMITTED";
  const percent = submitted ? Math.round(((training.score ?? 0) / (training.maxScore || 1)) * 100) : null;
  const overdue = !submitted && training.dueAt && new Date(training.dueAt) < new Date();

  return (
    <Link
      href={`/student/trainings/${training.id}`}
      className={`sheet lift flex flex-wrap items-center gap-4 p-4 ${submitted ? "" : "marked"}`}
      style={submitted ? undefined : ({ "--marker-accent": "var(--pen-blue)" } as React.CSSProperties)}
    >
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{training.title}</p>
        <p className={`text-xs ${overdue ? "text-danger" : "text-text-muted"}`}>
          {training.teacher?.fullName}, {submitted && training.submittedAt ? `сдано ${dateLabel(training.submittedAt)}` : training.dueAt ? `до ${dateLabel(training.dueAt)}` : `выдано ${dateLabel(training.createdAt)}`}
        </p>
      </div>
      {submitted ? (
        <span className="text-right">
          <span className="block font-display text-xl font-extrabold tabular-nums">
            {training.score}
            <span className="text-sm text-text-muted">/{training.maxScore}</span>
          </span>
          <span className="text-xs font-semibold text-text-muted">{percent}%</span>
        </span>
      ) : (
        <span className="w-32">
          <span className="flex justify-between text-xs text-text-muted">
            <span>Решено</span>
            <span className="tabular-nums">
              {answered}/{total}
            </span>
          </span>
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-sunken">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${total ? (answered / total) * 100 : 0}%` }}
            />
          </span>
        </span>
      )}
    </Link>
  );
}
