"use client";
import { useSearchParams } from "next/navigation";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileText, Lock, Paperclip, Plus, Send, Settings2, Users, X } from "lucide-react";
import { useConversation, useConversationEvents } from "@/lib/use-chat";
import { chatApi } from "@/lib/endpoints";
import { avatarEmoji } from "@/lib/avatar";
import { resolveFileUrl, uploadFile } from "@/lib/uploads";
import { useAuthStore } from "@/lib/store";
import { CreateGroupModal, ManageGroupModal } from "@/components/chat-group-panels";
import type { ChatMessage, Conversation, Role } from "@/lib/types";

/** Широкий экран: список и переписка видны рядом; на телефоне — по очереди */
function subscribeWide(notify: () => void) {
  const query = window.matchMedia("(min-width: 1024px)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}
function useIsWide() {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

const IMAGE_RE = /\.(png|jpe?g|webp|gif)(\?|$)/i;

function timeLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

function ConversationAvatar({ conversation, myUserId }: { conversation: Conversation; myUserId: string }) {
  if (conversation.type === "GROUP") {
    return (
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--pen-blue)]/12 text-primary">
        <Users size={18} />
      </span>
    );
  }
  const other = conversation.members.find((m) => m.userId !== myUserId);
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-lg">
      {avatarEmoji(other?.userId ?? conversation.id)}
    </span>
  );
}

/**
 * Чат: личные диалоги и группы.
 * Преподаватель создаёт группы из своих учеников и управляет составом,
 * ученик видит группы, в которые его добавили.
 */
