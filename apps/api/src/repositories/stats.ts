/**
 * Repositorio de estadísticas (E06): lee los agregados diarios de
 * `product_stats_daily` (#152), valida productos de la ingesta y escribe los
 * agregados del cron (#153). Las lecturas por tienda filtran por `store_id`:
 * una tienda nunca lee filas de otra (P4). Los días son texto UTC
 * `YYYY-MM-DD`, así que los rangos se comparan como texto.
 */
import { and, asc, desc, eq, gte, lt, lte, sql } from "@tucatalogo/db";

import type { Database } from "@tucatalogo/db";
import { products, productStatsDaily } from "@tucatalogo/db/schema";

export interface StatsCountsRow {
  productViews: number;
  addToCart: number;
  whatsappOrders: number;
}

export interface StatsDayRow extends StatsCountsRow {
  date: string;
}

export interface StatsTopProductRow extends StatsCountsRow {
  productId: string;
  name: string;
  slug: string;
}

const productViewsSum = sql<number>`coalesce(sum(${productStatsDaily.productViews}), 0)`;
const addToCartSum = sql<number>`coalesce(sum(${productStatsDaily.addToCart}), 0)`;
const whatsappOrdersSum = sql<number>`coalesce(sum(${productStatsDaily.whatsappOrders}), 0)`;

function inRange(storeId: string, from: string, to: string) {
  return and(
    eq(productStatsDaily.storeId, storeId),
    gte(productStatsDaily.date, from),
    lte(productStatsDaily.date, to),
  );
}

/** Totales de la tienda en el rango inclusivo `[from, to]` (0 si no hay filas). */
export async function sumStoreStats(
  db: Database,
  storeId: string,
  from: string,
  to: string,
): Promise<StatsCountsRow> {
  const [row] = await db
    .select({
      productViews: productViewsSum,
      addToCart: addToCartSum,
      whatsappOrders: whatsappOrdersSum,
    })
    .from(productStatsDaily)
    .where(inRange(storeId, from, to));
  return row ?? { productViews: 0, addToCart: 0, whatsappOrders: 0 };
}

/** Totales por día con datos en el rango (los días sin filas no aparecen). */
export async function listStoreDailyStats(
  db: Database,
  storeId: string,
  from: string,
  to: string,
): Promise<StatsDayRow[]> {
  return db
    .select({
      date: productStatsDaily.date,
      productViews: productViewsSum,
      addToCart: addToCartSum,
      whatsappOrders: whatsappOrdersSum,
    })
    .from(productStatsDaily)
    .where(inRange(storeId, from, to))
    .groupBy(productStatsDaily.date)
    .orderBy(asc(productStatsDaily.date));
}

/**
 * Productos con actividad en el rango, ordenados por vistas desc y desempate
 * estable (añadidos, pedidos, id). Excluye productos con borrado lógico y
 * exige que el producto sea de la misma tienda.
 */
export async function listTopProductStats(
  db: Database,
  storeId: string,
  from: string,
  to: string,
  limit: number,
): Promise<StatsTopProductRow[]> {
  return db
    .select({
      productId: products.id,
      name: products.name,
      slug: products.slug,
      productViews: productViewsSum,
      addToCart: addToCartSum,
      whatsappOrders: whatsappOrdersSum,
    })
    .from(productStatsDaily)
    .innerJoin(
      products,
      and(eq(products.id, productStatsDaily.productId), eq(products.storeId, productStatsDaily.storeId)),
    )
    .where(and(inRange(storeId, from, to), eq(products.isDeleted, false)))
    .groupBy(products.id, products.name, products.slug)
    .having(sql`${productViewsSum} + ${addToCartSum} + ${whatsappOrdersSum} > 0`)
    .orderBy(desc(productViewsSum), desc(addToCartSum), desc(whatsappOrdersSum), asc(products.id))
    .limit(limit);
}

// ---------------------------------------------------------------------------
// Ingesta (#153)
// ---------------------------------------------------------------------------

/** D1 admite como máximo 100 parámetros por consulta. */
const MAX_IN_LIST = 90;

function inList(values: readonly string[]) {
  return sql`(${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )})`;
}

