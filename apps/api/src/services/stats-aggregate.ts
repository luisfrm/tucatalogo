/**
 * Cron horario de estadísticas (E06, issue #153).
 *
 * Hace UNA consulta a la SQL API de Analytics Engine con los eventos de los
 * dos últimos días UTC (ayer y hoy), agregados por tienda, producto, evento y
 * día con `SUM(_sample_interval * double1)` (corrige el muestreo de AE), y
 * **sobrescribe** esas filas de `product_stats_daily` (UPSERT que fija los
 * valores, no suma). Idempotente: repetirlo deja los mismos valores.
 *
 * - Solo escribe pares (tienda, producto) válidos en D1: filas de productos
 *   que ya no existen o que no son de esa tienda se omiten sin fallar.
 * - Purga en la misma transacción las filas con `date` de más de 12 meses.
 * - Sin fallback: configuración ausente o inválida, respuesta no-2xx o cuerpo
 *   inválido → log (con `requestId`, sin el token) y la ejecución falla sin
 *   escribir nada.
 */
import { z } from "zod";

import type { Database } from "@tucatalogo/db";
import { statsDaySchema, statsEventTypeSchema } from "@tucatalogo/types";
import type { StatsEventType } from "@tucatalogo/types";

import type { Env } from "../env";
import { AnalyticsSqlError, queryAnalyticsSql } from "../libs/analytics-sql";
import { listProductOwners, replaceDailyStats, type DailyStatsUpsertRow } from "../repositories/stats";

const DAY_MS = 86_400_000;
const LOG_EVENT = "stats.aggregate";
const ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/i;
/** El dataset es también el nombre de la tabla en la SQL: identificador simple. */
const DATASET_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export class StatsAggregateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StatsAggregateError";
  }
}

export interface AggregateStatsOptions {
  fetch: typeof fetch;
  now: Date;
  requestId: string;
}

export interface AggregateStatsResult {
  written: number;
  skipped: number;
  purgeBefore: string;
}

const COUNT_COLUMN: Record<StatsEventType, keyof Pick<DailyStatsUpsertRow, "productViews" | "addToCart" | "whatsappOrders">> = {
  product_view: "productViews",
  add_to_cart: "addToCart",
  whatsapp_order: "whatsappOrders",
};

/** Conteo de la SQL API: número o texto numérico (ClickHouse puede citar enteros). */
const totalSchema = z
  .union([z.number(), z.string().trim().min(1).transform((value) => Number(value))])
  .pipe(z.number().finite().nonnegative());

const aeResponseSchema = z.object({
  data: z.array(
    z.object({
      storeId: z.string().min(1),
      productId: z.string().min(1),
      eventType: statsEventTypeSchema,
      day: statsDaySchema,
      total: totalSchema,
    }),
  ),
});

function utcDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

function utcMidnight(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/** Primer día que se conserva: el mismo día de hace 12 meses (UTC). */
function purgeCutoff(now: Date): string {
  return utcDay(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), now.getUTCDate()));
}

function readConfig(env: Env): { accountId: string; token: string; dataset: string } {
  const invalid: string[] = [];
  const token = env.ANALYTICS_READ_TOKEN;
  const accountId = env.ANALYTICS_ACCOUNT_ID;
  const dataset = env.ANALYTICS_DATASET;
  if (!token) invalid.push("ANALYTICS_READ_TOKEN");
  if (!accountId || !ACCOUNT_ID_PATTERN.test(accountId)) invalid.push("ANALYTICS_ACCOUNT_ID");
  if (!dataset || !DATASET_PATTERN.test(dataset)) invalid.push("ANALYTICS_DATASET");
  if (!token || !accountId || !dataset || invalid.length > 0) {
    throw new StatsAggregateError(
      `Configuración del cron de estadísticas ausente o inválida: ${invalid.join(", ")}`,
    );
  }
  return { accountId, token, dataset };
}

export function buildStatsQuery(dataset: string, fromDay: string): string {
  return [
    "SELECT",
    "  index1 AS storeId,",
    "  blob1 AS productId,",
    "  blob2 AS eventType,",
    "  formatDateTime(timestamp, '%Y-%m-%d') AS day,",
    "  SUM(_sample_interval * double1) AS total",
    `FROM ${dataset}`,
    `WHERE timestamp >= toDateTime('${fromDay} 00:00:00')`,
    "GROUP BY storeId, productId, eventType, day",
    "FORMAT JSON",
  ].join("\n");
}

function parseResponse(raw: unknown, window: ReadonlySet<string>): DailyStatsUpsertRow[] {
  const parsed = aeResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new StatsAggregateError("Respuesta de la SQL API de Analytics Engine inválida");
  }

  const merged = new Map<string, DailyStatsUpsertRow>();
  for (const row of parsed.data.data) {
    if (!window.has(row.day)) {
      throw new StatsAggregateError("Respuesta de la SQL API con un día fuera de la ventana");
    }
    const key = `${row.storeId}\u0000${row.productId}\u0000${row.day}`;
    const current = merged.get(key) ?? {
      storeId: row.storeId,
      productId: row.productId,
      date: row.day,
      productViews: 0,
      addToCart: 0,
      whatsappOrders: 0,
    };
    current[COUNT_COLUMN[row.eventType]] += Math.round(row.total);
    merged.set(key, current);
  }
  return [...merged.values()];
}

export async function aggregateStats(
  env: Env,
  db: Database,
  options: AggregateStatsOptions,
): Promise<AggregateStatsResult> {
  const { requestId, now } = options;
  try {
    const config = readConfig(env);
    const today = utcMidnight(now);
    const fromDay = utcDay(today - DAY_MS);
    const window = new Set([fromDay, utcDay(today)]);

    const raw = await queryAnalyticsSql(
      { accountId: config.accountId, token: config.token },
      buildStatsQuery(config.dataset, fromDay),
      options.fetch,
    );
    const rows = parseResponse(raw, window);

    const owners = await listProductOwners(db, [...new Set(rows.map((row) => row.productId))]);
    const ownerOf = new Map(owners.map((owner) => [owner.productId, owner.storeId]));
    const valid = rows.filter((row) => ownerOf.get(row.productId) === row.storeId);

    const purgeBefore = purgeCutoff(now);
    await replaceDailyStats(db, valid, purgeBefore, now.getTime());

    const result = { written: valid.length, skipped: rows.length - valid.length, purgeBefore };
    console.log(JSON.stringify({ level: "info", requestId, event: LOG_EVENT, ...result }));
    return result;
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        requestId,
        event: LOG_EVENT,
        message: error instanceof Error ? error.message : String(error),
        ...(error instanceof AnalyticsSqlError && error.status ? { status: error.status } : {}),
      }),
    );
    throw error;
  }
}
