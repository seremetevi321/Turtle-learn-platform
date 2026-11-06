"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MockExamResult } from "@/lib/endpoints";

export function MockExamChart({
  data,
  targetScore,
}: {
  data: MockExamResult[];
  targetScore?: number;
}) {
  // Считаем в процентах от максимума работы: у пробника с критериями
  // максимум — сумма критериев (первичный балл), и сравнивать такие работы
  // с работой на 100 баллов можно только по доле.
  const points = data
    .filter((d) => d.score !== null)
    .map((d) => {
      const max = d.maxScore ?? (d.scale === "POINTS_5" ? 5 : 100);
      return {
        date: new Date(d.checkedAt).toLocaleDateString("ru-RU", {
          day: "2-digit",
          month: "2-digit",
        }),
        Результат: Math.round(((d.score as number) / max) * 100),
        title: d.title,
      };
    });

  if (points.length === 0) return null;

  return (
    <div className="sheet p-5">
      <h3 className="font-display font-semibold">Прогресс по пробникам</h3>
      <p className="mt-1 text-xs text-text-muted">
        Результаты проверенных пробников по хронологии, в процентах от максимума работы.
        {targetScore ? ` Пунктир — ваша цель: ${targetScore}.` : ""}
      </p>
      <div className="mt-4 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
            <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 12, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
            <YAxis
              domain={[0, 100]}
              unit="%"
              tick={{ fontSize: 12, fill: "var(--text-muted)" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{
                background: "var(--surface)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 12,
                fontSize: 13,
              }}
              formatter={(value) => [`${value}%`, "Результат"] as [string, string]}
            />
            {targetScore && (
              <ReferenceLine
                y={targetScore}
                stroke="var(--color-accent-coral)"
                strokeDasharray="4 4"
                label={{ value: `Цель ${targetScore}`, fontSize: 11, fill: "var(--color-accent-coral)" }}
              />
            )}
            <Line
              type="monotone"
              dataKey="Результат"
              stroke="var(--color-primary)"
              strokeWidth={2.5}
              dot={{ r: 4, fill: "var(--color-primary)" }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
