import { avatarEmoji } from "@/lib/avatar";
import { fileUrl } from "@/lib/file-url";

/** Фото профиля, а если его нет — эмодзи, закреплённое за человеком */
export function Avatar({
  url,
  seed,
  size = 40,
  className = "",
}: {
  url?: string | null;
  seed: string;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.48) };
  if (url) {
    return (
      // Подписанная ссылка API, а не статический файл сайта
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={fileUrl(url)}
        alt=""
        style={style}
        className={`shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }
  return (
    <span style={style} className={`grid shrink-0 place-items-center rounded-full bg-primary/10 ${className}`} aria-hidden>
      {avatarEmoji(seed)}
    </span>
  );
}