/**
 * Ids (de `productIds`) que existen en la tienda y no están borrados.
 * UNA sola consulta, filtrada por `store_id`: el lote de ingesta trae como
 * mucho `STATS_EVENT_BATCH_MAX` ids distintos.
 */
export async function listLiveStoreProductIds(
  db: Database,
  storeId: string,
  productIds: readonly string[],
): Promise<string[]> {
  if (productIds.length === 0) return [];
  if (productIds.length > MAX_IN_LIST) {
    throw new Error(`listLiveStoreProductIds admite como máximo ${MAX_IN_LIST} ids`);
  }
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.storeId, storeId),
        eq(products.isDeleted, false),
        sql`${products.id} in ${inList(productIds)}`,
      ),
    );
  return rows.map((row) => row.id);
}

// ---------------------------------------------------------------------------
// Cron de agregación (#153)
// ---------------------------------------------------------------------------

export interface ProductOwnerRow {
  productId: string;
  storeId: string;
}

/**
 * Tienda dueña de cada producto existente (incluye borrados lógicos: siguen
 * existiendo y sus agregados caen en cascada con la tienda). Los ids que no
 * existen no aparecen. Una consulta por bloque de 90 ids.
 */
export async function listProductOwners(
  db: Database,
  productIds: readonly string[],
): Promise<ProductOwnerRow[]> {
  const result: ProductOwnerRow[] = [];
  for (let index = 0; index < productIds.length; index += MAX_IN_LIST) {
    const chunk = productIds.slice(index, index + MAX_IN_LIST);
    const rows = await db
      .select({ productId: products.id, storeId: products.storeId })
      .from(products)
      .where(sql`${products.id} in ${inList(chunk)}`);
    result.push(...rows);
  }
  return result;
}

export interface DailyStatsUpsertRow extends StatsCountsRow {
  storeId: string;
  productId: string;
  date: string;
}

/** Parámetros enlazados por fila del UPSERT (las 9 columnas de la tabla). */
const UPSERT_PARAMS_PER_ROW = 9;
/** Filas por sentencia: 11 × 9 = 99 ≤ 100 parámetros de D1. */
export const UPSERT_ROWS_PER_STATEMENT = Math.floor(100 / UPSERT_PARAMS_PER_ROW);

/**
 * Sobrescribe (no suma) los agregados de cada (tienda, producto, día) y purga
 * las filas con `date < purgeBefore`, todo en un único `batch` (transacción
 * D1): o se aplica entero o no se aplica nada.
 *
 * Los UPSERT van en sentencias multi-fila de como mucho
 * `UPSERT_ROWS_PER_STATEMENT` filas; `excluded.*` fija los conteos de cada fila
 * (idempotente). Las filas deben ser únicas por (tienda, producto, día).
 */
export async function replaceDailyStats(
  db: Database,
  rows: readonly DailyStatsUpsertRow[],
  purgeBefore: string,
  now: number,
): Promise<void> {
  const upserts = [];
  for (let index = 0; index < rows.length; index += UPSERT_ROWS_PER_STATEMENT) {
    const block = rows.slice(index, index + UPSERT_ROWS_PER_STATEMENT);
    upserts.push(
      db
        .insert(productStatsDaily)
        .values(
          block.map((row) => ({
            id: crypto.randomUUID(),
            storeId: row.storeId,
            productId: row.productId,
            date: row.date,
            productViews: row.productViews,
            addToCart: row.addToCart,
            whatsappOrders: row.whatsappOrders,
            createdAt: new Date(now),
            updatedAt: new Date(now),
          })),
        )
        .onConflictDoUpdate({
          target: [productStatsDaily.storeId, productStatsDaily.productId, productStatsDaily.date],
          set: {
            productViews: sql`excluded.product_views`,
            addToCart: sql`excluded.add_to_cart`,
            whatsappOrders: sql`excluded.whatsapp_orders`,
            updatedAt: sql`excluded.updated_at`,
          },
        }),
    );
  }
  const purge = db.delete(productStatsDaily).where(lt(productStatsDaily.date, purgeBefore));
  await db.batch([purge, ...upserts]);
}
