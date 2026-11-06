"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Paperclip, Trophy } from "lucide-react";
import { workMaxScore } from "@/lib/endpoints";
import type { MockExamResult } from "@/lib/endpoints";
import { resolveFileUrl } from "@/lib/uploads";

type Row = MockExamResult & {
  number: number;
  max: number;
  percent: number | null;
  delta: { value: number; unit: "балл" | "%" } | null;
  best: boolean;
};

/** Номер задания из названия критерия: «Задание 13» → 13, иначе порядковый */
function taskLabel(title: string, index: number) {
  return title.match(/\d+/)?.[0] ?? String(index + 1);
}

function pluralPoints(n: number) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return "баллов";
  if (last === 1) return "балл";
  if (last >= 2 && last <= 4) return "балла";
  return "баллов";
}

/**
 * Нумерация, прирост и лучший результат считаются отдельно по каждому
 * предмету: пробник ОГЭ и пробник ЕГЭ — разные линии прогресса.
 */
function buildRows(data: MockExamResult[]): Row[] {
  const bySubject = new Map<string, MockExamResult[]>();
  for (const work of data) {
    const key = work.subject?.trim() || "";
    bySubject.set(key, [...(bySubject.get(key) ?? []), work]);
  }

  const rows: Row[] = [];
  for (const works of bySubject.values()) {
    const sorted = [...works].sort(
      (a, b) =>
        +new Date(a.submittedAt ?? a.checkedAt) -
        +new Date(b.submittedAt ?? b.checkedAt),
    );
    const subjectRows = sorted.map((work, i): Row => {
      const max = workMaxScore(work);
      const percent =
        work.score === null ? null : Math.round((work.score / max) * 100);
      const prev = sorted[i - 1];
      let delta: Row["delta"] = null;
      if (prev && prev.score !== null && work.score !== null) {
        const prevMax = workMaxScore(prev);
        // Одинаковый максимум — сравниваем в баллах, иначе честнее в процентах
        delta =
          prevMax === max
            ? { value: work.score - prev.score, unit: "балл" }
            : {
                value:
                  (percent ?? 0) - Math.round((prev.score / prevMax) * 100),
                unit: "%",
              };
      }
      return { ...work, number: i + 1, max, percent, delta, best: false };
    });
    const scored = subjectRows.filter((r) => r.percent !== null);
    if (scored.length > 1) {
      const top = scored.reduce((a, b) =>
        (b.percent ?? 0) >= (a.percent ?? 0) ? b : a,
      );
      top.best = true;
    }
    rows.push(...subjectRows);
  }
  // В списке — сначала свежие
  return rows.sort(
    (a, b) =>
      +new Date(b.submittedAt ?? b.checkedAt) -
      +new Date(a.submittedAt ?? a.checkedAt),
  );
}

function toneFor(percent: number | null) {
  if (percent === null) return "var(--ink-500)";
  if (percent >= 70) return "var(--pen-green)";
  if (percent >= 45) return "var(--marker-yellow)";
  return "var(--pen-red)";
}

