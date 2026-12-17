"use client";
import { useSearchParams } from "next/navigation";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { FileLibrary } from "@/components/file-library";
import { linksApi } from "@/lib/endpoints";

export default function StudentLibraryPage() {
  const { data: teachers } = useQuery({
    queryKey: ["student-teachers"],
    queryFn: linksApi.myTeachers,
  });
  const params = useSearchParams();
  const [linkId, setLinkId] = useState(params.get("link") ?? "");

  const activeLinkId = linkId || teachers?.[0]?.id || "";

  return (
    <div>
      <PageHeader title="Материалы" subtitle="Всё, что вы и преподаватель сохраняете по ходу занятий." />

      <div className="px-6 pb-10 md:px-10">
        {teachers && teachers.length > 1 && (
          <select
            value={activeLinkId}
            onChange={(e) => setLinkId(e.target.value)}
            className="mb-4 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.teacher?.fullName}
              </option>
            ))}
          </select>
        )}

        {!teachers?.length && (
          <p className="text-sm text-text-muted">
            Пока нет закреплённого преподавателя — материалы появятся после первого занятия.
          </p>
        )}

        {activeLinkId && <FileLibrary key={activeLinkId} linkId={activeLinkId} viewerRole="STUDENT" />}
      </div>
    </div>
  );
}
