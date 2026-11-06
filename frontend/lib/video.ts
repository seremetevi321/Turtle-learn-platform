/**
 * Что за видео лежит по ссылке и как его показывать.
 *
 * Раньше любая ссылка вставлялась в <video src>, а он умеет проигрывать
 * только сами видеофайлы — ссылки на YouTube, Rutube и VK показывали
 * пустой чёрный прямоугольник. Ссылки хостингов превращаются в адрес их
 * встраиваемого плеера; файл — в обычный плеер; остальное — в ссылку.
 */
export type VideoSource =
  | { kind: "file"; src: string }
  | { kind: "embed"; src: string; provider: "YouTube" | "Rutube" | "VK Видео" }
  | { kind: "link"; href: string };

const FILE_RE = /\.(mp4|webm|mov|m4v)(\?|$)/i;

function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\.|^m\./, "");
  if (host === "youtu.be") return url.pathname.slice(1).split("/")[0] || null;
  if (host === "youtube.com" || host === "music.youtube.com") {
    if (url.pathname === "/watch") return url.searchParams.get("v");
    const match = url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/);
    return match?.[1] ?? null;
  }
  return null;
}

function rutubeId(url: URL): string | null {
  if (!url.hostname.endsWith("rutube.ru")) return null;
  const match = url.pathname.match(/^\/(?:video|shorts|play\/embed)\/([a-f0-9]{20,})/i);
  return match?.[1] ?? null;
}

/** vk.com/video-123_456, vkvideo.ru/video-123_456, а также …?z=video-123_456 */
function vkIds(url: URL): { oid: string; id: string } | null {
  if (!/(^|\.)(vk\.com|vkvideo\.ru|vk\.ru)$/.test(url.hostname)) return null;
  const source = `${url.pathname}?${url.searchParams.get("z") ?? ""}`;
  const match = source.match(/(?:video|clip)(-?\d+)_(\d+)/);
  return match ? { oid: match[1], id: match[2] } : null;
}

export function parseVideo(raw: string, resolve: (url: string) => string): VideoSource {
  // Загруженный на платформу файл — путь /uploads/… с подписью
  if (raw.startsWith("/")) return { kind: "file", src: resolve(raw) };

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { kind: "link", href: raw };
  }

  const yt = youtubeId(url);
  if (yt) {
    // Домен без cookie: YouTube не ставит отслеживающие cookie, пока не нажали «Пуск»
    return { kind: "embed", provider: "YouTube", src: `https://www.youtube-nocookie.com/embed/${yt}` };
  }
  const rt = rutubeId(url);
  if (rt) return { kind: "embed", provider: "Rutube", src: `https://rutube.ru/play/embed/${rt}` };

  const vk = vkIds(url);
  if (vk) {
    return {
      kind: "embed",
      provider: "VK Видео",
      src: `https://vk.com/video_ext.php?oid=${vk.oid}&id=${vk.id}&hd=2`,
    };
  }

  if (FILE_RE.test(url.pathname)) return { kind: "file", src: raw };
  return { kind: "link", href: raw };
}

/** Распознаётся ли ссылка как видео, которое можно показать на странице */
export function describeVideoLink(raw: string): string | null {
  const source = parseVideo(raw.trim(), (u) => u);
  if (source.kind === "embed") return source.provider;
  if (source.kind === "file") return "видеофайл";
  return null;
}
