import type { NextConfig } from "next";

/**
 * Адрес API известен на этапе сборки (NEXT_PUBLIC_API_URL): с него сайт
 * берёт данные, файлы и сокеты чата и доски. Всё остальное — со своего
 * домена. Так внедрённый чужой скрипт не сможет ни загрузиться с другого
 * сервера, ни отправить туда токен из хранилища браузера.
 */
const api = new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000");
const apiOrigin = api.origin;
const wsOrigin = `${api.protocol === "https:" ? "wss:" : "ws:"}//${api.host}`;
const isDev = process.env.NODE_ENV !== "production";

/**
 * Шрифты доски лежат у нас (public/excalidraw-assets), но Excalidraw всегда
 * дописывает запасной адрес на esm.sh, и браузер проверяет его заранее —
 * без разрешения в консоли сотни ошибок. Скачивается запасной файл, только
 * если свой не загрузился. Разрешение действует лишь на странице доски.
 */
const BOARD_FONT_FALLBACK = "https://esm.sh";

const buildCsp = (fontExtra = "") => [
  "default-src 'self'",
  // Next.js встраивает небольшие скрипты в страницу; eval нужен только в разработке
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${apiOrigin}`,
  `media-src 'self' blob: ${apiOrigin}`,
  `font-src 'self' data:${fontExtra}`,
  `connect-src 'self' ${apiOrigin} ${wsOrigin}${isDev ? " ws: http://localhost:*" : ""}`,
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: buildCsp() },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  // Отдельная сборка со всеми зависимостями — только для Docker-образа
  // (NEXT_OUTPUT=standalone в Dockerfile); обычный `npm start` её не требует
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // последнее совпадение перекрывает первое (так задумано в Next.js)
      {
        source: "/board/:path*",
        headers: [{ key: "Content-Security-Policy", value: buildCsp(` ${BOARD_FONT_FALLBACK}`) }],
      },
    ];
  },
};

export default nextConfig;
