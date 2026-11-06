import { ExpandableText } from "@/components/expandable-text";
import { fileUrl } from "@/lib/file-url";

export interface ShowcaseCardData {
  id: string;
  fullName: string;
  photoUrl: string | null;
  subjects: string[];
  headline: string | null;
  description: string;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/**
 * Карточка преподавателя на главной. Та же разметка показывается
 * руководителю как предпросмотр, поэтому без хуков и запросов.
 */
export function ShowcaseCardView({ card, muted = false }: { card: ShowcaseCardData; muted?: boolean }) {
  return (
    <article className={`sheet flex h-full flex-col overflow-hidden ${muted ? "opacity-60" : ""}`}>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-muted">
        {card.photoUrl ? (
          // Адрес фото — подписанная ссылка API, а не статический файл сайта
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={fileUrl(card.photoUrl)}
            alt={card.fullName}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="paper-grid grid h-full w-full place-items-center">
            <span className="grid h-20 w-20 place-items-center rounded-full bg-[var(--marker-yellow)] font-display text-2xl font-extrabold text-[var(--ink-900)]">
              {initials(card.fullName) || "?"}
            </span>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-xl font-extrabold leading-tight">{card.fullName}</h3>
        {card.headline && <p className="mt-1 text-sm text-text-muted">{card.headline}</p>}
        {card.subjects.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Предметы">
            {card.subjects.map((s) => (
              <li key={s} className="rounded-lg bg-[var(--pen-blue)]/10 px-2.5 py-1 text-xs font-semibold text-primary">
                {s}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <ExpandableText text={card.description} />
        </div>
      </div>
    </article>
  );
}
