/**
 * Примитивы поверхностей.
 *
 * Раньше любой блок был одинаковой карточкой «белый фон + рамка + тень»,
 * из-за чего в интерфейсе не читалась иерархия. Теперь три разных типа,
 * и выбор между ними — это решение о важности блока, а не о стиле.
 */

export function Sheet({
  children,
  className = "",
  accent,
}: {
  children: React.ReactNode;
  className?: string;
  /** Цвет маркерной полосы слева: css-переменная или hex */
  accent?: string;
}) {
  return (
    <div
      className={`sheet p-5 ${accent ? "marked" : ""} ${className}`}
      style={accent ? ({ "--marker-accent": accent } as React.CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}

/** Плитка под крупную цифру: цветная заливка, без рамки и тени */
export function StatTile({
  value,
  label,
  hint,
  tone = "ink",
}: {
  value: string | number;
  label: string;
  hint?: string;
  tone?: "ink" | "blue" | "green" | "yellow" | "coral";
}) {
  const tones: Record<string, { bg: string; value: string; label: string }> = {
    ink: { bg: "bg-surface", value: "text-foreground", label: "text-text-muted" },
    blue: { bg: "bg-[var(--pen-blue)]/10", value: "text-primary", label: "text-text-muted" },
    green: { bg: "bg-[var(--pen-green)]/12", value: "text-mint", label: "text-text-muted" },
    yellow: {
      bg: "bg-[var(--marker-yellow)]/22",
      value: "text-warning",
      label: "text-text-muted",
    },
    coral: { bg: "bg-[var(--marker-coral)]/15", value: "text-coral", label: "text-text-muted" },
  };
  const t = tones[tone];

  return (
    <div className={`tile ${t.bg} p-5`}>
      <p className={`font-display text-[2.1rem] font-extrabold leading-none ${t.value}`}>{value}</p>
      <p className={`mt-2 text-sm font-medium ${t.label}`}>{label}</p>
      {hint && <p className="mt-0.5 text-xs text-text-muted">{hint}</p>}
    </div>
  );
}

/** Заголовок секции внутри листа */
export function SheetTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="font-display text-[1.05rem] font-bold">{children}</h3>;
}

/** Пустое состояние — приглашение к действию, а не просто «ничего нет» */
export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-text-muted">{children}</p>;
}
