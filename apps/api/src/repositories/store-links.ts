/**
 * Repositorio de los enlaces de la tienda (issue #9). Drizzle/D1 solo aquí.
 * Todas las consultas filtran por `store_id` explícito: nunca se opera un
 * enlace de otra tienda.
 */
import { and, asc, eq, sql } from "@tucatalogo/db";

import type { Database, StoreLink } from "@tucatalogo/db";
import { storeLinks } from "@tucatalogo/db/schema";

export async function listStoreLinks(db: Database, storeId: string): Promise<StoreLink[]> {
  return db
    .select()
    .from(storeLinks)
    .where(eq(storeLinks.storeId, storeId))
    .orderBy(asc(storeLinks.sortOrder), asc(storeLinks.createdAt));
}

export async function countStoreLinks(db: Database, storeId: string): Promise<number> {
  const rows = await db
    .select({ total: sql<number>`count(*)` })
    .from(storeLinks)
    .where(eq(storeLinks.storeId, storeId));
  return Number(rows[0]?.total ?? 0);
}

/** Primer sortOrder disponible al final: -1 cuando no hay enlaces (el primero es 0). */
export async function maxStoreLinkSortOrder(db: Database, storeId: string): Promise<number> {
  const rows = await db
    .select({ value: sql<number>`coalesce(max(${storeLinks.sortOrder}), -1)` })
    .from(storeLinks)
    .where(eq(storeLinks.storeId, storeId));
  return Number(rows[0]?.value ?? -1);
}

export interface NewStoreLinkInput {
  id: string;
  storeId: string;
  label: string;
  url: string;
  sortOrder: number;
  now: Date;
}

export async function insertStoreLink(db: Database, input: NewStoreLinkInput): Promise<StoreLink> {
  const rows = await db
    .insert(storeLinks)
    .values({
      id: input.id,
      storeId: input.storeId,
      label: input.label,
      url: input.url,
      sortOrder: input.sortOrder,
      createdAt: input.now,
      updatedAt: input.now,
    })
    .returning();
  return rows[0]!;
}

export interface StoreLinkUpdate {
  label?: string;
  url?: string;
}

export async function updateStoreLink(
  db: Database,
  storeId: string,
  linkId: string,
  values: StoreLinkUpdate,
  now: Date,
): Promise<StoreLink | null> {
  const rows = await db
    .update(storeLinks)
    .set({ ...values, updatedAt: now })
    .where(and(eq(storeLinks.storeId, storeId), eq(storeLinks.id, linkId)))
    .returning();
  return rows[0] ?? null;
}

export async function deleteStoreLink(
  db: Database,
  storeId: string,
  linkId: string,
): Promise<boolean> {
  const rows = await db
    .delete(storeLinks)
    .where(and(eq(storeLinks.storeId, storeId), eq(storeLinks.id, linkId)))
    .returning({ id: storeLinks.id });
  return rows.length === 1;
}

export async function listStoreLinkIds(db: Database, storeId: string): Promise<string[]> {
  const rows = await db
    .select({ id: storeLinks.id })
    .from(storeLinks)
    .where(eq(storeLinks.storeId, storeId));
  return rows.map((row) => row.id);
}

export async function reorderStoreLinks(
  db: Database,
  storeId: string,
  ids: readonly string[],
  now: Date,
): Promise<void> {
  const statements = ids.map((id, index) =>
    db
      .update(storeLinks)
      .set({ sortOrder: index, updatedAt: now })
      .where(and(eq(storeLinks.storeId, storeId), eq(storeLinks.id, id))),
  );
  if (statements.length === 0) return;
  await db.batch([statements[0]!, ...statements.slice(1)]);
}
