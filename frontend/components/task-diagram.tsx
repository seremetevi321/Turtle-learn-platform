import type { MathDiagram } from "@/lib/bank";
import { memo } from "react";

// Условие остаётся самодостаточным и для экранных дикторов. Здесь только
// геометрия из чисел, без разметки или ссылок из базы.
export const TaskDiagram = memo(function TaskDiagram({ diagram }: { diagram: MathDiagram }) {
  return (
    <div
      aria-hidden="true"
      className="mx-auto max-w-lg rounded-xl border border-border-subtle bg-surface-muted p-2"
    >
      {diagram.kind === "series" ? (
        <Series {...diagram} />
      ) : diagram.kind === "functions" ? (
        <Functions {...diagram} />
      ) : (
        <Geometry {...diagram} />
      )}
    </div>
  );
});

function Series({ values, labels, unit }: Extract<MathDiagram, { kind: "series" }>) {
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const points = values.map((value, i) => ({
    x: 36 + i * (288 / (values.length - 1)),
    y: 121 - ((value - min) / range) * 84,
  }));
  return (
    <svg viewBox="0 0 360 162" className="mx-auto w-full max-w-sm" fontSize="13" fill="currentColor">
      <text x="5" y="15" fontWeight="600">
        {unit}
      </text>
      {[37, 65, 93, 121].map((y) => (
        <path key={y} d={`M20 ${y} H340`} stroke="currentColor" opacity=".14" strokeDasharray="4 4" />
      ))}
      <polyline
        points={points.map(({ x, y }) => `${x},${y}`).join(" ")}
        fill="none"
        stroke="var(--pen-blue)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {points.map(({ x, y }, i) => (
        <g key={labels[i]} textAnchor="middle">
          <circle cx={x} cy={y} r="4" fill="var(--pen-blue)" />
          <text x={x} y={y - 10} fontWeight="700">
            {values[i]}
          </text>
          <text x={x} y="151">
            {labels[i]}
          </text>
        </g>
      ))}
    </svg>
  );
}

function Functions({ curved, intercept, slope }: Extract<MathDiagram, { kind: "functions" }>) {
  const scaleY = 24 / intercept;
  const extent = curved ? Math.sqrt(3 * intercept) : (3 * intercept) / slope;
  return (
    <div className="grid grid-cols-3 gap-1">
      {["А", "Б", "В"].map((label, index) => {
        const offset = index === 2 ? -intercept : intercept;
        const coefficient = index === 1 ? -slope : slope;
        const points = Array.from({ length: 97 }, (_, j) => {
          const x = ((j - 48) * extent) / 48;
          const y = coefficient * (curved ? x * x : x) + offset;
          return `${12 + j},${72 - y * scaleY}`;
        });
        return (
          <div className="text-center font-bold" key={label}>
            {label}
            <svg
              viewBox="0 0 120 144"
              className="mx-auto w-full max-w-36 overflow-hidden"
              fill="currentColor"
              fontSize="14"
            >
              <path
                d="M5 72H116l-5 -3m5 3l-5 3M60 138V6l-3 5m3 -5l3 5"
                fill="none"
                stroke="currentColor"
                opacity=".6"
              />
              <text x="67" y="15">
                y
              </text>
              <text x="106" y="89">
                x
              </text>
              <polyline points={points.join(" ")} fill="none" stroke="var(--pen-blue)" strokeWidth="2.5" />
              <circle cx="60" cy={72 - offset * scaleY} r="3.5" fill="var(--pen-blue)" />
              <text
                x={index === 1 ? 68 : 52}
                y={72 - offset * scaleY + (curved && index === 0 ? 16 : -7)}
                textAnchor={index === 1 ? "start" : "end"}
                stroke="var(--surface-muted)"
                paintOrder="stroke"
                strokeWidth="4"
              >
                {offset}
              </text>
            </svg>
          </div>
        );
      })}
    </div>
  );
}

function Geometry({ kind, width, height }: Extract<MathDiagram, { width: number }>) {
  const scale = Math.min(290 / width, 156 / height);
  const w = width * scale,
    h = height * scale;
  const route = kind === "route",
    triangle = kind === "triangle";
  const x = triangle ? 2 * scale : w;
  const points: [number, number, string][] = triangle
    ? [
        [0, h, "A"],
        [w, h, "B"],
        [x, 0, "C"],
      ]
    : [
        [0, h, route ? "А" : "A"],
        [w, 0, route ? "В" : "B"],
        [w / 2, h / 2, "М"],
      ];
  if (route) points.push([w, h, "Б"]);
  return (
    <svg
      viewBox={`-32 -26 ${w + 64} ${h + 54}`}
      className="mx-auto max-h-60 w-full"
      fontSize="14"
      fill="currentColor"
    >
      {!route && (
        <path
          d={[
            ...Array.from({ length: width + 1 }, (_, i) => `M${i * scale} 0V${h}`),
            ...Array.from({ length: height + 1 }, (_, i) => `M0 ${i * scale}H${w}`),
          ].join(" ")}
          stroke="currentColor"
          opacity=".2"
          strokeWidth=".7"
        />
      )}
      <path
        d={triangle || route ? `M0 ${h} H${w} L${x} 0 Z` : `M0 ${h} L${w} 0`}
        stroke="var(--pen-blue)"
        strokeWidth="2"
        fill="var(--pen-blue)"
        fillOpacity=".08"
      />
      {route && (
        <>
          <text x={w / 2} y={h + 18} textAnchor="middle">
            {width} км
          </text>
          <text x={w + 17} y={h / 2} textAnchor="middle" transform={`rotate(-90 ${w + 17} ${h / 2})`}>
            {height} км
          </text>
          <path d={`M${w - 10} ${h}v-10h10`} fill="none" stroke="currentColor" />
        </>
      )}
      {points.map(([cx, cy, label]) => (
        <g key={label}>
          <circle cx={cx} cy={cy} r="3.5" fill="var(--pen-blue)" />
          <text
            x={cx + (cx === 0 ? -12 : cy === h / 2 ? -14 : 10)}
            y={cy + (cy === h ? 16 : -6)}
            textAnchor="middle"
            fontWeight="bold"
          >
            {label}
          </text>
        </g>
      ))}
    </svg>
  );
}
