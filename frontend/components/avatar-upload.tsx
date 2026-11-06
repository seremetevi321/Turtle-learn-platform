"use client";

import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Avatar } from "@/components/avatar";
import { uploadFile } from "@/lib/uploads";
import { shrinkImage } from "@/lib/shrink-image";
import { apiError } from "@/lib/bank";

/**
 * Фото профиля: выбрать картинку → она уменьшается до 400 px, загружается
 * и сразу сохраняется в профиле (onSave получает путь или null).
 */
export function AvatarUpload({
  url,
  seed,
  onSave,
}: {
  url: string | null;
  seed: string;
  onSave: (path: string | null) => Promise<unknown>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const change = useMutation({
    mutationFn: async (file: File | null) => {
      if (!file) return onSave(null);
      const uploaded = await uploadFile(await shrinkImage(file, 400));
      return onSave(uploaded.url.split("?")[0]);
    },
  });

  return (
    <div className="flex items-center gap-4">
      <Avatar url={url} seed={seed} size={64} />
      <div className="flex flex-col items-start gap-1">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) change.mutate(file);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={change.isPending}
          className="text-sm font-semibold text-primary hover:underline disabled:opacity-60"
        >
          {change.isPending ? "Загружаем…" : url ? "Сменить фото" : "Загрузить фото"}
        </button>
        {url && !change.isPending && (
          <button type="button" onClick={() => change.mutate(null)} className="text-xs text-text-muted hover:text-danger">
            Убрать фото
          </button>
        )}
        {change.isError && <span className="text-xs text-danger">{apiError(change.error, "Не получилось загрузить")}</span>}
      </div>
    </div>
  );
}
