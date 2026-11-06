"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "tutor-platform-theme";

/**
 * Тема интерфейса. Источник правды — класс `dark` на <html>: его ставит
 * встроенный скрипт в layout ещё до отрисовки (без мигания светлой темой).
 * По умолчанию — светлая, независимо от системных настроек; тёмная
 * включается только явным действием и запоминается в localStorage.
 *
 * Подписка через useSyncExternalStore: все кнопки темы на странице видят
 * одно состояние, и не нужен setState в эффекте при монтировании.
 */
const listeners = new Set<() => void>();

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

function isDarkNow() {
  return document.documentElement.classList.contains("dark");
}

export function useTheme() {
  const isDark = useSyncExternalStore(subscribe, isDarkNow, () => false);

  function toggle() {
    const next = !isDarkNow();
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // приватный режим — тема просто не запомнится
    }
    listeners.forEach((notify) => notify());
  }

  return { isDark, toggle };
}
