import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { timestamps } from "./columns";
import { products } from "./product";
import { stores } from "./store";

/**
 * Agregados diarios de estadísticas por tienda y producto (E06, issue #152).
 *
 * - `date` es el día **UTC** en formato `YYYY-MM-DD` (texto: ordena y compara
 *   como fecha y evita ambigüedad de zona horaria).
 * - Tres conteos enteros ≥ 0, uno por evento V1: vista de ficha, añadido al
 *   carrito y pedido por WhatsApp. Sin `DEFAULT`: el cron de #153 escribe
 *   siempre los tres conteos completos en su UPSERT (recalcula el día entero),
 *   como `rate_limit_counter.count`; un `DEFAULT 0` ocultaría un INSERT
 *   incompleto.
 * - `UNIQUE(store_id, product_id, date)` es la clave de idempotencia del cron
 *   (`ON CONFLICT ... DO UPDATE`). Índice `(store_id, date)` para la lectura
 *   del panel por rango de días.
 * - Cascade con la tienda y con el producto: los agregados caen con ellos.
 *   Solo conteos: sin datos personales.
 */
export const productStatsDaily = sqliteTable(
  "product_stats_daily",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** Día UTC `YYYY-MM-DD`. */
    date: text("date").notNull(),
    productViews: integer("product_views").notNull(),
    addToCart: integer("add_to_cart").notNull(),
    whatsappOrders: integer("whatsapp_orders").notNull(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("product_stats_daily_store_product_date_uq").on(
      table.storeId,
      table.productId,
      table.date,
    ),
    index("product_stats_daily_store_date_idx").on(table.storeId, table.date),
    check(
      "product_stats_daily_counts_ck",
      sql`${table.productViews} >= 0 and ${table.addToCart} >= 0 and ${table.whatsappOrders} >= 0`,
    ),
    check(
      "product_stats_daily_date_ck",
      sql`${table.date} glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`,
    ),
  ],
);
