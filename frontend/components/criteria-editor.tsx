"use client";

import { Plus, X } from "lucide-react";

export interface CriterionDraft {
  title: string;
  maxPoints: number;
}

/**
 * Критерии оценивания работы — как в бланках ОГЭ/ЕГЭ: К1, К2, К3.
 *
 * Смысл не в том, чтобы разбить балл на части, а в том, чтобы ученик потом
 * увидел, где именно он балл потерял. Поэтому максимум работы — сумма
 * максимумов критериев, а не шкала: первичный балл экзамена не равен 100.
 */
export function CriteriaEditor({
  criteria,
  onChange,
  onUseTemplate,
  templateAvailable,
}: {
  criteria: CriterionDraft[];
  onChange: (next: CriterionDraft[]) => void;
  /** Подставить критерии последней работы того же типа */
  onUseTemplate?: () => void;
  templateAvailable?: boolean;
}) {
  const total = criteria.reduce((sum, c) => sum + (c.maxPoints || 0), 0);

  function update(index: number, patch: Partial<CriterionDraft>) {
    onChange(criteria.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-foreground/80">
          Критерии оценивания
        </span>
        {criteria.length > 0 && (
          <span className="text-sm text-text-muted">
            Максимум работы:{" "}
            <span className="font-display font-bold text-foreground">{total}</span>
          </span>
        )}
      </div>

      <p className="mt-0.5 text-xs text-text-muted">
        Необязательно. Если заполнить, балл сложится из пунктов, и ученик увидит,
        где потерял баллы.
      </p>

      {criteria.length > 0 && (
        <div className="mt-3 space-y-2">
          {criteria.map((criterion, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-8 shrink-0 font-display text-sm font-bold text-text-muted">
                К{i + 1}
              </span>
              <input
                value={criterion.title}
                onChange={(e) => update(i, { title: e.target.value })}
                placeholder="Например: формулировка проблемы"
                className="min-w-0 flex-1 rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <input
                type="number"
                min={1}
                max={100}
                value={criterion.maxPoints}
                onChange={(e) =>
                  update(i, { maxPoints: Math.max(1, Number(e.target.value) || 1) })
                }
                aria-label={`Максимум за критерий ${i + 1}`}
                className="w-20 shrink-0 rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <button
                type="button"
                onClick={() => onChange(criteria.filter((_, idx) => idx !== i))}
                aria-label={`Убрать критерий ${i + 1}`}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => onChange([...criteria, { title: "", maxPoints: 1 }])}
          className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          <Plus size={14} /> Добавить критерий
        </button>
        {templateAvailable && onUseTemplate && (
          <button
            type="button"
            onClick={onUseTemplate}
            className="text-sm font-medium text-text-muted hover:text-primary"
          >
            Взять из прошлой работы
          </button>
        )}
      </div>
    </div>
  );
}
