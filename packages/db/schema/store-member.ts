import { sql } from "drizzle-orm";
import { check, index, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { storeUsers } from "./auth-store";
import { timestamps } from "./columns";
import { STORE_MEMBER_ROLES } from "./enums";
import { stores } from "./store";

/**
 * Membresía de una tienda (E03, issue #82). El rol vive aquí, no en
 * `store_users`: una cuenta pertenece a una sola tienda (`UNIQUE(user_id)`) y
 * su rol depende de esa tienda.
 *
 * - Un solo `owner` por tienda: índice único parcial `WHERE role = 'owner'`.
 * - `UNIQUE(store_id, user_id)`: una membresía por tienda y cuenta.
 * - `user_id` sin cascade (comportamiento por defecto): la expulsión de un
 *   miembro la hace el service de #85 borrando membresía, sesiones y cuenta en
 *   una sola operación; la FK nunca deja cuentas huérfanas por sí sola.
 */
export const storeMembers = sqliteTable(
  "store_members",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => storeUsers.id),
    role: text("role", { enum: STORE_MEMBER_ROLES }).notNull(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("store_members_store_user_uq").on(table.storeId, table.userId),
    uniqueIndex("store_members_user_id_uq").on(table.userId),
    uniqueIndex("store_members_owner_uq")
      .on(table.storeId)
      .where(sql`${table.role} = 'owner'`),
    index("store_members_store_id_idx").on(table.storeId),
    check(
      "store_members_role_ck",
      sql`${table.role} in ('owner','editor','reader')`,
    ),
  ],
);
