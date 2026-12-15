"use client";

import { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

type Part = { kind: "text"; value: string } | { kind: "math"; value: string; display: boolean };

/**
 * Разбор текста на обычные куски и формулы: $…$ — в строке, $$…$$ —
 * отдельной строкой. «\$» — просто знак доллара.
 */
export function splitMath(source: string): Part[] {
  const parts: Part[] = [];
  const re = /\$\$([\s\S]+?)\$\$|(?<!\\)\$([^$\n]+?)(?<!\\)\$/g;
  let last = 0;
  for (const match of source.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ kind: "text", value: source.slice(last, index) });
    parts.push(
      match[1] !== undefined
        ? { kind: "math", value: match[1], display: true }
        : { kind: "math", value: match[2], display: false },
    );
    last = index + match[0].length;
  }
  if (last < source.length) parts.push({ kind: "text", value: source.slice(last) });
  return parts.map((p) => (p.kind === "text" ? { ...p, value: p.value.replace(/\\\$/g, "$") } : p));
}

/** Текст условия с формулами в LaTeX */
export function MathText({ text, className = "" }: { text: string; className?: string }) {
  const parts = useMemo(() => splitMath(text), [text]);
  return (
    <div className={`min-w-0 max-w-full overflow-x-auto break-words whitespace-pre-line leading-relaxed ${className}`}>
      {parts.map((part, i) =>
        part.kind === "text" ? (
          <span key={i}>{part.value}</span>
        ) : (
          <span
            key={i}
            className={part.display ? "my-2 block overflow-x-auto" : ""}
            // KaTeX сам экранирует ввод; trust по умолчанию выключен —
            // \href и \url из условия не превратятся в ссылки
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(part.value, {
                displayMode: part.display,
                throwOnError: false,
                trust: false,
                maxSize: 20,
                maxExpand: 500,
                output: "html",
              }),
            }}
          />
        ),
      )}
    </div>
  );
}
