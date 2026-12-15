import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { timestamps } from "./columns";
import { stores } from "./store";

/**
 * Enlaces de la tienda (home linktree, issue #9). Sin `is_active`: si el dueño
 * no quiere un enlace, lo borra. El tope de 10 y la validación de `url`
 * (http/https absoluta o ruta interna `/...`) son reglas del service.
 */
export const storeLinks = sqliteTable(
  "store_link",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    url: text("url").notNull(),
    sortOrder: integer("sort_order").notNull(),
    ...timestamps(),
  },
  (table) => [index("store_link_store_sort_idx").on(table.storeId, table.sortOrder)],
);
