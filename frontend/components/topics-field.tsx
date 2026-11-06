"use client";

import { useState } from "react";
import { X } from "lucide-react";

/**
 * Темы задания — то, по чему потом считаются пробелы в успеваемости.
 * Ввод чипами, а не строкой через запятую: тему нужно сравнивать с темой
 * из другой работы по точному совпадению, а свободный текст этого не даёт.
 */
export function TopicsField({
  topics,
  onChange,
  /** Темы, которые уже встречались у этого преподавателя — для быстрого выбора */
  suggestions = [],
  label = "Темы",
}: {
  topics: string[];
  onChange: (next: string[]) => void;
  suggestions?: string[];
  label?: string;
}) {
  const [draft, setDraft] = useState("");

  function add(value: string) {
    const topic = value.trim();
    if (topic && !topics.includes(topic)) onChange([...topics, topic]);
    setDraft("");
  }

  const unused = suggestions.filter((s) => !topics.includes(s)).slice(0, 8);

  return (
    <div>
      <span className="text-sm font-medium text-foreground/80">{label}</span>

      {topics.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {topics.map((topic) => (
            <span
              key={topic}
              className="flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary"
            >
              {topic}
              <button
                type="button"
                onClick={() => onChange(topics.filter((t) => t !== topic))}
                aria-label={`Убрать тему ${topic}`}
                className="hover:text-primary-dark"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add(draft);
          }
        }}
        onBlur={() => add(draft)}
        placeholder="Например: производная. Enter — добавить"
        className="mt-2 w-full rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
      />

      {unused.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {unused.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => add(topic)}
              className="rounded-lg bg-surface-muted px-2.5 py-1 text-xs font-medium text-text-muted transition-colors hover:text-primary"
            >
              + {topic}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
