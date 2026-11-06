"use client";

import { useQuery } from "@tanstack/react-query";
import { bankApi, type ExamDef } from "@/lib/bank";

export function useExams() {
  return useQuery({ queryKey: ["bank-exams"], queryFn: bankApi.exams, staleTime: Infinity });
}

/** Переключатель экзамена: ЕГЭ профиль / база / ОГЭ / информатика */
export function ExamSelect({
  exams,
  value,
  onChange,
}: {
  exams: ExamDef[];
  value: string;
  onChange: (code: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Экзамен">
      {exams.map((exam) => (
        <button
          key={exam.code}
          type="button"
          onClick={() => onChange(exam.code)}
          aria-pressed={value === exam.code}
          className={`rounded-xl px-3 py-1.5 text-sm font-semibold transition-colors ${
            value === exam.code
              ? "bg-primary text-white"
              : "bg-surface-muted text-text-muted hover:text-foreground"
          }`}
        >
          {exam.title}
        </button>
      ))}
    </div>
  );
}

/** Квадратик номера задания — как клетка бланка */
export function NumberCell({
  number,
  active,
  onClick,
  children,
  title,
  label,
}: {
  number: number;
  label?: string;
  active?: boolean;
  onClick?: () => void;
  children?: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`flex min-w-[3.25rem] flex-col items-center rounded-xl border-2 px-2 py-1.5 transition-colors ${
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border-subtle hover:border-primary/40"
      }`}
    >
      <span className="font-display text-base font-extrabold tabular-nums">{label ?? `№${number}`}</span>
      {children}
    </button>
  );
}
