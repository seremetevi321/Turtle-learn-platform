"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { BoardsPanel } from "@/components/boards-panel";
import { linksApi } from "@/lib/endpoints";

export default function TeacherBoardsPage() {
  const { data: students, isLoading } = useQuery({ queryKey: ["teacher-students"], queryFn: linksApi.myStudents });

  return (
    <div>
      <PageHeader
        title="Доски"
        subtitle="У каждого ученика есть общая тетрадь, а под отдельные темы можно завести новые доски. Вы видите курсор ученика, он — ваш."
      />
      <div className="grid gap-6 px-6 pb-10 md:px-10 lg:grid-cols-2 [&>*]:min-w-0">
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
        {students?.length === 0 && <p className="text-sm text-text-muted">Пока нет учеников — доски появятся вместе с ними.</p>}
        {students?.map((link) => (
          <section key={link.id} className="sheet p-4">
            <h2 className="px-3 pb-2 font-display font-semibold">
              {link.student?.fullName ?? "Ученик"}
              {link.student?.grade && <span className="font-normal text-text-muted">, {link.student.grade}</span>}
            </h2>
            <BoardsPanel linkId={link.id} canManage />
          </section>
        ))}
      </div>
    </div>
  );
}
