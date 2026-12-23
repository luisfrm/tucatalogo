import type { PanelStatsDay } from "@tucatalogo/types";
import { cn } from "@tucatalogo/ui";

import { statsDailyChartLabel, formatStatsDay } from "~/lib/panel-stats";

import { PanelCard } from "./panel-ui";

const WIDTH = 600;
const HEIGHT = 200;
const PAD_LEFT = 34;
const PAD_RIGHT = 12;
const PAD_TOP = 12;
const PAD_BOTTOM = 28;

const SERIES = [
  { key: "productViews", label: "Vistas", text: "text-primary", dot: "bg-primary" },
  { key: "addToCart", label: "Añadidos al carrito", text: "text-success", dot: "bg-success" },
  { key: "whatsappOrders", label: "Pedidos", text: "text-warning", dot: "bg-warning" },
] as const;

function tickIndices(count: number): number[] {
  if (count <= 8) return Array.from({ length: count }, (_, index) => index);
  const last = count - 1;
  return [
    0,
    Math.round(last / 4),
    Math.round(last / 2),
    Math.round((last * 3) / 4),
    last,
  ].filter((value, index, all) => all.indexOf(value) === index);
}

/**
 * Serie diaria del periodo en SVG propio (sin librería de gráficos, issue 155).
 * Usa tokens del panel vía `currentColor`/clases, días legibles y respeta
 * `prefers-reduced-motion` con `motion-reduce:*`.
 */
export function StatsDailyChart({ days }: { days: readonly PanelStatsDay[] }) {
  if (days.length === 0) return null;

  const maxValue = Math.max(
    1,
    ...days.flatMap((day) => [day.productViews, day.addToCart, day.whatsappOrders]),
  );
  const plotWidth = WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const stepX = days.length > 1 ? plotWidth / (days.length - 1) : 0;
  const xAt = (index: number) =>
    days.length > 1 ? PAD_LEFT + index * stepX : PAD_LEFT + plotWidth / 2;
  const yAt = (value: number) => PAD_TOP + plotHeight - (value / maxValue) * plotHeight;
  const baseY = PAD_TOP + plotHeight;
  const dotRadius = days.length <= 10 ? 2.5 : 1.2;

  return (
    <PanelCard>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-heading text-base font-semibold">Actividad diaria</h3>
        <ul className="flex flex-wrap items-center gap-3 text-xs text-text-muted">
          {SERIES.map((series) => (
            <li key={series.key} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("inline-block size-2.5 rounded-full", series.dot)} />
              {series.label}
            </li>
          ))}
        </ul>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={statsDailyChartLabel(days)}
        className="mt-3 h-auto w-full overflow-visible"
      >
        <g className="text-border">
          <line x1={PAD_LEFT} y1={PAD_TOP} x2={WIDTH - PAD_RIGHT} y2={PAD_TOP} stroke="currentColor" strokeWidth={1} />
          <line x1={PAD_LEFT} y1={baseY} x2={WIDTH - PAD_RIGHT} y2={baseY} stroke="currentColor" strokeWidth={1} />
        </g>
        <g className="text-text-muted" fontSize={10}>
          <text x={PAD_LEFT - 6} y={PAD_TOP + 4} textAnchor="end">
            {maxValue}
          </text>
          <text x={PAD_LEFT - 6} y={baseY + 4} textAnchor="end">
            0
          </text>
          {tickIndices(days.length).map((index) => {
            const day = days[index];
            if (!day) return null;
            const anchor =
              index === 0 ? "start" : index === days.length - 1 ? "end" : "middle";
            return (
              <text
                key={day.date}
                x={xAt(index)}
                y={HEIGHT - 8}
                textAnchor={anchor}
                className="fill-text-muted"
              >
                {formatStatsDay(day.date)}
              </text>
            );
          })}
        </g>
        {SERIES.map((series) => {
          const points = days
            .map((day, index) => `${xAt(index)},${yAt(day[series.key])}`)
            .join(" ");
          return (
            <g
              key={series.key}
              className={cn(
                series.text,
                "transition-opacity duration-500 motion-reduce:transition-none",
              )}
            >
              <polyline
                points={points}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {days.map((day, index) => (
                <circle
                  key={day.date}
                  cx={xAt(index)}
                  cy={yAt(day[series.key])}
                  r={dotRadius}
                  fill="currentColor"
                />
              ))}
            </g>
          );
        })}
      </svg>
    </PanelCard>
  );
}
