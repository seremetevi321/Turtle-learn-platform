"use client";

import { useQuery } from "@tanstack/react-query";
import { Sheet, SheetTitle, StatTile } from "@/components/surfaces";
import { statsApi, type StudentStats, type TopicStat } from "@/lib/endpoints";

/**
 * Успеваемость: сводка, динамика и — главное — пробелы.
 *
 * Средний балл сам по себе почти ничего не говорит: «72%» не подсказывает,
 * что делать дальше. Поэтому рядом стоят темы, отсортированные от худшей:
 * это и есть ответ на вопрос «что повторить».
 */
export function StudentStatsPanel({
  /** Статистика по конкретной паре (кабинет преподавателя) */
  linkId,
}: {
  linkId?: string;
}) {
  const { data, isLoading } = useQuery({
    queryKey: linkId ? ["stats", linkId] : ["stats", "me"],
    queryFn: () => (linkId ? statsApi.forLink(linkId) : statsApi.forStudent()),
  });

  if (isLoading) return <p className="text-sm text-text-muted">Считаем…</p>;
  if (!data) return null;

  const hasAnything =
    data.homework.total > 0 || data.specialWork.total > 0 || data.lessons.completed > 0;

  if (!hasAnything) {
    return (
      <p className="text-sm text-text-muted">
        Статистика появится после первых проверенных работ.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <SummaryTiles stats={data} />

      <div className="grid gap-4 md:grid-cols-2">
        <Sheet>
          <SheetTitle>Домашние задания</SheetTitle>
          <dl className="mt-4 space-y-0 text-sm">
            <Row label="Проверено" value={data.homework.checked} />
            <Row label="Ждёт проверки" value={data.homework.submitted} />
            <Row label="Не сдано" value={data.homework.assigned} />
            <Row
              label="Просрочено"
              value={data.homework.overdue}
              tone={data.homework.overdue > 0 ? "danger" : undefined}
            />
            {data.homework.onTimeRate !== null && (
              <Row label="Сдано в срок" value={`${data.homework.onTimeRate}%`} />
            )}
          </dl>
        </Sheet>

        <Sheet>
          <SheetTitle>Занятия</SheetTitle>
          <dl className="mt-4 space-y-0 text-sm">
            <Row label="Проведено" value={data.lessons.completed} />
            <Row label="Впереди" value={data.lessons.upcoming} />
            <Row
              label="Отменено"
              value={data.lessons.cancelled}
              tone={data.lessons.cancelled > 0 ? "danger" : undefined}
            />
          </dl>
        </Sheet>
      </div>

      <TopicsPanel topics={data.topics} untouched={data.untouchedTopics} />
    </div>
  );
}

function SummaryTiles({ stats }: { stats: StudentStats }) {
  const { specialWork, homework } = stats;
  const delta = specialWork.deltaPercent;

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <StatTile
        value={specialWork.averagePercent !== null ? `${specialWork.averagePercent}%` : "—"}
        label="Средний результат"
        hint={`по ${specialWork.checked} проверенным работам`}
        tone="blue"
      />
      <StatTile
        value={specialWork.bestPercent !== null ? `${specialWork.bestPercent}%` : "—"}
        label="Лучший результат"
        tone="green"
      />
      <StatTile
        value={delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta}`}
        label="Динамика, п.п."
        hint="от первой работы к последней"
        tone={delta !== null && delta < 0 ? "coral" : "yellow"}
      />
      {homework.overdue > 0 && (
        <StatTile value={homework.overdue} label="Просроченных домашек" tone="coral" />
      )}
    </div>
  );
}

/**
 * Темы: сверху те, где процент ниже. Порог 60% — не истина в последней
 * инстанции, а граница, ниже которой тему стоит пересмотреть.
 */
function TopicsPanel({
  topics,
  untouched,
}: {
  topics: TopicStat[];
  untouched: string[];
}) {
  if (topics.length === 0 && untouched.length === 0) {
    return (
      <Sheet>
        <SheetTitle>Пробелы по темам</SheetTitle>
        <p className="mt-3 text-sm text-text-muted">
          Добавляйте темы к заданиям и спецработам — тогда здесь будет видно, что
          повторить. Поле «Темы» есть в форме выдачи работы.
        </p>
      </Sheet>
    );
  }

  const weak = topics.filter((t) => t.averagePercent < 60);

  return (
    <Sheet accent={weak.length ? "var(--marker-coral)" : "var(--pen-green)"}>
      <SheetTitle>Пробелы по темам</SheetTitle>
      <p className="mt-1 text-sm text-text-muted">
        {weak.length
          ? `Ниже 60% — ${weak.length} ${weak.length === 1 ? "тема" : "темы"}. С них и стоит начать.`
          : "Слабых тем нет: по всем темам результат выше 60%."}
      </p>

      <ul className="mt-4 space-y-3">
        {topics.map((topic) => (
          <li key={topic.topic}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium">{topic.topic}</span>
              <span className="shrink-0 text-text-muted">
                <span
                  className={`font-display font-bold ${
                    topic.averagePercent < 60
                      ? "text-danger"
                      : topic.averagePercent < 80
                        ? "text-warning"
                        : "text-mint"
                  }`}
                >
                  {topic.averagePercent}%
                </span>{" "}
                · {topic.works}{" "}
                {topic.works === 1 ? "работа" : topic.works < 5 ? "работы" : "работ"}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-sunken">
              <div
                className={`h-full rounded-full ${
                  topic.averagePercent < 60
                    ? "bg-[var(--pen-red)]"
                    : topic.averagePercent < 80
                      ? "bg-[var(--marker-yellow)]"
                      : "bg-[var(--pen-green)]"
                }`}
                style={{ width: `${Math.max(topic.averagePercent, 2)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>

      {untouched.length > 0 && (
        <div className="mt-5 border-t border-border-subtle pt-3">
          <p className="text-sm text-text-muted">Темы без оценённых работ:</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {untouched.map((topic) => (
              <span
                key={topic}
                className="rounded-md bg-surface-muted px-2 py-0.5 text-xs text-text-muted"
              >
                {topic}
              </span>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone?: "danger";
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border-subtle py-2 last:border-0">
      <dt className="text-text-muted">{label}</dt>
      <dd
        className={`font-display font-bold tabular-nums ${tone === "danger" ? "text-danger" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}
