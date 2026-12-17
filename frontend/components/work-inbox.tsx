"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { CheckCheck, ChevronDown, Plus } from "lucide-react";
import { homeworkApi, specialWorkApi, type SpecialWork } from "@/lib/endpoints";
import type { Homework } from "@/lib/types";
import { PageHeader } from "./page-header";
import { Retry } from "./feedback";
import { HomeworkRow, WorkRow, TYPE_LABELS } from "./work-details";

const statusNames = {
  SUBMITTED: "На проверку",
  OVERDUE: "Просрочено",
  ASSIGNED: "Выдано",
  CHECKED: "Проверено",
};
const options = {
  homework: { title: "Домашние задания", action: "Выдать ДЗ", href: "/teacher/homework/new" },
  special: { title: "Пробники и контрольные", action: "Создать работу", href: "/teacher/special-work/new" },
  review: { title: "На проверку", action: "", href: "" },
};
function priority(row: Homework | SpecialWork) {
  return Object.keys(statusNames).indexOf(row.status);
}
export function WorkInbox({ view }: { view: keyof typeof options }) {
  const config = options[view],
    review = view === "review";
  const home = useQuery({
    queryKey: ["teacher-homework"],
    queryFn: homeworkApi.teacherList,
    refetchOnMount: "always",
    enabled: view !== "special",
  });
  const special = useQuery({
    queryKey: ["teacher-special-work"],
    queryFn: specialWorkApi.teacherList,
    refetchOnMount: "always",
    enabled: view !== "homework",
  });
  const [q, setQ] = useState(""),
    [status, setStatus] = useState("");
  const focus = useSearchParams().get("focus");
  const [selected, setSelected] = useState<string | null>(focus);
  const queries = view === "homework" ? [home] : review ? [home, special] : [special];
  const failed = queries.find((r) => r.isError);
  const rows = [
    ...(view === "special" ? [] : (home.data ?? [])),
    ...(view === "homework" ? [] : (special.data ?? [])),
  ].filter((r) => !review || r.status === "SUBMITTED");
  const shown = rows
    .filter(
      (r) =>
        (!status || r.status === status) &&
        [r.title, r.student?.fullName, ...(r.topics ?? [])]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort((a, b) => priority(a) - priority(b) || b.createdAt.localeCompare(a.createdAt));
  const loading = queries.some((r) => r.isLoading || (!rows.length && r.isFetching));
  return (
    <>
      <PageHeader
        title={config.title}
        subtitle={review ? "Домашние задания и работы, которые ученики уже сдали." : undefined}
        action={
          !review && (
            <Link className="quick-action" href={config.href}>
              <Plus size={17} />
              {config.action}
            </Link>
          )
        }
      />
      <div className="px-4 md:px-10 pb-10 space-y-4">
        {failed && <Retry retry={failed.refetch} />}
        {loading && <p role="status">Загружаем работы…</p>}
        {!!rows.length && (
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              className="sheet p-3 flex-1 min-w-0"
              placeholder="Ученик, название или тема"
              aria-label="Найти работу"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {!review && (
              <select
                className="sheet p-3 text-sm"
                aria-label="Статус работы"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Все статусы</option>
                {Object.entries(statusNames).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {!failed && !loading && !shown.length && (
          <div className="sheet py-10 px-4 text-center">
            <CheckCheck size={26} className="mx-auto text-primary mb-3" />
            <h2 className="font-display font-bold">
              {rows.length ? "Нет совпадений" : review ? "Всё проверено" : "Здесь появятся выданные работы"}
            </h2>
            {!!rows.length && (
              <button
                type="button"
                className="tool-button text-primary"
                onClick={() => {
                  setQ("");
                  setStatus("");
                }}
              >
                Сбросить фильтры
              </button>
            )}
            {!rows.length && !review && (
              <p className="mt-2 text-sm text-text-muted">
                {view === "homework"
                  ? "Выберите задания из банка или добавьте своё условие."
                  : "Соберите пробник из банка или назначьте свою контрольную."}
              </p>
            )}
          </div>
        )}
        <div className="space-y-2">
          {shown.map((row) => {
            const open = row.id === selected;
            return (
              <section className="sheet" key={row.id} id={"work-" + row.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  className="w-full flex items-center gap-3 p-4 text-left rounded-2xl hover:bg-surface-muted"
                  onClick={() => setSelected(open ? null : row.id)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold truncate">{row.student?.fullName || "Ученик"}</span>
                    <span className="text-sm text-text-muted block truncate">
                      {"type" in row ? TYPE_LABELS[row.type] : "ДЗ"} · {row.title}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs">
                    <span
                      className={
                        row.status === "SUBMITTED"
                          ? "font-semibold text-primary"
                          : row.status === "OVERDUE"
                            ? "text-danger"
                            : "text-text-muted"
                      }
                    >
                      {statusNames[row.status]}
                    </span>
                    <span className="block mt-1 text-text-muted">
                      {row.dueAt ? "до " + new Date(row.dueAt).toLocaleDateString("ru-RU") : "Без срока"}
                    </span>
                  </span>
                  <ChevronDown size={16} className={open ? "rotate-180" : ""} />
                </button>
                {open && ("type" in row ? <WorkRow work={row} /> : <HomeworkRow homework={row} />)}
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
