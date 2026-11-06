import type { WorkCriterion } from "@/lib/endpoints";

/**
 * Баллы по заданиям клетками, как в бланке: зелёная — полный балл,
 * жёлтая — частично, красная — ноль. Для пробника из 13–19 заданий это
 * читается быстрее, чем столбик «К1. Задание 1 — 1/1».
 */
export function CriteriaCells({ criteria }: { criteria: WorkCriterion[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {criteria.map((c, i) => {
        const awarded = c.awardedPoints;
        const ratio = awarded === null || awarded === undefined ? null : awarded / (c.maxPoints || 1);
        const bg =
          ratio === null
            ? "var(--surface-muted)"
            : ratio >= 1
              ? "color-mix(in srgb, var(--pen-green) 18%, transparent)"
              : ratio > 0
                ? "color-mix(in srgb, var(--marker-yellow) 35%, transparent)"
                : "color-mix(in srgb, var(--pen-red) 14%, transparent)";
        return (
          <span
            key={c.id}
            title={`${c.title}: ${awarded ?? "—"} из ${c.maxPoints}`}
            className="flex w-11 flex-col items-center rounded-lg py-1.5"
            style={{ background: bg }}
          >
            <span className="text-[10px] font-semibold text-text-muted">
              {c.title.match(/\d+/)?.[0] ?? i + 1}
            </span>
            <span className="font-display text-sm font-bold tabular-nums">
              {awarded ?? "—"}
              {c.maxPoints > 1 && <span className="text-[10px] font-semibold text-text-muted">/{c.maxPoints}</span>}
            </span>
          </span>
        );
      })}
    </div>
  );
}
