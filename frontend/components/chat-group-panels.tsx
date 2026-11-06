"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Trash2, UserMinus, X } from "lucide-react";
import { chatApi, linksApi } from "@/lib/endpoints";
import type { Conversation } from "@/lib/types";

function errorMessage(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { message?: string | string[] } } })?.response
    ?.data?.message;
  return Array.isArray(message) ? message.join(", ") : (message ?? fallback);
}

/** Выбор учеников галочками — общий для создания группы и добавления в неё */
function StudentPicker({
  selected,
  onToggle,
  excludeUserIds = [],
}: {
  selected: string[];
  onToggle: (linkId: string) => void;
  excludeUserIds?: string[];
}) {
  const { data: students, isLoading } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
  });

  const available = (students ?? []).filter(
    (s) => !s.student?.userId || !excludeUserIds.includes(s.student.userId),
  );

  if (isLoading) return <p className="text-sm text-text-muted">Загружаем учеников…</p>;
  if (available.length === 0) {
    return <p className="text-sm text-text-muted">Все ваши ученики уже в группе.</p>;
  }

  return (
    <ul className="max-h-64 space-y-1 overflow-y-auto">
      {available.map((link) => {
        const checked = selected.includes(link.id);
        return (
          <li key={link.id}>
            <button
              type="button"
              onClick={() => onToggle(link.id)}
              aria-pressed={checked}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                checked ? "bg-primary/10" : "hover:bg-surface-muted"
              }`}
            >
              <span
                className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 ${
                  checked ? "border-primary bg-primary text-white" : "border-border-subtle"
                }`}
              >
                {checked && <Check size={12} strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1 truncate">{link.student?.fullName}</span>
              {link.student?.grade && (
                <span className="shrink-0 text-xs text-text-muted">{link.student.grade}</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-30 grid place-items-center bg-[var(--ink-900)]/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="sheet w-full max-w-md p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Закрыть"
            className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-surface-muted"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Новая группа: название и ученики */
export function CreateGroupModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  const create = useMutation({
    mutationFn: () => chatApi.createGroup({ title: title.trim(), linkIds: selected }),
    onSuccess: (group) => {
      void queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });
      onCreated(group.id);
    },
  });

  return (
    <Modal title="Новая группа" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && selected.length) create.mutate();
        }}
        className="space-y-4"
      >
        <label className="block">
          <span className="text-sm font-medium text-foreground/80">Название</span>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            placeholder="Например: ЕГЭ-математика, вторник"
            className="mt-1.5 w-full rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </label>

        <div>
          <span className="text-sm font-medium text-foreground/80">
            Ученики{selected.length ? ` · выбрано ${selected.length}` : ""}
          </span>
          <div className="mt-1.5">
            <StudentPicker
              selected={selected}
              onToggle={(id) =>
                setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
              }
            />
          </div>
        </div>

        {create.isError && (
          <p className="text-sm text-danger">{errorMessage(create.error, "Не удалось создать группу")}</p>
        )}

        <button
          type="submit"
          disabled={!title.trim() || !selected.length || create.isPending}
          className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
        >
          {create.isPending ? "Создаём…" : "Создать группу"}
        </button>
      </form>
    </Modal>
  );
}

/** Управление группой: название, состав, удаление */
export function ManageGroupModal({
  conversation,
  myUserId,
  onClose,
  onDeleted,
}: {
  conversation: Conversation;
  myUserId: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(conversation.title);
  const [adding, setAdding] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["chat-conversations"] });

  const rename = useMutation({
    mutationFn: () => chatApi.renameGroup(conversation.id, title.trim()),
    onSuccess: refresh,
  });
  const add = useMutation({
    mutationFn: () => chatApi.addMembers(conversation.id, adding),
    onSuccess: () => {
      setAdding([]);
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (userId: string) => chatApi.removeMember(conversation.id, userId),
    onSuccess: refresh,
  });
  const destroy = useMutation({
    mutationFn: () => chatApi.deleteGroup(conversation.id),
    onSuccess: () => {
      void refresh();
      onDeleted();
    },
  });

  const error = rename.error ?? add.error ?? remove.error ?? destroy.error;

  return (
    <Modal title="Группа" onClose={onClose}>
      <div className="space-y-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim() && title.trim() !== conversation.title) rename.mutate();
          }}
          className="flex gap-2"
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            aria-label="Название группы"
            className="min-w-0 flex-1 rounded-xl border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="submit"
            disabled={!title.trim() || title.trim() === conversation.title || rename.isPending}
            className="rounded-xl bg-surface-muted px-3 py-2 text-sm font-medium transition-colors hover:text-primary disabled:opacity-50"
          >
            Сохранить
          </button>
        </form>

        <div>
          <p className="text-sm font-medium text-foreground/80">
            Участники · {conversation.members.length}
          </p>
          <ul className="mt-2 space-y-1">
            {conversation.members.map((member) => (
              <li
                key={member.userId}
                className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 truncate">
                  {member.name}
                  {member.role === "TEACHER" && (
                    <span className="text-text-muted"> · преподаватель</span>
                  )}
                </span>
                {member.userId !== myUserId && (
                  <button
                    onClick={() => remove.mutate(member.userId)}
                    disabled={remove.isPending}
                    aria-label={`Убрать ${member.name} из группы`}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                  >
                    <UserMinus size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-sm font-medium text-foreground/80">Добавить учеников</p>
          <div className="mt-2">
            <StudentPicker
              selected={adding}
              excludeUserIds={conversation.members.map((m) => m.userId)}
              onToggle={(id) =>
                setAdding((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
              }
            />
          </div>
          {adding.length > 0 && (
            <button
              onClick={() => add.mutate()}
              disabled={add.isPending}
              className="mt-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
            >
              Добавить ({adding.length})
            </button>
          )}
        </div>

        {error && <p className="text-sm text-danger">{errorMessage(error, "Не получилось")}</p>}

        <div className="border-t border-border-subtle pt-4">
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Удалить группу вместе с перепиской?</span>
              <button
                onClick={() => destroy.mutate()}
                disabled={destroy.isPending}
                className="rounded-xl bg-danger px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                Удалить
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="rounded-xl px-3 py-1.5 text-sm text-text-muted hover:bg-surface-muted"
              >
                Отмена
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-danger hover:underline"
            >
              <Trash2 size={14} /> Удалить группу
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
