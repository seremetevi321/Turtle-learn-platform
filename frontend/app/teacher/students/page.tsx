"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { linksApi } from "@/lib/endpoints";

export default function TeacherStudentsPage() {
  const [search, setSearch] = useState("");

  const { data: students, isLoading } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
  });

  const shown = students?.filter((l) =>
    [l.student?.fullName, l.student?.grade].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div>
      <PageHeader
        title="Мои ученики"
        action={
          <Link href="/teacher/students/invite" className="quick-action">
            + Пригласить ученика
          </Link>
        }
      />

      <div className="px-6 md:px-10 pb-10">
        <input
          type="search"
          className="sheet p-3 w-full"
          aria-label="Поиск по имени или классу"
          placeholder="Найти ученика по имени или классу"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="mt-4 grid md:grid-cols-2 gap-3">
          {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
          {students?.length === 0 && (
            <p className="text-sm text-text-muted">Пока нет учеников — пригласите первого ученика по коду.</p>
          )}
          {search && shown?.length === 0 && <p role="status">Никого не нашли. Проверьте имя или класс.</p>}
          {shown?.map((link) => (
            <div key={link.id} className="sheet p-4">
              <Link
                href={`/teacher/students/${link.id}`}
                className="flex w-full items-center gap-3 text-left"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-sunken font-display text-sm font-extrabold">
                  {(link.student?.fullName ?? "?")
                    .split(" ")
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join("")}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{link.student?.fullName}</span>
                  <span className="block text-sm text-text-muted">
                    {link.student?.grade ?? "Класс не указан"}
                    {link.teacherPayPerLesson ? `, ${link.teacherPayPerLesson} ₽ за занятие` : ""}
                  </span>
                </span>
              </Link>
              <div className="mt-2 flex flex-wrap gap-1">
                {link.status === "ACTIVE" && (
                  <Link className="tool-button text-primary" href={`/teacher/homework/new?link=${link.id}`}>
                    Выдать ДЗ
                  </Link>
                )}
                <Link className="tool-button" href={`/teacher/students/${link.id}?focus=notes`}>
                  Заметки
                </Link>
                <Link className="tool-button ml-auto" href={`/teacher/students/${link.id}`}>
                  Профиль <ChevronRight size={14} />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
