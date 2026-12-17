"use client";
import { Retry } from "@/components/feedback";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NotebookPen, Pencil, Plus, Presentation, Trash2 } from "lucide-react";
import { boardsApi, type BoardSummary } from "@/lib/board";
import { apiError } from "@/lib/bank";

function updated(at: string) {
  return new Date(at).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

/**
 * Доски одной пары преподаватель–ученик. Тетрадь — общая постоянная доска
 * пары, остальные заводятся под отдельные темы или занятия.
 */
export function BoardsPanel({
  linkId,
  canManage,
  readOnly = false,
}: {
  linkId: string;
  /** Переименовывать и удалять может только преподаватель */
  canManage: boolean;
  /** Пара в архиве: доски можно только смотреть */
  readOnly?: boolean;
}) {
  const queryClient = useQueryClient();
  const {
    data: boards,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["boards", linkId],
    queryFn: () => boardsApi.list(linkId),
  });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["boards", linkId] });
  const create = useMutation({
    mutationFn: () => boardsApi.create(linkId, title.trim()),
    onSuccess: () => {
      setTitle("");
      setAdding(false);
      void refresh();
    },
  });

  if (isError) return <Retry retry={refetch} />;
  const main = boards?.find((b) => b.isMain);
  const others = boards?.filter((b) => !b.isMain) ?? [];

  return (
    <div className="space-y-1">
      <Link
        href={main ? `/board/${main.id}` : `/board/pair/${linkId}`}
        className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-muted"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <NotebookPen size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Тетрадь</span>
          <span className="block text-xs text-text-muted">
            {main
              ? `общая доска, изменена ${updated(main.updatedAt)}`
              : "общая доска, откроется с первого раза"}
          </span>
        </span>
      </Link>

      {others.map((b) => (
        <BoardRow key={b.id} board={b} canManage={canManage && !readOnly} onChanged={refresh} />
      ))}
      {isLoading && <p className="px-3 py-2 text-sm text-text-muted">Загружаем…</p>}

      {!readOnly &&
        (adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim()) create.mutate();
            }}
            className="flex flex-wrap items-center gap-2 px-3 pt-2"
          >
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              placeholder="Например, «Задание 13: тригонометрия»"
              className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={!title.trim() || create.isPending}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              Создать
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="rounded-xl px-3 py-2 text-sm text-text-muted hover:text-foreground"
            >
              Отмена
            </button>
            {create.isError && (
              <p className="w-full text-xs text-danger">{apiError(create.error, "Не получилось")}</p>
            )}
          </form>
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10"
          >
            <Plus size={16} /> Новая доска
          </button>
        ))}
    </div>
  );
}

function BoardRow({
  board,
  canManage,
  onChanged,
}: {
  board: BoardSummary;
  canManage: boolean;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(board.title);
  const rename = useMutation({
    mutationFn: () => boardsApi.rename(board.id, title.trim()),
    onSuccess: () => {
      setEditing(false);
      onChanged();
    },
  });
  const remove = useMutation({ mutationFn: () => boardsApi.remove(board.id), onSuccess: onChanged });

  if (editing) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) rename.mutate();
        }}
        className="flex items-center gap-2 px-3 py-1.5"
      >
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          aria-label="Название доски"
          className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <button type="submit" className="rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white">
          Сохранить
        </button>
        <button type="button" onClick={() => setEditing(false)} className="px-2 py-2 text-sm text-text-muted">
          Отмена
        </button>
      </form>
    );
  }

  return (
    <div className="group flex items-center gap-1 rounded-xl pr-1 transition-colors hover:bg-surface-muted">
      <Link href={`/board/${board.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-muted text-text-muted">
          <Presentation size={17} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{board.title}</span>
          <span className="block text-xs text-text-muted">изменена {updated(board.updatedAt)}</span>
        </span>
      </Link>
      {canManage && (
        <>
          <button
            onClick={() => setEditing(true)}
            aria-label="Переименовать"
            className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-surface hover:text-primary"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={() => {
              if (window.confirm(`Удалить доску «${board.title}»? Рисунки на ней пропадут.`)) remove.mutate();
            }}
            aria-label="Удалить доску"
            className="grid h-8 w-8 place-items-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 size={14} />
          </button>
        </>
      )}
    </div>
  );
}
