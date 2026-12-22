"use client";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { LibraryBig } from "lucide-react";
import { apiError, bankApi, type BankCollection, type CollectionAction } from "@/lib/bank";
const labels = {
  PRIVATE: "Личный",
  REVIEW: "На проверке",
  SHARED: "Общий",
  REJECTED: "Нужны правки",
  ARCHIVED: "Импорт отменён",
};
const btn = "text-sm font-bold text-primary hover:underline disabled:opacity-50";
export function Collections({
  items,
  admin,
  refresh,
  open,
  upload,
}: {
  items: BankCollection[];
  admin: boolean;
  refresh: () => void;
  open: (id: string, exam: string) => void;
  upload: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(12);
  const action = useMutation({
    mutationFn: ({ id, op, note }: { id: string; op: CollectionAction; note?: string }) =>
      bankApi.action(id, op, note),
    onSuccess: refresh,
  });
  const visible = items.filter(
    (r) =>
      (filter === "all"
        ? r.state !== "ARCHIVED"
        : filter === "mine"
          ? r.own && r.state !== "ARCHIVED"
          : filter === "history"
            ? r.own && r.imported > 0
            : r.state === filter) &&
      [r.title, r.author?.fullName].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        {[
          ["all", "Все"],
          ["mine", "Мои"],
          ["SHARED", "Общие"],
          ["REVIEW", "На проверке"],
          ["history", "История импорта"],
        ].map(([value, label]) => (
          <button
            key={value}
            aria-pressed={filter === value}
            className={
              "rounded-xl px-3 py-2 text-sm font-semibold " +
              (filter === value ? "bg-primary text-white" : "bg-surface text-text-muted")
            }
            onClick={() => {
              setFilter(value);
              setLimit(12);
            }}
          >
            {label}
          </button>
        ))}
        <input
          placeholder="Название или автор"
          className="min-w-0 flex-auto rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {action.isError && (
        <p role="alert" className="text-sm text-danger">
          {apiError(action.error, "Не удалось изменить сборник")}
        </p>
      )}
      {!visible.length && (
        <div className="sheet flex flex-col items-center gap-3 p-7 text-center">
          <LibraryBig className="text-primary" />
          <p className="font-display font-bold">Здесь пока нет сборников</p>
          <p className="text-sm text-text-muted">Каждая новая таблица станет отдельным сборником.</p>
          <button className={btn} onClick={upload}>
            Загрузить таблицу
          </button>
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {visible.slice(0, limit).map((r) => {
          const act = (op: CollectionAction) => {
            if (
              op === "archive" &&
              !confirm(
                "Убрать все задания этого сборника из банка? Выданные работы и ответы учеников сохранятся.",
              )
            )
              return;
            if (
              op === "submit" &&
              !confirm(
                "Отправить сборник руководителю? После одобрения все задания перейдут в общий банк. Изменять их сможет руководитель.",
              )
            )
              return;
            const note = op === "reject" ? prompt("Что нужно исправить?")?.trim() : undefined;
            if (op === "reject" && !note) return;
            action.mutate({ id: r.id, op, note });
          };
          return (
            <fieldset
              disabled={action.isPending}
              className="sheet min-w-0 space-y-3 break-words p-5"
              key={r.id}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="rounded-full bg-surface-muted px-3 py-1 font-bold text-primary">
                  {labels[r.state]}
                </span>
                <span className="text-text-muted">{new Date(r.createdAt).toLocaleDateString("ru-RU")}</span>
              </div>
              <h3 className="font-display text-lg font-bold">{r.title}</h3>
              <p className="text-sm text-text-muted">
                {r.author?.fullName} · Заданий {r._count.tasks}{" "}
                {r.imported > 0 && " · Загружено " + r.imported + " · Пропущено " + r.skipped}
              </p>
              {r.note && <p className="rounded-lg bg-surface-muted p-3 text-sm">{r.note}</p>}
              {r.state !== "ARCHIVED" && (
                <div className="flex flex-wrap items-center gap-4 border-t border-border-subtle pt-3">
                  {!!r._count.tasks && (
                    <button className={btn} onClick={() => open(r.id, r.exams[0])}>
                      Посмотреть
                    </button>
                  )}
                  {r.own && !!r._count.tasks && ["PRIVATE", "REJECTED"].includes(r.state) && (
                    <button className={btn} onClick={() => act("submit")}>
                      Предложить в общий банк
                    </button>
                  )}
                  {r.state === "REVIEW" && admin && (
                    <>
                      <button className={btn} onClick={() => act("approve")}>
                        Опубликовать
                      </button>
                      <button className={btn} onClick={() => act("reject")}>
                        Вернуть на доработку
                      </button>
                    </>
                  )}
                  {r.state === "REVIEW" && r.own && (
                    <button className={btn} onClick={() => act("withdraw")}>
                      Отозвать
                    </button>
                  )}
                  {(r.state === "SHARED" ? admin : r.own) && (
                    <button className="text-sm text-danger" onClick={() => act("archive")}>
                      {r.imported ? "Отменить импорт" : "В архив"}
                    </button>
                  )}
                </div>
              )}
            </fieldset>
          );
        })}
      </div>
      {visible.length > limit && (
        <button className={btn} onClick={() => setLimit(limit + 12)}>
          Показать ещё
        </button>
      )}
    </div>
  );
}
