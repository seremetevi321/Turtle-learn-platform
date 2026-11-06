"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { BoardsPanel } from "@/components/boards-panel";
import { linksApi } from "@/lib/endpoints";

export default function StudentBoardsPage() {
  const { data: teachers, isLoading } = useQuery({ queryKey: ["student-teachers"], queryFn: linksApi.myTeachers });

  return (
    <div>
      <PageHeader
        title="Доски"
        subtitle="Здесь вы с преподавателем решаете задачи вместе: рисуете, пишете и видите курсоры друг друга."
      />
      <div className="grid gap-6 px-6 pb-10 md:px-10 lg:grid-cols-2 [&>*]:min-w-0">
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
        {teachers?.length === 0 && (
          <p className="text-sm text-text-muted">Доски появятся, когда вы присоединитесь к преподавателю.</p>
        )}
        {teachers?.map((link) => (
          <section key={link.id} className="sheet p-4">
            <h2 className="px-3 pb-2 font-display font-semibold">
              {link.teacher?.fullName ?? "Преподаватель"}
              {link.teacher?.subjects?.length ? (
                <span className="font-normal text-text-muted">, {link.teacher.subjects.join(", ")}</span>
              ) : null}
            </h2>
            <BoardsPanel linkId={link.id} canManage={false} />
          </section>
        ))}
      </div>
    </div>
  );
}
