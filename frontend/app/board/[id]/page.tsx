"use client";

import { use, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { boardsApi } from "@/lib/board";
import { apiError } from "@/lib/bank";
import { useAuthStore } from "@/lib/store";
import { useTheme } from "@/lib/use-theme";
import type { BoardStatus } from "@/components/whiteboard-canvas";

// Excalidraw работает только в браузере. Путь к шрифтам доски задаётся до
// загрузки модуля: адреса шрифтов Excalidraw вычисляет при импорте, и без
// этого брал бы их с внешнего CDN (его запрещает политика безопасности сайта)
const WhiteboardCanvas = dynamic(
  () => {
    (window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = "/excalidraw-assets/";
    return import("@/components/whiteboard-canvas");
  },
  {
    ssr: false,
    loading: () => <p className="grid h-full place-items-center text-sm text-text-muted">Загружаем доску…</p>,
  },
);

const STATUS: Record<BoardStatus, { label: string; dot: string }> = {
  connecting: { label: "подключаемся", dot: "bg-[var(--marker-yellow)]" },
  online: { label: "на связи", dot: "bg-[var(--pen-green)]" },
  offline: { label: "нет связи, правки дойдут позже", dot: "bg-[var(--pen-red)]" },
};

/** Доска на весь экран: без меню кабинета, чтобы под рисование было всё место */
export default function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { isDark } = useTheme();
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<BoardStatus>("connecting");
  const allowed = user?.role === "TEACHER" || user?.role === "STUDENT";

  useEffect(() => {
    // persist-хранилище гидрируется асинхронно — проверяем на следующем тике
    const t = setTimeout(() => {
      if (!useAuthStore.getState().user) router.replace("/login");
    }, 0);
    return () => clearTimeout(t);
  }, [router]);

  const { data: board, error } = useQuery({
    queryKey: ["board", id],
    queryFn: () => boardsApi.get(id),
    enabled: allowed,
  });

  if (!allowed) return null;
  const back = user.role === "TEACHER" ? "/teacher/boards" : "/student/boards";

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex min-w-0 items-center gap-1 sm:gap-3 border-b border-border-subtle bg-surface px-3 py-2 sm:px-4">
        <Link
          href={back}
          aria-label="Все доски"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-text-muted hover:bg-surface-muted hover:text-primary"
        >
          <ArrowLeft size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[15px] font-semibold leading-tight">
            {board ? board.title : "Доска"}
            {board?.readOnly && (
              <span className="ml-2 text-xs font-normal text-text-muted">только просмотр</span>
            )}
          </p>
          {board?.partnerName && <p className="truncate text-xs text-text-muted">{board.partnerName}</p>}
        </div>
        <div ref={setTools} className="shrink-0" />
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-text-muted" aria-live="polite">
          <span className={`h-2 w-2 rounded-full ${STATUS[status].dot}`} />
          <span className="hidden sm:inline">{STATUS[status].label}</span>
        </span>
      </header>
      <main className="relative min-h-0 flex-1">
        {error ? (
          <p className="grid h-full place-items-center px-6 text-center text-sm text-danger">
            {apiError(error, "Не удалось открыть доску")}
          </p>
        ) : board ? (
          <div className="absolute inset-0">
            <WhiteboardCanvas
              key={board.id}
              tools={tools}
              online={status === "online"}
              boardId={board.id}
              readOnly={board.readOnly}
              dark={isDark}
              onStatus={setStatus}
            />
          </div>
        ) : (
          <p className="grid h-full place-items-center text-sm text-text-muted">Загружаем доску…</p>
        )}
      </main>
    </div>
  );
}
