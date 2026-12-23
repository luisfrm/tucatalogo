/**
 * Ingesta de eventos del storefront (E06, issue #153).
 *
 * Reglas que viven aquí y no en el route:
 * - el `storeId` es siempre el de la tienda resuelta del slug (nunca del body);
 * - todo o nada: si algún `productId` no existe, es de otra tienda o está
 *   borrado, el lote entero es 400 y no se escribe nada en Analytics Engine;
 * - pre-agregado: un data point por (producto, evento) con el conteo, así un
 *   lote de 50 eventos cuesta como mucho 50 escrituras (y casi siempre menos);
 * - sin datos personales: el data point lleva solo storeId (index), productId
 *   y tipo de evento (blobs) y el conteo (double).
 */
import type { Database, Store } from "@tucatalogo/db";
import type { StatsEventBatch, StatsEventType } from "@tucatalogo/types";

import type { Env } from "../env";
import { AppError } from "../errors";
import { listLiveStoreProductIds } from "../repositories/stats";

export interface StatsDataPoint {
  indexes: [string];
  blobs: [string, StatsEventType];
  doubles: [number];
}

/** Agrupa el lote por (producto, evento) conservando el orden de aparición. */
export function aggregateStatsEvents(storeId: string, batch: StatsEventBatch): StatsDataPoint[] {
  const counts = new Map<string, StatsDataPoint>();
  for (const event of batch.events) {
    const key = `${event.productId}\u0000${event.type}`;
    const point = counts.get(key);
    if (point) {
      point.doubles[0] += 1;
    } else {
      counts.set(key, { indexes: [storeId], blobs: [event.productId, event.type], doubles: [1] });
    }
  }
  return [...counts.values()];
}

/** Binding obligatorio: si falta es configuración rota → 503 + log (regla 10). */
function statsDataset(env: Env, requestId: string): AnalyticsEngineDataset {
  const dataset = (env as Partial<Env>).STATS_EVENTS;
  if (!dataset) {
    console.error(
      JSON.stringify({
        level: "error",
        requestId,
        event: "stats.ingest",
        message: "Falta el binding STATS_EVENTS (Analytics Engine)",
      }),
    );
    throw new AppError("SERVICE_UNAVAILABLE", "Servicio no disponible. Inténtalo más tarde.");
  }
  return dataset;
}

export async function ingestStatsEvents(
  env: Env,
  db: Database,
  store: Store,
  batch: StatsEventBatch,
  requestId: string,
): Promise<{ ok: true }> {
  const dataset = statsDataset(env, requestId);

  const productIds = [...new Set(batch.events.map((event) => event.productId))];
  const live = new Set(await listLiveStoreProductIds(db, store.id, productIds));
  const unknown = productIds.filter((id) => !live.has(id));
  if (unknown.length > 0) {
    throw new AppError("VALIDATION_ERROR", "Algún producto del lote no está disponible.", [
      { path: "events", message: "Algún producto no existe en esta tienda." },
    ]);
  }

  for (const point of aggregateStatsEvents(store.id, batch)) {
    dataset.writeDataPoint(point);
  }
  return { ok: true };
}
