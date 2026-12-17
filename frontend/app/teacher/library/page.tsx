"use client";
import { useSearchParams } from "next/navigation";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { FileLibrary } from "@/components/file-library";
import { linksApi } from "@/lib/endpoints";

export default function TeacherLibraryPage() {
  const { data: students } = useQuery({
    queryKey: ["teacher-students"],
    queryFn: linksApi.myStudents,
  });

  const params = useSearchParams();
  const [linkId, setLinkId] = useState(params.get("link") ?? "");
  const activeLinkId = linkId || students?.[0]?.id || "";

  return (
    <div>
      <PageHeader
        title="Материалы"
        subtitle="Конспекты, шпаргалки и разборы для конкретного ученика — он увидит их у себя в разделе «Материалы»."
      />

      <div className="px-6 pb-10 md:px-10">
        {!students?.length && (
          <p className="text-sm text-text-muted">
            Пока нет учеников — выдайте код приглашения на странице «Ученики».
          </p>
        )}

        {students && students.length > 0 && (
          <>
            <label className="block max-w-sm">
              <span className="text-sm font-medium text-foreground/80">Ученик</span>
              <select
                value={activeLinkId}
                onChange={(e) => setLinkId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.student?.fullName}
                  </option>
                ))}
              </select>
            </label>

            <div className="mt-4">
              {/* key — чтобы при смене ученика сбросились фильтр папки и форма */}
              <FileLibrary key={activeLinkId} linkId={activeLinkId} viewerRole="TEACHER" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
