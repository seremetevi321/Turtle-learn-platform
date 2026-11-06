import type { ShowcaseCardData } from "@/components/showcase-card";

/**
 * Адрес API со стороны сервера сайта. В Docker это внутреннее имя сервиса
 * (API_INTERNAL_URL), снаружи — тот же адрес, что у браузера.
 */
const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/**
 * Карточки витрины для главной. Страница пересобирается раз в минуту, а не
 * на каждый визит. Если API недоступен (например, во время сборки), раздел
 * просто не показывается — главная от этого не ломается.
 */
export async function getShowcase(): Promise<ShowcaseCardData[]> {
  try {
    const res = await fetch(`${API}/public/showcase`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    return Array.isArray(data) ? (data as ShowcaseCardData[]) : [];
  } catch {
    return [];
  }
}
