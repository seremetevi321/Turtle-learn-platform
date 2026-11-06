"use client";

import { useState } from "react";

/** Длинный текст свёрнут до нескольких строк; «Читать полностью» раскрывает */
export function ExpandableText({ text, lines = 5 }: { text: string; lines?: number }) {
  const [open, setOpen] = useState(false);
  // Короткий текст не сворачиваем — кнопка без смысла только мешает
  const long = text.length > lines * 70 || text.split("\n").length > lines;
  return (
    <div>
      <p
        className="whitespace-pre-line text-[0.95rem] leading-relaxed text-foreground/80"
        style={!open && long ? { display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", overflow: "hidden" } : undefined}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="mt-1.5 text-sm font-semibold text-primary hover:underline"
        >
          {open ? "Свернуть" : "Читать полностью"}
        </button>
      )}
    </div>
  );
}
