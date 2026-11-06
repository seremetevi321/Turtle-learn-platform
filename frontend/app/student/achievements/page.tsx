"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { achievementsApi } from "@/lib/endpoints";
import { Turtle } from "@/components/turtle";

/**
 * Достижения — единственная «несерьёзная» страница в кабинете, поэтому
 * здесь можно позволить себе приём: открытые достижения выглядят как
 * наклейки, вклеенные в тетрадь (жёлтая заливка, лёгкий наклон),
 * закрытые — как пустые места под них (пунктир). Так видно не только
 * то, что уже есть, но и то, чего ещё нет.
 */

// Наклейки клеят не по линейке — небольшой разброс углов оживляет сетку
const TILT = ["-1.6deg", "1.2deg", "-0.8deg", "1.8deg", "-1.2deg", "0.9deg"];

export default function StudentAchievementsPage() {
  const { data: achievements, isLoading } = useQuery({
    queryKey: ["achievements"],
    queryFn: achievementsApi.list,
  });

  const unlocked = achievements?.filter((a) => a.achieved) ?? [];
  const total = achievements?.length ?? 0;

  return (
    <div>
      <PageHeader
        title="Достижения"
        subtitle="Считаются только по спецработам — пробникам, контрольным и проверочным."
      />

      <div className="px-6 pb-10 md:px-10">
        {/* Счётчик сделан точками, а не ещё одной карточкой со цифрой:
            сразу видно, сколько мест ещё свободно */}
        {total > 0 && (
          <div className="flex flex-wrap items-center gap-4">
            {/* Черепаха отзывается на прогресс: пока пусто — ползёт,
                есть успехи — идёт, всё собрано — радуется */}
            <Turtle
              pose={unlocked.length === total ? "love" : unlocked.length > 0 ? "walk" : "crawl"}
              size={76}
            />
            <p className="font-display text-[2.4rem] font-extrabold leading-none">
              {unlocked.length}
              <span className="text-text-muted">/{total}</span>
            </p>
            <div className="flex gap-1.5 pb-1">
              {achievements?.map((a) => (
                <span
                  key={a.id}
                  title={a.title}
                  className={`h-2.5 w-7 rounded-full ${
                    a.achieved ? "bg-[var(--marker-yellow)]" : "bg-surface-sunken"
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {isLoading && <p className="text-sm text-text-muted">Загружаем…</p>}

        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {achievements?.map((a, i) =>
            a.achieved ? (
              <div
                key={a.id}
                style={{ rotate: TILT[i % TILT.length] }}
                className="tile bg-[var(--marker-yellow)]/30 p-5"
              >
                <div className="flex items-start gap-3">
                  <span className="text-[2.1rem] leading-none">{a.emoji}</span>
                  <div className="min-w-0">
                    <h3 className="font-display text-[1.05rem] font-bold">{a.title}</h3>
                    <p className="mt-1 text-sm text-foreground/70">{a.description}</p>
                  </div>
                </div>
                <p className="mt-4 border-t border-[var(--ink-900)]/10 pt-2.5 text-sm font-semibold text-warning">
                  {a.progressLabel}
                </p>
              </div>
            ) : (
              <div
                key={a.id}
                className="rounded-[18px] border border-dashed border-border-subtle p-5"
              >
                <div className="flex items-start gap-3">
                  <span className="text-[2.1rem] leading-none opacity-25 grayscale">{a.emoji}</span>
                  <div className="min-w-0">
                    <h3 className="font-display text-[1.05rem] font-bold text-foreground/55">
                      {a.title}
                    </h3>
                    <p className="mt-1 text-sm text-text-muted">{a.description}</p>
                  </div>
                </div>
                <p className="mt-4 border-t border-border-subtle pt-2.5 text-sm text-text-muted">
                  {a.progressLabel}
                </p>
              </div>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
