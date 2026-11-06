"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthUser } from "./types";

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  setSession: (data: { user: AuthUser; accessToken: string; refreshToken: string }) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      setSession: ({ user, accessToken, refreshToken }) =>
        set({ user, accessToken, refreshToken }),
      logout: () => set({ user: null, accessToken: null, refreshToken: null }),
    }),
    { name: "tutor-platform-auth" },
  ),
);

/**
 * Синхронизация сессии между вкладками.
 *
 * Refresh-токен одноразовый: после обмена старый гасится. Если одна вкладка
 * обновила сессию, а вторая продолжила бы держать старый токен, через
 * минуты её обмен выглядел бы как кража — и сервер закрыл бы сессию в обеих.
 * Поэтому, когда другая вкладка пишет в хранилище, эта перечитывает его.
 * Заодно выход в одной вкладке выводит из аккаунта и остальные.
 */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === "tutor-platform-auth") {
      void useAuthStore.persist.rehydrate();
    }
  });
}
