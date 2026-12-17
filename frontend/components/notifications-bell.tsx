"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  MessageSquare,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { notificationsApi, type NotificationKind } from "@/lib/endpoints";

const ICONS: Record<NotificationKind, LucideIcon> = {
  lesson: CalendarClock,
  check: BookOpenCheck,
  graded: CheckCircle2,
  due: Clock,
  overdue: TriangleAlert,
  message: MessageSquare,
};

const TONES: Record<NotificationKind, string> = {
  lesson: "text-primary bg-[var(--pen-blue)]/10",
  check: "text-coral bg-[var(--marker-coral)]/15",
  graded: "text-mint bg-[var(--pen-green)]/12",
  // срок подходит — предупреждение, а не тревога: красный только у просрочки
  due: "text-warning bg-[var(--marker-yellow)]/22",
  overdue: "text-danger bg-danger/10",
  message: "text-primary bg-[var(--pen-blue)]/10",
};

const SEEN_KEY = "tutor-platform-notifications-seen";

/**
 * Что уже видели — хранится в localStorage этого браузера: это подсказка
 * в колокольчике, а не переписка, которую нельзя потерять.
 *
 * Читаем через useSyncExternalStore, а не эффектом: на сервере localStorage
 * нет, и снимок для серверного рендера должен быть пустым списком явно.
 */
const EMPTY_SEEN: string[] = [];
let seenCache: string[] | null = null;
const seenListeners = new Set<() => void>();

function getSeen(): string[] {
  if (seenCache === null) {
    try {
      const raw = localStorage.getItem(SEEN_KEY);
      seenCache = raw ? (JSON.parse(raw) as string[]) : EMPTY_SEEN;
    } catch {
      seenCache = EMPTY_SEEN;
    }
  }
  return seenCache;
}

function persistSeen(ids: string[]) {
  seenCache = ids;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids));
  } catch {
    // приватный режим — просто не запомним, панель от этого не ломается
  }
  seenListeners.forEach((notify) => notify());
}

function subscribeSeen(notify: () => void) {
  seenListeners.add(notify);
  return () => {
    seenListeners.delete(notify);
  };
}

function relative(iso: string) {
  const diff = +new Date(iso) - Date.now();
  const minutes = Math.round(Math.abs(diff) / 60000);
  const ahead = diff > 0;
  if (minutes < 60) {
    return ahead ? `через ${minutes} мин` : `${minutes} мин назад`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) return ahead ? `через ${hours} ч` : `${hours} ч назад`;
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const seen = useSyncExternalStore(subscribeSeen, getSeen, () => EMPTY_SEEN);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const { data: items } = useQuery({
    queryKey: ["notifications"],
    queryFn: notificationsApi.list,
    // Лента считается на лету, так что достаточно нечастого обновления
    refetchInterval: 60_000,
  });

  // Клик мимо панели закрывает её — иначе она висит поверх страницы
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", escape);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const list = items ?? [];
  const unseen = list.filter((n) => !seen.includes(n.id));

  function markAllSeen() {
    persistSeen(list.map((n) => n.id));
  }

  return (
    <div ref={wrapperRef} className="sm:relative">
      <button
        onClick={() => {
          setOpen((v) => !v);
          if (!open) markAllSeen();
        }}
        aria-label={unseen.length ? `Уведомления, новых: ${unseen.length}` : "Уведомления"}
        aria-expanded={open}
        className="relative grid h-10 w-10 place-items-center rounded-xl transition-colors hover:bg-surface-muted"
      >
        <Bell size={18} />
        {unseen.length > 0 && (
          <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--marker-coral)] px-1 text-[10px] font-bold text-white">
            {unseen.length > 9 ? "9+" : unseen.length}
          </span>
        )}
      </button>

      {open && (
        <div className="sheet absolute right-3 top-14 sm:right-0 sm:top-12 z-20 max-h-[70vh] w-[min(360px,calc(100vw-2rem))] overflow-y-auto p-2">
          <p className="px-3 py-2 font-display text-[1.05rem] font-bold">Уведомления</p>

          {list.length === 0 && (
            <p className="px-3 pb-3 text-sm text-text-muted">
              Пока тихо: ничего не ждёт и ничего не просрочено.
            </p>
          )}

          <ul>
            {list.map((item) => {
              const Icon = ICONS[item.kind];
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="flex gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-muted"
                  >
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${TONES[item.kind]}`}
                    >
                      <Icon size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.title}</span>
                      {item.body && (
                        <span className="block truncate text-xs text-text-muted">{item.body}</span>
                      )}
                      <span className="mt-0.5 block text-xs text-text-muted">{relative(item.at)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
