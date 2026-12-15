"use client";

import { TaskDiagram } from "./task-diagram";
import type { MathDiagram } from "@/lib/bank";
import { useState } from "react";
import { Paperclip, X } from "lucide-react";
import { MathText } from "@/components/math-text";
import { resolveFileUrl } from "@/lib/uploads";

/** Условие задания: текст с формулами, картинки (по клику — крупно) и файлы */
export function TaskBody({
  condition,
  diagram,
  images,
  attachments,
}: {
  condition: string;
  diagram?: MathDiagram | null;
  images: string[];
  attachments: string[];
}) {
  const [zoom, setZoom] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {condition && <MathText text={condition} className="text-[0.95rem]" />}

      {diagram && <TaskDiagram diagram={diagram} />}

      {images.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {images.map((url) => (
            <button
              key={url}
              type="button"
              onClick={() => setZoom(url)}
              className="overflow-hidden rounded-xl border border-border-subtle bg-white"
              aria-label="Открыть рисунок крупно"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- подписанная ссылка API, не статический ресурс */}
              <img
                src={resolveFileUrl(url)}
                alt="Рисунок к заданию"
                className="max-h-72 max-w-full object-contain"
              />
            </button>
          ))}
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map((url, i) => (
            <a
              key={url}
              href={resolveFileUrl(url)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-surface-muted px-3 py-1.5 text-sm font-medium text-primary hover:underline"
            >
              <Paperclip size={14} />
              Файл к заданию{attachments.length > 1 ? ` ${i + 1}` : ""}
            </a>
          ))}
        </div>
      )}

      {zoom && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Рисунок к заданию"
          onClick={() => setZoom(null)}
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
        >
          <button
            type="button"
            onClick={() => setZoom(null)}
            aria-label="Закрыть"
            className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-black"
          >
            <X size={18} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element -- подписанная ссылка API */}
          <img
            src={resolveFileUrl(zoom)}
            alt="Рисунок к заданию"
            className="max-h-full max-w-full rounded-xl bg-white object-contain"
          />
        </div>
      )}
    </div>
  );
}
