"use client";

import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { chatApi } from "./endpoints";
import { emitWithAck, getChatSocket } from "./chat-socket";
import type { ChatMessage } from "./types";

/**
 * Открытая беседа: история страницами, живые сообщения, отправка.
 *
 * Комнаты socket.io привязаны к подключению, поэтому после переподключения
 * (например, обновился токен) в беседу нужно зайти заново — это делает
 * обработчик connect.
 */
interface ThreadState {
  /** Для какой беседы загружены сообщения — пока не совпадает, идёт загрузка */
  forId: string | null;
  messages: ChatMessage[];
  nextCursor: string | null;
  error: string | null;
}

const EMPTY: ThreadState = { forId: null, messages: [], nextCursor: null, error: null };

export function useConversation(conversationId: string | null) {
  const [thread, setThread] = useState<ThreadState>(EMPTY);
  const [loadingOlder, setLoadingOlder] = useState(false);

  useEffect(() => {
    if (!conversationId) return;
    const socket = getChatSocket();
    let cancelled = false;

    chatApi
      .messages(conversationId)
      .then((page) => {
        if (cancelled) return;
        setThread({
          forId: conversationId,
          messages: page.messages,
          nextCursor: page.nextCursor,
          error: null,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setThread({ ...EMPTY, forId: conversationId, error: "Не удалось загрузить переписку" });
        }
      });

    const join = () => {
      void emitWithAck("join", { conversationId }).catch(() => undefined);
    };

    /**
     * После переподключения (сервер рвёт сокет каждые 15 минут, когда
     * истекает токен) — заново войти в комнату и дозагрузить то, что пришло,
     * пока сокета не было: рассылка в комнату за эти мгновения не доходит.
     */
    let firstConnect = !socket.connected;
    const onConnect = () => {
      join();
      if (firstConnect) {
        firstConnect = false;
        return;
      }
      void chatApi.messages(conversationId).then((page) => {
        if (cancelled) return;
        setThread((prev) => {
          if (prev.forId !== conversationId) return prev;
          const known = new Set(prev.messages.map((m) => m.id));
          const missed = page.messages.filter((m) => !known.has(m.id));
          if (missed.length === 0) return prev;
          const merged = [...prev.messages, ...missed].sort(
            (a, b) => +new Date(a.createdAt) - +new Date(b.createdAt),
          );
          return { ...prev, messages: merged };
        });
      });
    };
    const onMessage = (message: ChatMessage) => {
      if (message.conversationId !== conversationId) return;
      setThread((prev) =>
        prev.forId !== conversationId || prev.messages.some((m) => m.id === message.id)
          ? prev
          : { ...prev, messages: [...prev.messages, message] },
      );
    };

    if (socket.connected) join();
    socket.on("connect", onConnect);
    socket.on("message", onMessage);

    return () => {
      cancelled = true;
      socket.off("connect", onConnect);
      socket.off("message", onMessage);
      socket.emit("leave", { conversationId });
    };
  }, [conversationId]);

  const ready = thread.forId === conversationId;
  const nextCursor = ready ? thread.nextCursor : null;

  const loadOlder = useCallback(async () => {
    if (!conversationId || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await chatApi.messages(conversationId, nextCursor);
      setThread((prev) =>
        prev.forId === conversationId
          ? { ...prev, messages: [...page.messages, ...prev.messages], nextCursor: page.nextCursor }
          : prev,
      );
    } finally {
      setLoadingOlder(false);
    }
  }, [conversationId, nextCursor, loadingOlder]);

  const send = useCallback(
    async (payload: { text?: string; attachmentUrl?: string }) => {
      if (!conversationId) return;
      await emitWithAck("message", { conversationId, ...payload });
    },
    [conversationId],
  );

  return {
    messages: ready ? thread.messages : [],
    hasOlder: !!nextCursor,
    loading: !!conversationId && !ready,
    loadingOlder,
    error: ready ? thread.error : null,
    loadOlder,
    send,
  };
}

/**
 * Живые обновления списка бесед: новое сообщение где угодно, новая группа,
 * исключение из группы. Сервер шлёт это в личную комнату пользователя.
 */
export function useConversationEvents(onRemoved?: (conversationId: string) => void) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = getChatSocket();
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    };
    const removed = ({ conversationId }: { conversationId: string }) => {
      refresh();
      onRemoved?.(conversationId);
    };
    socket.on("conversation:updated", refresh);
    socket.on("conversation:removed", removed);
    // Пока сокет переподключался, события списка могли потеряться
    socket.on("connect", refresh);
    return () => {
      socket.off("conversation:updated", refresh);
      socket.off("conversation:removed", removed);
      socket.off("connect", refresh);
    };
  }, [queryClient, onRemoved]);
}
