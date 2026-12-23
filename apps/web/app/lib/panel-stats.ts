import { statsPeriodSchema } from "@tucatalogo/types";
import type {
  PanelStatsDay,
  PanelStatsTopProduct,
  StatsCounts,
  StatsPeriod,
} from "@tucatalogo/types";

import { panelHref } from "./urls";

/**
 * Helpers puros del bloque de estadísticas V1 del panel (issue 155).
 * Sin red ni DOM: se prueban en Vitest.
 */

export const DEFAULT_STATS_PERIOD: StatsPeriod = "7d";

export const STATS_PERIOD_LABELS: Record<StatsPeriod, string> = {
  "7d": "7 días",
  "30d": "30 días",
};

/**
 * Lee `?period=7d|30d`. Vacío o inválido cae a `7d`: el selector del dashboard
 * no es un formulario y un query viejo o manipulado no debe romper la página
 * (se normaliza a la opción por defecto, igual que el orden del catálogo).
 */
export function readStatsPeriod(search: string): StatsPeriod {
  const raw = new URLSearchParams(search).get("period");
  if (raw === null) return DEFAULT_STATS_PERIOD;
  const parsed = statsPeriodSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_STATS_PERIOD;
}

/** Enlace del selector: 7d es el valor por defecto y va sin `period`. */
export function statsPeriodHref(period: StatsPeriod, siteId: string | null = null): string {
  return panelHref("", {
    siteId,
    query: { period: period === DEFAULT_STATS_PERIOD ? null : period },
  });
}

export type StatsVariationTone = "positive" | "negative" | "neutral";

export interface StatsVariation {
  text: string;
  tone: StatsVariationTone;
}

/** Porcentaje legible en español: coma decimal, sin ceros de más (`12,5 %`, `25 %`). */
export function formatStatsPercent(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const text = String(rounded).replace(".", ",");
  return `${text} %`;
}

/**
 * Variación porcentual del periodo frente al anterior. Si el periodo anterior
 * es 0 no hay porcentaje honesto: «—» neutro (criterio 3).
 */
export function statsVariation(current: number, previous: number): StatsVariation {
  if (previous <= 0) return { text: "—", tone: "neutral" };
  const rounded = Math.round(((current - previous) / previous) * 1000) / 10;
  if (rounded === 0) return { text: "0 %", tone: "neutral" };
  const sign = rounded > 0 ? "+" : "−";
  return {
    text: `${sign}${formatStatsPercent(Math.abs(rounded))}`,
    tone: rounded > 0 ? "positive" : "negative",
  };
}

/** Conversión vistas→pedidos; sin vistas responde «—» (no un 0 % engañoso). */
export function statsConversionLabel(totals: StatsCounts): string {
  if (totals.productViews <= 0) return "—";
  return formatStatsPercent((totals.whatsappOrders / totals.productViews) * 100);
}

export function isStatsEmpty(totals: StatsCounts): boolean {
  return totals.productViews === 0 && totals.addToCart === 0 && totals.whatsappOrders === 0;
}

/** Top 5 por vistas descendente (orden del dueño 2026-12-22), con corte defensivo. */
export function rankTopProducts(products: readonly PanelStatsTopProduct[]): PanelStatsTopProduct[] {
  return [...products]
    .sort((left, right) => right.productViews - left.productViews)
    .slice(0, 5);
}

/** `YYYY-MM-DD` (UTC) → `DD/MM` sin pasar por la zona horaria local. */
export function formatStatsDay(date: string): string {
  const [, month = "", day = ""] = date.split("-");
  return `${day}/${month}`;
}

/** Descripción accesible del SVG de serie diaria (las tres series del gráfico). */
export function statsDailyChartLabel(days: readonly PanelStatsDay[]): string {
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return "Serie diaria sin datos.";
  let views = 0;
  let addToCart = 0;
  let orders = 0;
  let peak = first;
  for (const day of days) {
    views += day.productViews;
    addToCart += day.addToCart;
    orders += day.whatsappOrders;
    if (day.productViews > peak.productViews) peak = day;
  }
  const viewsLabel = views === 1 ? "1 vista" : `${views} vistas`;
  const cartLabel =
    addToCart === 1 ? "1 añadido al carrito" : `${addToCart} añadidos al carrito`;
  const ordersLabel = orders === 1 ? "1 pedido" : `${orders} pedidos`;
  return `Serie diaria del ${formatStatsDay(first.date)} al ${formatStatsDay(last.date)}: ${viewsLabel}, ${cartLabel} y ${ordersLabel}; máximo de vistas ${peak.productViews} el ${formatStatsDay(peak.date)}.`;
}
