import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { storeUsers } from "./auth-store";
import { STORE_INVITATION_ROLES, STORE_INVITATION_STATUSES } from "./enums";
import { stores } from "./store";

/**
 * Invitación por email a una tienda (E03, issue #82).
 *
 * - `email` se guarda normalizado a minúsculas (lo hace el service).
 * - `role` solo admite `editor` o `reader`: no se invitan owners.
 * - `token_hash` guarda el hash del token del enlace, nunca el token en claro.
 * - Una sola invitación `pending` por `(store_id, email)`: índice único parcial
 *   sobre `status = 'pending'`; las aceptadas, expiradas o revocadas no chocan.
 */
export const storeInvitations = sqliteTable(
  "store_invitations",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    /** Normalizado a minúsculas por el service. */
    email: text("email").notNull(),
    role: text("role", { enum: STORE_INVITATION_ROLES }).notNull(),
    /** Hash del token del enlace; nunca el token en claro. */
    tokenHash: text("token_hash").notNull(),
    status: text("status", { enum: STORE_INVITATION_STATUSES }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => storeUsers.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("store_invitations_pending_uq")
      .on(table.storeId, table.email)
      .where(sql`${table.status} = 'pending'`),
    index("store_invitations_store_id_idx").on(table.storeId),
    index("store_invitations_expires_at_idx").on(table.expiresAt),
    check(
      "store_invitations_role_ck",
      sql`${table.role} in ('editor','reader')`,
    ),
    check(
      "store_invitations_status_ck",
      sql`${table.status} in ('pending','accepted','expired','revoked')`,
    ),
  ],
);
