/**
 * Абсолютный адрес загруженного файла. Без зависимостей от клиента —
 * подходит и для серверных компонентов (главная страница).
 */
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export function fileUrl(path: string): string {
  return path.startsWith("/") ? `${API_URL}${path}` : path;
}