export function ChatView({ myRole, emptyHint }: { myRole: Role; emptyHint: string }) {
  const myUserId = useAuthStore((s) => s.user?.id) ?? "";
  const isWide = useIsWide();
  const queryClient = useQueryClient();

  const { data: conversations, isLoading } = useQuery({
    queryKey: ["chat-conversations"],
    queryFn: chatApi.conversations,
  });

  const params = useSearchParams(),
    linkId = params.get("link"),
    thread = params.get("thread");
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);

  const list = conversations ?? [];
  const [filter, setFilter] = useState("");
  const found =
    list.length < 2
      ? list
      : list.filter((c) =>
          [c.title, ...c.members.map((m) => m.name)]
            .join(" ")
            .toLowerCase()
            .includes(filter.trim().toLowerCase()),
        );
  // Открыта только явно выбранная беседа. Раньше без выбора открывалась
  // самая свежая — и когда новое сообщение поднимало наверх другую беседу,
  // открытая сама переключалась: пропадал черновик, а чужие сообщения
  // помечались прочитанными, хотя их никто не видел.
  const activeId =
    selectedId === undefined
      ? (list.find((c) => (thread ? c.id === thread : linkId && c.linkId === linkId))?.id ?? null)
      : list.some((c) => c.id === selectedId)
        ? selectedId
        : null;
  const active = list.find((c) => c.id === activeId) ?? null;

  const onRemoved = useCallback(
    (conversationId: string) => {
      setSelectedId((current) => (current === conversationId ? null : current));
    },
    [setSelectedId],
  );
  useConversationEvents(onRemoved);

  // Открытая беседа — прочитана: и при открытии, и когда пришло новое
  const unread = active?.unreadCount ?? 0;
  useEffect(() => {
    if (!activeId || unread === 0) return;
    void chatApi.markRead(activeId).then(() => {
      void queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    });
  }, [activeId, unread, queryClient]);

  if (isLoading) {
    return <p className="px-6 py-10 text-sm text-text-muted md:px-10">Загружаем переписку…</p>;
  }

  const showList = isWide || !activeId;
  const showThread = !!active;

  return (
    <>
      <div className="flex h-[calc(100dvh-140px)] min-h-[420px] border-t border-border-subtle">
        {showList && (
          <aside className="flex w-full shrink-0 flex-col border-r border-border-subtle lg:w-72 xl:w-80">
            {myRole === "TEACHER" && (
              <div className="border-b border-border-subtle p-3">
                <button
                  onClick={() => setCreating(true)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-surface-muted px-3 py-2 text-sm font-semibold transition-colors hover:text-primary"
                >
                  <Plus size={15} /> Новая группа
                </button>
              </div>
            )}

            {list.length > 1 && (
              <div className="p-3">
                <input
                  type="search"
                  className="w-full rounded-xl bg-surface-muted p-3 text-sm"
                  placeholder="Чат или участник"
                  aria-label="Поиск беседы"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </div>
            )}
            <div className="flex-1 overflow-y-auto">
              {list.length > 0 && found.length === 0 && (
                <p className="text-sm p-4 text-text-muted">Нет подходящих бесед</p>
              )}
              {list.length === 0 && (
                <p className="px-5 py-10 text-center text-sm text-text-muted">{emptyHint}</p>
              )}
              {found.map((c) => {
                const isActive = c.id === activeId;
                const preview = c.lastMessage
                  ? `${c.lastMessage.mine ? "Вы: " : c.type === "GROUP" ? `${c.lastMessage.senderName}: ` : ""}${
                      c.lastMessage.text ?? (c.lastMessage.hasAttachment ? "Файл" : "")
                    }`
                  : c.type === "GROUP"
                    ? `${c.members.length} участников`
                    : "Сообщений пока нет";
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                      isActive ? "bg-primary/5" : "hover:bg-surface-muted"
                    }`}
                  >
                    <ConversationAvatar conversation={c} myUserId={myUserId} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-semibold">{c.title}</p>
                        {c.lastMessage && (
                          <span className="shrink-0 text-[11px] text-text-muted">
                            {timeLabel(c.lastMessage.createdAt)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-text-muted">{preview}</p>
                        {c.unreadCount > 0 && c.id !== activeId && (
                          <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-white">
                            {c.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {showThread && active && (
          <Thread
            key={active.id}
            conversation={active}
            myUserId={myUserId}
            onBack={isWide ? undefined : () => setSelectedId(null)}
            onManage={active.canManage ? () => setManaging(true) : undefined}
          />
        )}
        {isWide && !active && list.length > 0 && (
          <div className="grid flex-1 place-items-center p-6 text-center text-sm text-text-muted">
            Выберите беседу слева
          </div>
        )}
      </div>

      {creating && (
        <CreateGroupModal
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setSelectedId(id);
          }}
        />
      )}
      {managing && active?.canManage && (
        <ManageGroupModal
          conversation={active}
          myUserId={myUserId}
          onClose={() => setManaging(false)}
          onDeleted={() => {
            setManaging(false);
            setSelectedId(null);
          }}
        />
      )}
    </>
  );
}

function Thread({
  conversation,
  myUserId,
  onBack,
  onManage,
}: {
  conversation: Conversation;
  myUserId: string;
  onBack?: () => void;
  onManage?: () => void;
}) {
  const { messages, hasOlder, loading, loadingOlder, error, loadOlder, send } = useConversation(
    conversation.id,
  );
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastId = messages[messages.length - 1]?.id;

  // Прокрутка вниз — только когда добавилось новое снизу, а не при подгрузке старых
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [lastId]);

  async function submit() {
    const text = draft.trim();
    if ((!text && !attachment) || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await send({ text: text || undefined, attachmentUrl: attachment?.url });
      setDraft("");
      setAttachment(null);
    } catch (e) {
      setSendError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function pickFile(file: File) {
    setSendError(null);
    try {
      const uploaded = await uploadFile(file);
      setAttachment({ url: uploaded.url, name: uploaded.originalName });
    } catch {
      setSendError("Не удалось загрузить файл — проверьте тип и размер (до 20 МБ)");
    }
  }

  const isGroup = conversation.type === "GROUP";

  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-border-subtle px-4 py-3">
        {onBack && (
          <button
            onClick={onBack}
            aria-label="К списку бесед"
            className="grid h-9 w-9 place-items-center rounded-lg hover:bg-surface-muted"
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <ConversationAvatar conversation={conversation} myUserId={myUserId} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{conversation.title}</p>
          {isGroup && (
            <p className="truncate text-xs text-text-muted">
              {conversation.members.map((m) => m.name.split(" ")[0]).join(", ")}
            </p>
          )}
        </div>
        {onManage && (
          <button
            onClick={onManage}
            aria-label="Настройки группы"
            className="grid h-9 w-9 place-items-center rounded-lg text-text-muted hover:bg-surface-muted hover:text-primary"
          >
            <Settings2 size={18} />
          </button>
        )}
      </header>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
        {hasOlder && (
          <div className="text-center">
            <button
              onClick={() => void loadOlder()}
              disabled={loadingOlder}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-text-muted hover:bg-surface-muted"
            >
              {loadingOlder ? "Загружаем…" : "Показать более ранние"}
            </button>
          </div>
        )}
        {loading && <p className="pt-10 text-center text-sm text-text-muted">Загружаем…</p>}
        {error && <p className="pt-10 text-center text-sm text-danger">{error}</p>}
        {messages.map((m, i) => (
          <Bubble
            key={m.id}
            message={m}
            mine={m.senderUserId === myUserId}
            // В группе подписываем автора, если предыдущее сообщение не его
            showSender={
              isGroup && m.senderUserId !== myUserId && messages[i - 1]?.senderUserId !== m.senderUserId
            }
          />
        ))}
        {!loading && !error && messages.length === 0 && (
          <p className="pt-10 text-center text-sm text-text-muted">Сообщений пока нет — начните разговор.</p>
        )}
      </div>

      {conversation.canWrite ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="border-t border-border-subtle p-3"
        >
          {attachment && (
            <div className="mb-2 flex items-center gap-2 rounded-lg bg-surface-muted px-3 py-1.5 text-sm">
              <FileText size={14} className="shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate">{attachment.name}</span>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Убрать файл"
                className="text-text-muted hover:text-danger"
              >
                <X size={14} />
              </button>
            </div>
          )}
          {sendError && <p className="mb-2 text-xs text-danger">{sendError}</p>}
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void pickFile(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Прикрепить файл"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-text-muted transition-colors hover:bg-surface-muted hover:text-primary"
            >
              <Paperclip size={17} />
            </button>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={4000}
              placeholder={isGroup ? "Написать в группу…" : "Написать сообщение…"}
              className="min-w-0 flex-1 rounded-xl bg-surface-muted px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <button
              type="submit"
              disabled={sending || (!draft.trim() && !attachment)}
              aria-label="Отправить"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-white transition-colors hover:bg-primary-dark disabled:opacity-50"
            >
              <Send size={16} />
            </button>
          </div>
        </form>
      ) : (
        <p className="flex items-center justify-center gap-2 border-t border-border-subtle p-4 text-sm text-text-muted">
          <Lock size={14} /> Занятия завершены — переписка доступна только для чтения
        </p>
      )}
    </section>
  );
}

function Bubble({ message, mine, showSender }: { message: ChatMessage; mine: boolean; showSender: boolean }) {
  const isImage = message.attachmentUrl && IMAGE_RE.test(message.attachmentUrl);
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm sm:max-w-[70%] ${
          mine
            ? "rounded-br-sm bg-primary text-white dark:bg-[#3B4EDB]"
            : "rounded-bl-sm bg-surface-muted text-foreground"
        }`}
      >
        {showSender && <p className="mb-0.5 text-xs font-semibold text-primary">{message.senderName}</p>}
        {message.attachmentUrl &&
          (isImage ? (
            <a href={resolveFileUrl(message.attachmentUrl)} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- подписанная ссылка на файл, next/image её не оптимизирует */}
              <img
                src={resolveFileUrl(message.attachmentUrl)}
                alt="Вложение"
                className="mb-1 max-h-64 rounded-lg"
              />
            </a>
          ) : (
            <a
              href={resolveFileUrl(message.attachmentUrl)}
              target="_blank"
              rel="noreferrer"
              className={`mb-1 inline-flex items-center gap-1.5 font-medium underline-offset-2 hover:underline ${
                mine ? "text-white" : "text-primary"
              }`}
            >
              <FileText size={14} /> Файл
            </a>
          ))}
        {message.text && <p className="whitespace-pre-wrap break-words">{message.text}</p>}
        <p className={`mt-1 text-[10px] ${mine ? "text-white/70" : "text-text-muted"}`}>
          {new Date(message.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
        </p>
      </div>
    </div>
  );
}
