import Image from "next/image";

/**
 * Маскот кабинета ученика.
 *
 * Черепаха живёт только на стороне ученика: у преподавателя кабинет
 * остаётся спокойным рабочим инструментом. Поза — это не украшение,
 * а состояние экрана: пусто — спит, всё сдано — радуется, нечего
 * показать — держит табличку. Поэтому имя позы выбирается по смыслу,
 * а не «какая симпатичнее».
 */

export type TurtlePose =
  | "wave" // приветствие
  | "peek" // выглядывает из-за края блока
  | "walk" // идёт вперёд
  | "sleep" // пусто, ничего не запланировано
  | "shell" // спрятался в панцирь
  | "sign" // держит пустую табличку
  | "read" // читает, материалы и задания
  | "dash" // плывёт, движение к цели
  | "love" // доволен, всё сделано
  | "crawl" // не спеша ползёт
  | "point"; // показывает указкой

const SIZES: Record<TurtlePose, { w: number; h: number }> = {
  wave: { w: 296, h: 340 },
  peek: { w: 325, h: 303 },
  walk: { w: 317, h: 340 },
  sleep: { w: 340, h: 250 },
  shell: { w: 218, h: 323 },
  sign: { w: 322, h: 314 },
  read: { w: 262, h: 332 },
  dash: { w: 340, h: 245 },
  love: { w: 283, h: 296 },
  crawl: { w: 328, h: 266 },
  point: { w: 318, h: 306 },
};

export function Turtle({
  pose,
  /** Высота картинки в пикселях */
  size = 96,
  className = "",
}: {
  pose: TurtlePose;
  size?: number;
  className?: string;
}) {
  const { w, h } = SIZES[pose];
  return (
    <Image
      src={`/turtles/${pose}.png`}
      alt=""
      aria-hidden
      width={w}
      height={h}
      className={`select-none ${className}`}
      style={{ height: size, width: "auto" }}
    />
  );
}

/**
 * Пустое состояние с маскотом: картинка, строка и, если есть куда вести,
 * подсказка о следующем шаге. Пустой экран — это приглашение,
 * а не сообщение об ошибке.
 */
export function TurtleEmpty({
  pose = "sleep",
  title,
  hint,
  size = 110,
}: {
  pose?: TurtlePose;
  title: string;
  hint?: string;
  size?: number;
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <Turtle pose={pose} size={size} />
      <div>
        <p className="font-display font-bold">{title}</p>
        {hint && <p className="mt-1 text-sm text-text-muted">{hint}</p>}
      </div>
    </div>
  );
}
