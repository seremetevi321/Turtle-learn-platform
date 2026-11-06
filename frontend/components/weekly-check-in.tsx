"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { checkInsApi } from "@/lib/admin";

function weekLabel(startIso: string, endIso: string) {
  const end = new Date(new Date(endIso).getTime() - 1);
  const f = (d: Date) => d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  return `${f(new Date(startIso))} – ${f(end)}`;
}

/**
 * Еженедельный вопрос ученику: сколько было занятий и как они прошли.
 * Ответ уходит руководителю; преподаватель его не видит.
 */
export function WeeklyCheckIn() {
  const { data: pending } = useQuery({ queryKey: ["check-ins-pending"], queryFn: checkInsApi.pending });
  if (!pending?.length) return null;
  return (
    <div className="space-y-3">
      {pending.map((p) => (
        <CheckInCard key={p.linkId} item={p} />
      ))}
    </div>
  );
}

function CheckInCard({
  item,
}: {
  item: { linkId: string; teacherName: string; weekStart: string; weekEnd: string };
}) {
  const queryClient = useQueryClient();
  // Без значения по умолчанию: подсказанная цифра искажала бы ответ
  const [count, setCount] = useState<number | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const submit = useMutation({
    mutationFn: () =>
      checkInsApi.submit({
        linkId: item.linkId,
        weekStart: item.weekStart,
        reportedLessons: count ?? 0,
        rating: rating ?? undefined,
        comment: comment.trim() || undefined,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["check-ins-pending"] }),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit.mutate();
      }}
      className="sheet marked space-y-3 p-5"
      style={{ "--marker-accent": "var(--pen-blue)" } as React.CSSProperties}
    >
      <div>
        <p className="font-display font-semibold">Как прошла неделя? Преподаватель: {item.teacherName}</p>
        <p className="text-xs text-text-muted">{weekLabel(item.weekStart, item.weekEnd)}. Ответ увидит только администрация школы.</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <span className="text-sm">Сколько было занятий</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Сколько было занятий">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={count === n}
                onClick={() => setCount(n)}
                className={`h-9 min-w-9 rounded-lg px-2 font-display font-bold tabular-nums transition-colors ${
                  count === n ? "bg-primary text-white" : "bg-surface-muted hover:text-primary"
                }`}
              >
                {n === 6 ? "6+" : n}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Оценка занятий">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} из 5`}
              onClick={() => setRating(rating === n ? null : n)}
              className="p-0.5"
            >
              <Star
                size={22}
                className={rating !== null && n <= rating ? "fill-[var(--marker-yellow)] text-[var(--marker-yellow)]" : "text-text-muted"}
              />
            </button>
          ))}
        </div>
      </div>
      <input
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={500}
        placeholder="Комментарий (необязательно)"
        className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
      />
      <button
        type="submit"
        disabled={submit.isPending || count === null}
        className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
      >
        Отправить
      </button>
    </form>
  );
}