export function MockExamList({ data }: { data: MockExamResult[] }) {
  const rows = useMemo(() => buildRows(data), [data]);
  const subjects = useMemo(
    () => [...new Set(rows.map((r) => r.subject?.trim() || ""))],
    [rows],
  );
  const [subject, setSubject] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const visible =
    subject === null
      ? rows
      : rows.filter((r) => (r.subject?.trim() || "") === subject);

  return (
    <section className="sheet p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold">Мои пробники</h3>
          <p className="mt-1 text-xs text-text-muted">
            Каждый проверенный пробник — с баллами по заданиям. Нажмите на
            строку, чтобы открыть разбор.
          </p>
        </div>
        {subjects.length > 1 && (
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Предмет"
          >
            {[null, ...subjects].map((s) => (
              <button
                key={s ?? "__all"}
                type="button"
                onClick={() => setSubject(s)}
                aria-pressed={subject === s}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  subject === s
                    ? "bg-primary text-white"
                    : "bg-surface-muted text-text-muted hover:text-foreground"
                }`}
              >
                {s === null ? "Все" : s || "Без предмета"}
              </button>
            ))}
          </div>
        )}
      </div>

      <ol className="mt-4 divide-y divide-border-subtle border-y border-border-subtle">
        {visible.map((row) => (
          <MockExamRow
            key={row.id}
            row={row}
            showSubject={subjects.length > 1 && subject === null}
            expanded={open === row.id}
            onToggle={() => setOpen(open === row.id ? null : row.id)}
          />
        ))}
      </ol>
    </section>
  );
}

function MockExamRow({
  row,
  showSubject,
  expanded,
  onToggle,
}: {
  row: Row;
  showSubject: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const date = new Date(row.submittedAt ?? row.checkedAt).toLocaleDateString(
    "ru-RU",
    {
      day: "numeric",
      month: "long",
      year:
        new Date(row.submittedAt ?? row.checkedAt).getFullYear() !==
        new Date().getFullYear()
          ? "numeric"
          : undefined,
    },
  );
  const tone = toneFor(row.percent);
  const criteria = row.criteria ?? [];
  const hasDetails =
    criteria.length > 0 ||
    !!row.description ||
    !!row.feedback ||
    (row.attachments?.length ?? 0) > 0;

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        disabled={!hasDetails}
        className="group grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 py-4 text-left disabled:cursor-default"
      >
        {/* Номер пробника — как штамп на бланке */}
        <span
          className="grid h-10 w-10 place-items-center rounded-full border-2 font-display text-base font-extrabold tabular-nums sm:h-12 sm:w-12 sm:text-lg"
          style={{ borderColor: "var(--pen-blue)", color: "var(--pen-blue)" }}
          aria-label={`Пробник номер ${row.number}`}
        >
          <span>
            <span className="text-[0.7em] font-bold opacity-70">№</span>
            {row.number}
          </span>
        </span>

        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold leading-snug break-words">{row.title}</span>
            {row.best && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--marker-yellow)]/30 px-2 py-0.5 text-[11px] font-bold text-warning">
                <Trophy size={11} /> лучший
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-xs text-text-muted">
            {date}
            {showSubject && row.subject ? `, ${row.subject}` : ""}
          </span>
        </span>

        <span className="flex items-center gap-3">
          <span className="text-right">
            <span className="block font-display text-xl font-extrabold leading-none tabular-nums">
              {row.score ?? "—"}
              <span className="text-sm font-semibold text-text-muted">
                /{row.max}
              </span>
            </span>
            {row.delta && row.delta.value !== 0 ? (
              <span
                className="mt-1 block text-xs font-bold tabular-nums"
                style={{
                  color:
                    row.delta.value > 0 ? "var(--pen-green)" : "var(--pen-red)",
                }}
              >
                {row.delta.value > 0 ? "▲ +" : "▼ −"}
                {Math.abs(row.delta.value)}
                {row.delta.unit === "%"
                  ? "%"
                  : ` ${pluralPoints(row.delta.value)}`}
              </span>
            ) : (
              <span className="mt-1 block text-xs text-text-muted">
                {row.delta ? "без изменений" : "первый"}
              </span>
            )}
          </span>
          <ChevronDown
            size={16}
            className={`shrink-0 text-text-muted transition-transform ${expanded ? "rotate-180" : ""} ${
              hasDetails ? "" : "invisible"
            }`}
          />
        </span>

        {/* Полоса результата во всю ширину под строкой */}
        <span className="col-span-3 flex items-center gap-3 pl-14 sm:pl-16">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
            <span
              className="block h-full rounded-full"
              style={{ width: `${row.percent ?? 0}%`, background: tone }}
            />
          </span>
          <span className="w-10 text-right text-xs font-semibold tabular-nums text-text-muted">
            {row.percent ?? "—"}%
          </span>
        </span>
      </button>

      {expanded && (
        <div className="space-y-4 pb-5 sm:pl-16">
          {criteria.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-text-muted">
                Баллы по заданиям
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {criteria.map((c, i) => {
                  const ratio =
                    c.awardedPoints === null
                      ? null
                      : c.awardedPoints / (c.maxPoints || 1);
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
                      title={`${c.title}: ${c.awardedPoints ?? "—"} из ${c.maxPoints}`}
                      className="flex w-11 flex-col items-center rounded-lg py-1.5"
                      style={{ background: bg }}
                    >
                      <span className="text-[10px] font-semibold text-text-muted">
                        {taskLabel(c.title, i)}
                      </span>
                      <span className="font-display text-sm font-bold tabular-nums">
                        {c.awardedPoints ?? "—"}
                        {c.maxPoints > 1 && (
                          <span className="text-[10px] font-semibold text-text-muted">
                            /{c.maxPoints}
                          </span>
                        )}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {row.description && (
            <div>
              <p className="text-xs font-semibold text-text-muted">Задание</p>
              <p className="mt-1 whitespace-pre-line text-sm">
                {row.description}
              </p>
            </div>
          )}

          {(row.attachments?.length ?? 0) > 0 && (
            <div className="flex flex-wrap gap-3">
              {row.attachments!.map((url, i) => (
                <a
                  key={url}
                  href={resolveFileUrl(url)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <Paperclip size={12} /> Вариант
                  {row.attachments!.length > 1 ? ` ${i + 1}` : ""}
                </a>
              ))}
            </div>
          )}

          {row.feedback && (
            <div className="rounded-xl bg-[var(--pen-blue)]/8 px-4 py-3">
              <p className="text-xs font-semibold text-primary">
                Комментарий преподавателя
              </p>
              <p className="mt-1 whitespace-pre-line text-sm">{row.feedback}</p>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
