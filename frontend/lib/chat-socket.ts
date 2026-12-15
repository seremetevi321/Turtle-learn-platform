"use client";

import { io, type Socket } from "socket.io-client";
import { ensureFreshToken } from "./api";
import { useAuthStore } from "./store";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/**
 * Один сокет чата на вкладку.
 *
 * Раньше на каждый открытый диалог создавалось новое подключение, а
 * счётчики других диалогов узнавали о новом опросом раз в 20 секунд.
 * Теперь сокет общий: он сидит в личной комнате пользователя (сервер
 * присылает туда «в беседе X новое») и заходит в комнату открытой беседы.
 *
 * Токен передаётся функцией — при каждом переподключении берётся текущий.
 * Сервер закрывает сокет, когда access-токен истекает; тогда токен
 * обновляется и сокет подключается снова.
 */
const sockets = new Map<string, Socket>();
if (typeof window !== "undefined") {
  useAuthStore.subscribe((now, before) => {
    if (now.user?.id !== before.user?.id) closeChatSocket();
  });
}

/** Сокет пространства имён сервера (`/chat`, `/board`) — один на вкладку */
export function getNamespaceSocket(namespace: string): Socket {
  const existing = sockets.get(namespace);
  if (existing) return existing;

  const s = io(`${API_URL}${namespace}`, {
    auth: (cb) => cb({ token: useAuthStore.getState().accessToken }),
    transports: ["websocket"],
    autoConnect: false,
  });

  /**
   * Переподключение со свежим токеном. Если обновить токен не вышло из-за
   * сети (а не потому, что сессия закрыта), пробуем снова чуть позже —
   * иначе сокет молча оставался бы отключённым до перезагрузки страницы.
   */
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const reconnectWithFreshToken = async () => {
    if (retryTimer || sockets.get(namespace) !== s) return;
    const token = await ensureFreshToken();
    if (sockets.get(namespace) !== s) return;
    if (token) {
      s.connect();
    } else if (useAuthStore.getState().refreshToken) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void reconnectWithFreshToken();
      }, 5000);
    }
  };

  s.on("connect_error", (error) => {
    if (error.message === "unauthorized") void reconnectWithFreshToken();
  });

  s.on("disconnect", (reason) => {
    // Разрыв по инициативе сервера (истёк токен) сам не переподключается
    if (reason === "io server disconnect") void reconnectWithFreshToken();
  });

  sockets.set(namespace, s);
  s.connect();
  return s;
}

export function getChatSocket(): Socket {
  return getNamespaceSocket("/chat");
}

/** При выходе из аккаунта — закрыть сокеты, чтобы они не жили со старым токеном */
export function closeChatSocket() {
  for (const s of sockets.values()) {
    s.removeAllListeners();
    s.disconnect();
  }
  sockets.clear();
}

/**
 * Отправка с подтверждением. Сервер отвечает именно на этот запрос:
 * `{ ok: true, … }` или `{ ok: false, error }` — так ошибка одного запроса
 * не принимается за ошибку другого, отправленного одновременно.
 */
export function emitWithAck<T = unknown>(
  event: string,
  payload: unknown,
  s: Socket = getChatSocket(),
): Promise<T> {
  return new Promise((resolve, reject) => {
    s.timeout(8000).emit(
      event,
      payload,
      (err: Error | null, response: (T & { ok?: boolean; error?: string }) | undefined) => {
        if (err) return reject(new Error("Сервер не ответил — проверьте соединение"));
        if (response && response.ok === false) {
          return reject(new Error(response.error || "Не удалось выполнить действие"));
        }
        resolve(response as T);
      },
    );
  });
}
