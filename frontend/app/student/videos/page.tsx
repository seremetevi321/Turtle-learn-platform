"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { TurtleEmpty } from "@/components/turtle";
import { VideoPlayer } from "@/components/video-player";
import { videoLessonsApi } from "@/lib/endpoints";

/**
 * Видео-разборы преподавателей. Раньше разборы публиковались, но у ученика
 * не было страницы, где их посмотреть.
 */
export default function StudentVideosPage() {
  const { data: videos, isLoading } = useQuery({
    queryKey: ["student-videos"],
    queryFn: videoLessonsApi.listForStudent,
  });

  return (
    <div>
      <PageHeader title="Видео-разборы" subtitle="Записи разборов от ваших преподавателей." />

      <div className="px-6 pb-10 md:px-10">
        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}

        {videos?.length === 0 && (
          <TurtleEmpty
            pose="read"
            title="Разборов пока нет"
            hint="Когда преподаватель опубликует запись, она появится здесь."
          />
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          {videos?.map((v) => (
            <article key={v.id} className="sheet p-4">
              <VideoPlayer url={v.videoUrl} title={v.title} />
              <h3 className="mt-3 font-display font-bold">{v.title}</h3>
              <p className="mt-0.5 text-xs text-text-muted">
                {v.teacher?.fullName && `${v.teacher.fullName} · `}
                {new Date(v.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}
              </p>
              {v.description && (
                <p className="mt-2 whitespace-pre-wrap text-sm text-foreground/80">{v.description}</p>
              )}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
