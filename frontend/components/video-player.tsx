"use client";

import { ExternalLink } from "lucide-react";
import { resolveFileUrl } from "@/lib/uploads";
import { parseVideo } from "@/lib/video";

/** Плеер для разбора: файл, встраиваемый плеер хостинга или просто ссылка */
export function VideoPlayer({ url, title }: { url: string; title: string }) {
  const source = parseVideo(url, resolveFileUrl);

  if (source.kind === "file") {
    return (
      // preload="metadata" — не качать весь файл, пока не нажали «Пуск»
      <video
        src={source.src}
        controls
        preload="metadata"
        className="aspect-video w-full rounded-xl bg-[var(--ink-900)]"
      />
    );
  }

  if (source.kind === "embed") {
    return (
      <iframe
        src={source.src}
        title={title}
        loading="lazy"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock"
        allowFullScreen
        className="aspect-video w-full rounded-xl border-0 bg-[var(--ink-900)]"
      />
    );
  }

  return (
    <a
      href={source.href}
      target="_blank"
      rel="noreferrer"
      className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl bg-surface-muted text-sm font-medium text-primary hover:underline"
    >
      <ExternalLink size={22} />
      Открыть видео
    </a>
  );
}
