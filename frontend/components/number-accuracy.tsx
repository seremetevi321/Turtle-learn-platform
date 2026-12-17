import type { ExamDef, NumberStat } from "@/lib/bank";

function tone(ratio: number) {
  if (ratio >= 0.8) return "color-mix(in srgb, var(--pen-green) 22%, transparent)";
  if (ratio >= 0.5) return "color-mix(in srgb, var(--marker-yellow) 38%, transparent)";
  return "color-mix(in srgb, var(--pen-red) 16%, transparent)";
}

/**
 * Точность по номерам: клетка на каждый номер экзамена, цвет — доля верных.
 * Номера, которые ещё не решали, — пустые клетки: их тоже видно.
 */
export function NumberAccuracy({
  exam,
  stats,
  className = "",
}: {
  exam: ExamDef;
  stats: NumberStat[];
  className?: string;
}) {
  const byNumber = new Map(stats.map((s) => [s.number, s]));
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {exam.numbers.map((n) => {
        const s = byNumber.get(n.number);
        const ratio = s && s.total ? s.correct / s.total : null;
        return (
          <span
            key={n.number}
            title={
              s
                ? `№${n.number}${n.topic ? `, ${n.topic}` : ""}: верно ${s.correct} из ${s.total}`
                : `№${n.number}: ещё не решал`
            }
            className="flex w-12 flex-col items-center rounded-lg py-1.5"
            style={{ background: ratio === null ? "var(--surface-muted)" : tone(ratio) }}
          >
            <span className="text-[10px] font-semibold text-text-muted">{n.number}</span>
            <span className="font-display text-sm font-bold tabular-nums">
              {s ? `${Math.round((ratio ?? 0) * 100)}%` : "—"}
            </span>
          </span>
        );
      })}
      <details className="basis-full mt-2 text-sm">
        <summary className="cursor-pointer py-2 font-semibold text-primary">По темам и номерам</summary>
        {exam.numbers.map((n) => {
          const s = byNumber.get(n.number);
          return (
            <div key={n.number} className="flex justify-between gap-3 border-b border-border-subtle py-2">
              <span>
                №{n.number} · {n.topic}
              </span>
              <b className="shrink-0">{s?.total ? `${s.correct} из ${s.total}` : "Нет попыток"}</b>
            </div>
          );
        })}
      </details>
    </div>
  );
}
