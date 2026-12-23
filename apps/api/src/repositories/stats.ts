/**
 * Repositorio de estadísticas (E06, issue #152): lee los agregados diarios de
 * `product_stats_daily`. Todas las consultas filtran por `store_id`: una tienda
 * nunca lee filas de otra (P4). Los días son texto UTC `YYYY-MM-DD`, así que
 * el rango inclusivo se compara como texto.
 */
import { and, asc, desc, eq, gte, lte, sql } from "@tucatalogo/db";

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
