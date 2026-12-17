"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { BoardsPanel } from "@/components/boards-panel";
import { linksApi } from "@/lib/endpoints";
import { Retry } from "@/components/feedback";

export default function TeacherBoardsPage() {
  const list = useQuery({ queryKey: ["teacher-students"], queryFn: linksApi.myStudents });
  const [selected, select] = useState(useSearchParams().get("link") ?? "");
  const [input, setInput] = useState("");
  const shown = list.data?.filter((l) =>
    [l.student?.fullName, l.student?.grade].join(" ").toLowerCase().includes(input.toLowerCase().trim()),
  );
  const active = shown?.find((l) => l.id === selected) ?? shown?.[0];
  return (
    <div>
      <PageHeader title="Доски" subtitle="Откройте тетрадь ученика или создайте доску для отдельной темы." />
      <div className="px-5 md:px-10 pb-8 grid gap-4 lg:grid-cols-[minmax(14rem,1fr)_2fr] items-start">
        {list.isLoading && <p role="status">Загружаем…</p>}
        {list.isError && <Retry retry={list.refetch} />}
        {list.data?.length === 0 && (
          <Link className="sheet p-4 text-primary" href="/teacher/students">
            Добавьте первого ученика →
          </Link>
        )}
        {!!list.data?.length && (
          <div className="sheet p-3">
            <input
              type="search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Поиск по имени или классу"
              placeholder="Имя или класс"
              className="w-full p-3 rounded-xl bg-surface-muted"
            />
            {!shown?.length && (
              <p role="status" className="p-3 text-sm">
                Никого не нашли
              </p>
            )}
            <div className="mt-2 overflow-auto max-h-36 lg:max-h-[55dvh]">
              {shown?.map((l) => (
                <button
                  type="button"
                  className="tab-link w-full !justify-start text-left"
                  key={l.id}
                  aria-pressed={l.id === active?.id}
                  onClick={() => select(l.id)}
                >
                  {l.student?.fullName} {l.student?.grade}
                </button>
              ))}
            </div>
          </div>
        )}
        {active && (
          <section className="sheet p-4">
            <h2 className="p-3 font-display font-semibold">{active.student?.fullName}</h2>
            <BoardsPanel key={active.id} linkId={active.id} canManage readOnly={active.status !== "ACTIVE"} />
          </section>
        )}
      </div>
    </div>
  );
}
