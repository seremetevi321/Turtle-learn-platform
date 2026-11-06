import Image from "next/image";

/**
 * Логотип. Две версии: тёмная (светлые буквы со свечением) — для чернильных
 * поверхностей, светлая — для бумажных. Версия со свечением обрезана чуть
 * свободнее, поэтому её высота поднята на ~10%: так сами буквы в обеих
 * версиях выглядят одного размера.
 */

const LIGHT = { src: "/logo-light.png", w: 720, h: 205 };
const DARK = { src: "/logo-dark.png", w: 720, h: 225 };

export function Logo({
  /** Высота букв в пикселях */
  height = 28,
  /** true — поверхность всегда тёмная (боковая панель), тема не важна */
  onDark = false,
  className = "",
}: {
  height?: number;
  onDark?: boolean;
  className?: string;
}) {
  if (onDark) {
    return (
      <Image
        src={DARK.src}
        alt="TurtleLearn"
        width={DARK.w}
        height={DARK.h}
        priority
        className={className}
        style={{ height: Math.round(height * 1.1), width: "auto" }}
      />
    );
  }

  // Обе версии в разметке, переключение — через класс темы на <html>:
  // так логотип меняется мгновенно, без ожидания JS.
  return (
    <span className={`inline-flex items-center ${className}`}>
      <Image
        src={LIGHT.src}
        alt="TurtleLearn"
        width={LIGHT.w}
        height={LIGHT.h}
        priority
        className="dark:hidden"
        style={{ height, width: "auto" }}
      />
      <Image
        src={DARK.src}
        alt=""
        aria-hidden
        width={DARK.w}
        height={DARK.h}
        priority
        className="hidden dark:block"
        style={{ height: Math.round(height * 1.1), width: "auto" }}
      />
    </span>
  );
}
