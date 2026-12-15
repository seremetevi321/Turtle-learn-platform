"use client";

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { meApi } from "./admin";
import { useAuthStore } from "./store";

/**
 * Свежие сведения о себе с сервера: допуск преподавателя и доступ к
 * кабинету руководителя. В сохранённой сессии они могут устареть —
 * например, пока руководитель подтверждал преподавателя.
 *
 * pollMs — как часто перепроверять (экран «ждёт подтверждения»).
 */
export function useMe(enabled: boolean, pollMs?: number) {
  return useMeQuery(enabled, pollMs).me;
}

/**
 * То же, но с признаком «ответ сервера уже пришёл». Нужен там, где решение
 * нельзя принимать по сохранённой сессии: например, кабинет руководителя —
 * доступ могли выдать после входа, и в сохранённой сессии его ещё нет.
 */
export function useMeQuery(enabled: boolean, pollMs?: number) {
  const user = useAuthStore((s) => s.user);
  const { data, isError } = useQuery({
    queryKey: ["me"],
    queryFn: meApi.me,
    enabled: enabled && !!user,
    refetchInterval: pollMs,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!data) return;
    const state = useAuthStore.getState();
    const current = state.user;
    if (
      current && current.id === data.id &&
      (current.isAdmin !== data.isAdmin || current.teacherStatus !== data.teacherStatus)
    ) {
      useAuthStore.setState({ user: { ...current, ...data } });
    }
  }, [data]);

  return { me: data ?? user, fresh: data ?? null, settled: !!data || isError };
}
