/**
 * Servicio de estadísticas del panel (E06, issue #152).
 *
 * Lee solo D1 (`product_stats_daily`; la ingesta es #153). Reglas:
 * - días UTC; el periodo `7d`/`30d` termina hoy (inclusive) y el anterior es
 *   el bloque de igual longitud inmediatamente previo;
 * - `daily` trae un elemento por día del periodo, con 0 en los días sin filas;
 * - `topProducts` (máx. 5) por vistas desc, sin productos borrados; `thumbUrl`
 *   es la miniatura de la primera imagen o `null` si no tiene (sin placeholder).
 */
import type { Database, Store } from "@tucatalogo/db";
import { STATS_PERIOD_DAYS, STATS_TOP_PRODUCTS_LIMIT } from "@tucatalogo/types";
import type { PanelStats, PanelStatsDay, StatsCounts, StatsPeriod } from "@tucatalogo/types";

import type { Env } from "../env";
import { listImagesForProducts } from "../repositories/product";
import { listStoreDailyStats, listTopProductStats, sumStoreStats } from "../repositories/stats";
import { toMediaImage } from "./product";

const DAY_MS = 86_400_000;

function utcDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

function utcMidnight(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

function counts(row: StatsCounts): StatsCounts {
  return {
    productViews: Number(row.productViews),
    addToCart: Number(row.addToCart),
    whatsappOrders: Number(row.whatsappOrders),
  };
}

export async function getPanelStats(
  env: Env,
  db: Database,
  store: Store,
  period: StatsPeriod,
  now: Date,
): Promise<PanelStats> {
  const length = STATS_PERIOD_DAYS[period];
  const today = utcMidnight(now);
  const fromTime = today - (length - 1) * DAY_MS;
  const from = utcDay(fromTime);
  const to = utcDay(today);
  const previousFrom = utcDay(fromTime - length * DAY_MS);
  const previousTo = utcDay(fromTime - DAY_MS);

  const [totals, previousTotals, dailyRows, topRows] = await Promise.all([
    sumStoreStats(db, store.id, from, to),
    sumStoreStats(db, store.id, previousFrom, previousTo),
    listStoreDailyStats(db, store.id, from, to),
    listTopProductStats(db, store.id, from, to, STATS_TOP_PRODUCTS_LIMIT),
  ]);

  const byDate = new Map(dailyRows.map((row) => [row.date, counts(row)]));
  const daily: PanelStatsDay[] = Array.from({ length }, (_, index) => {
    const date = utcDay(fromTime + index * DAY_MS);
    return { date, ...(byDate.get(date) ?? { productViews: 0, addToCart: 0, whatsappOrders: 0 }) };
  });

  const images = await listImagesForProducts(
    db,
    store.id,
    topRows.map((row) => row.productId),
  );

  return {
    period,
    from,
    to,
    totals: counts(totals),
    previousTotals: counts(previousTotals),
    daily,
    topProducts: topRows.map((row) => {
      const first = images.get(row.productId)?.[0];
      return {
        productId: row.productId,
        name: row.name,
        slug: row.slug,
        thumbUrl: first ? toMediaImage(env, first).thumbUrl : null,
        ...counts(row),
      };
    }),
  };
}
