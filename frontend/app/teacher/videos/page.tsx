"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Film, Link2, Trash2, Upload, X } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { VideoPlayer } from "@/components/video-player";
import { videoLessonsApi } from "@/lib/endpoints";
import { uploadVideo } from "@/lib/uploads";
import { describeVideoLink } from "@/lib/video";

type Mode = "link" | "file";

const MAX_VIDEO_MB = 500;

function errorText(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { message?: string | string[] } } })?.response
    ?.data?.message;
  return Array.isArray(message) ? message.join(", ") : (message ?? fallback);
}

export default function TeacherVideosPage() {
  const queryClient = useQueryClient();
  const { data: videos, isLoading } = useQuery({
    queryKey: ["teacher-videos"],
    queryFn: videoLessonsApi.listOwn,
  });

  const [mode, setMode] = useState<Mode>("link");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<{ url: string; name: string } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const linkKind = link.trim() ? describeVideoLink(link) : null;
  const videoUrl = mode === "link" ? link.trim() : (file?.url ?? "");

  async function pickFile(picked: File) {
    setUploadError(null);
    if (picked.size > MAX_VIDEO_MB * 1024 * 1024) {
      setUploadError(`Файл больше ${MAX_VIDEO_MB} МБ — загрузите видео на YouTube, Rutube или VK и вставьте ссылку`);
      return;
    }
    setProgress(0);
    try {
      const uploaded = await uploadVideo(picked, setProgress);
      setFile({ url: uploaded.url, name: uploaded.originalName });
    } catch (error) {
      setUploadError(errorText(error, "Не удалось загрузить видео"));
    } finally {
      setProgress(null);
    }
  }

  const create = useMutation({
    mutationFn: () =>
      videoLessonsApi.create({
        title: title.trim(),
        description: description.trim() || undefined,
        videoUrl,
      }),
    onSuccess: () => {
      setTitle("");
      setDescription("");
      setLink("");
      setFile(null);
      void queryClient.invalidateQueries({ queryKey: ["teacher-videos"] });
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => videoLessonsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["teacher-videos"] }),
  });

  const canSubmit = title.trim() && videoUrl && progress === null && !create.isPending;

  return (
    <div>
      <PageHeader
        title="Видео-разборы"
        subtitle="Записи разборов для ваших учеников — они видят их у себя в разделе «Видео-разборы»."
      />

      <div className="px-6 pb-10 md:px-10">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) create.mutate();
          }}
          className="sheet max-w-2xl space-y-4 p-5"
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="Название разбора, например «Задание 13: тригонометрия»"
            className="w-full rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />

          {/* Два способа добавить видео — переключатель, а не два поля сразу */}
          <div
            role="tablist"
            aria-label="Как добавить видео"
            className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-muted p-1"
          >
            {(
              [
                { id: "link", label: "Ссылка", icon: Link2 },
                { id: "file", label: "Файл с компьютера", icon: Upload },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                onClick={() => setMode(id)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold transition-colors ${
                  mode === id ? "bg-surface text-primary shadow-sm" : "text-text-muted hover:text-foreground"
                }`}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>

          {/* key — разные элементы для двух режимов: иначе React переиспользует
              одно и то же <input>, и поле ссылки превращается в поле файла */}
          {mode === "link" ? (
            <div key="link">
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                type="url"
                inputMode="url"
                placeholder="https://youtube.com/…, https://rutube.ru/…, https://vk.com/video…"
                className="w-full rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              {link.trim() && (
                <p className={`mt-1.5 text-xs ${linkKind ? "text-mint" : "text-text-muted"}`}>
                  {linkKind
                    ? `Распознано: ${linkKind} — видео будет встроено прямо в страницу`
                    : "Ссылку не удалось распознать как видео — ученик увидит кнопку «Открыть видео»"}
                </p>
              )}
            </div>
          ) : (
            <div key="file">
              <input
                ref={fileRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) void pickFile(picked);
                  e.target.value = "";
                }}
              />
              {file ? (
                <div className="flex items-center gap-3 rounded-xl bg-[var(--pen-green)]/10 px-3 py-2.5 text-sm">
                  <CheckCircle2 size={16} className="shrink-0 text-mint" />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    aria-label="Убрать файл"
                    className="text-text-muted hover:text-danger"
                  >
                    <X size={15} />
                  </button>
                </div>
              ) : progress !== null ? (
                <div className="rounded-xl bg-surface-muted px-3 py-3">
                  <div className="flex justify-between text-sm">
                    <span>Загружаем видео…</span>
                    <span className="font-display font-bold tabular-nums">
                      {Math.round(progress * 100)}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken">
                    <div
                      className="h-full rounded-full bg-primary transition-[width]"
                      style={{ width: `${Math.round(progress * 100)}%` }}
                    />
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex w-full flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-border-subtle py-6 text-sm text-text-muted transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <Film size={22} />
                  Выбрать видео
                  <span className="text-xs">MP4, MOV или WEBM, до {MAX_VIDEO_MB} МБ</span>
                </button>
              )}
              {uploadError && <p className="mt-1.5 text-xs text-danger">{uploadError}</p>}
            </div>
          )}

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={5000}
            placeholder="Описание (необязательно)"
            rows={2}
            className="w-full rounded-xl border border-border-subtle px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          />

          {create.isError && (
            <p className="text-sm text-danger">{errorText(create.error, "Не удалось опубликовать")}</p>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
          >
            {create.isPending ? "Публикуем…" : "Опубликовать"}
          </button>
        </form>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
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
