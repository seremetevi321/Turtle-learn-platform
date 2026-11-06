import { api } from "./api";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** backend возвращает относительный путь ("/uploads/xxx") — здесь дополняем его адресом API */
export function resolveFileUrl(url: string): string {
  return url.startsWith("/") ? `${API_URL}${url}` : url;
}

export async function uploadFile(file: File): Promise<{ url: string; originalName: string }> {
  const formData = new FormData();
  formData.append("file", file);
  // Content-Type не выставляем вручную — браузер сам подставит правильный boundary для FormData
  const res = await api.post<{ url: string; originalName: string }>("/uploads", formData);
  return res.data;
}

/**
 * Загрузка видео-разбора: отдельный маршрут с лимитом 500 МБ.
 * onProgress получает долю от 0 до 1 — большой файл грузится заметное время,
 * и без индикатора кажется, что всё зависло.
 */
export async function uploadVideo(
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<{ url: string; originalName: string }> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await api.post<{ url: string; originalName: string }>("/uploads/video", formData, {
    onUploadProgress: (event) => {
      if (event.total) onProgress?.(event.loaded / event.total);
    },
  });
  return res.data;
}
