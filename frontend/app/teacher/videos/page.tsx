"use client";
import Link from "next/link";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { VideoPlayer } from "@/components/video-player";
import { videoLessonsApi } from "@/lib/endpoints";
export default function TeacherVideosPage() {
  const queryClient = useQueryClient();
  const { data: videos, isLoading } = useQuery({
    queryKey: ["teacher-videos"],
    queryFn: videoLessonsApi.listOwn,
  });

  const remove = useMutation({
    mutationFn: (id: string) => videoLessonsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["teacher-videos"] }),
  });

  return (
    <div>
      <PageHeader
        title="Видеоразборы"
        action={
          <Link className="quick-action" href="/teacher/videos/new">
            + Добавить видео
          </Link>
        }
      />
      <div className="px-4 md:px-10 pb-10">
        <div className="grid gap-4 md:grid-cols-2">
          {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}
          {videos?.map((v) => (
            <div key={v.id} className="sheet p-4">
              <VideoPlayer url={v.videoUrl} title={v.title} />
              <div className="mt-3 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{v.title}</p>
                  {v.description && <p className="mt-1 text-sm text-text-muted">{v.description}</p>}
                  <p className="mt-1 text-xs text-text-muted">
                    {new Date(v.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}
                  </p>
                </div>
                <button
                  onClick={() => remove.mutate(v.id)}
                  disabled={remove.isPending}
                  aria-label={`Удалить «${v.title}»`}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
          {videos?.length === 0 && !isLoading && (
            <p className="text-sm text-text-muted">Пока нет опубликованных разборов.</p>
          )}
        </div>
      </div>
    </div>
  );
}
