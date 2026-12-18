/**
 * Repositorio de la tienda (PLAN §6.5 / §6.13). Drizzle/D1 solo aquí.
 *
 * El `storeId` siempre llega resuelto por el servidor. Ninguna consulta de este
 * fichero acepta un id que venga del cliente sin pasar por la sesión o el slug.
 */
import { eq, lte, or, sql } from "@tucatalogo/db";

import type { Database, Store } from "@tucatalogo/db";
import {
  auditLogs,
  categories,
  heroSlides,
  productImages,
  products,
  slugReservations,
  storeAccounts,
  storeInvitations,
  storeLinks,
  storeMembers,
  storeSessions,
  storeUsers,
  storeVerifications,
  stores,
  type ActorType,
  type ColorMode,
  type Currency,
} from "@tucatalogo/db/schema";

import { storeVerificationIdentifiers } from "../libs/verifications";

export async function getStoreById(db: Database, storeId: string): Promise<Store | null> {
  const rows = await db.select().from(stores).where(eq(stores.id, storeId)).limit(1);
  return rows[0] ?? null;
}

export async function getStoreBySlug(db: Database, slug: string): Promise<Store | null> {
  const rows = await db.select().from(stores).where(eq(stores.slug, slug)).limit(1);
  return rows[0] ?? null;
}

export interface StoreSettingsUpdate {
  name?: string;
  themeId?: string;
  address?: string | null;
  phone?: string | null;
  bio?: string | null;
  colorModeDefault?: ColorMode;
  currency?: Currency;
  whatsappNumber?: string | null;
  whatsappMessageTemplate?: string | null;
}

export async function updateStoreSettings(
  db: Database,
  storeId: string,
  values: StoreSettingsUpdate,
  now: Date,
): Promise<Store | null> {
  const rows = await db
    .update(stores)
    .set({ ...values, updatedAt: now })
    .where(eq(stores.id, storeId))
    .returning();
  return rows[0] ?? null;
}

export interface StoreLogoKeys {
  logoKey: string | null;
  faviconKey: string | null;
  appleTouchIconKey: string | null;
}

export async function updateStoreLogoKeys(
  db: Database,
  storeId: string,
  keys: StoreLogoKeys,
  now: Date,
): Promise<Store | null> {
  const rows = await db
    .update(stores)
    .set({
      logoKey: keys.logoKey,
      faviconKey: keys.faviconKey,
      appleTouchIconKey: keys.appleTouchIconKey,
      updatedAt: now,
    })
    .where(eq(stores.id, storeId))
    .returning();
  return rows[0] ?? null;
}

export interface StoreSuspension {
  status: "pending" | "active" | "suspended";
  suspendedBy: "owner" | "admin" | null;
  suspendedReason: string | null;
  suspendedAt: Date | null;
}

export async function updateStoreSuspension(
  db: Database,
  storeId: string,
  suspension: StoreSuspension,
  now: Date,
): Promise<Store | null> {
  const rows = await db
    .update(stores)
    .set({ ...suspension, updatedAt: now })
    .where(eq(stores.id, storeId))
    .returning();
  return rows[0] ?? null;
}

export interface DeleteStoreMember {
  userId: string;
  email: string;
}

export interface DeleteStoreInput {
  storeId: string;
  slug: string;
  members: ReadonlyArray<DeleteStoreMember>;
  /** Deletion timestamp used to purge expired verifications. */
  now: Date;
  /** New slug quarantine reservation (PLAN §6.10). */
  reservation: { id: string; reservedUntil: Date; createdAt: Date };
  audit: {
    id: string;
    actorType: ActorType;
    actorId: string | null;
    action: string;
    metadata: string | null;
    createdAt: Date;
  };
}

/**
 * Hard-deletes a store in a single atomic D1 batch in PLAN §6.13 order:
 * children -> `store_invitations` -> `store_members` -> member sessions/accounts/
 * exact verifications -> `store` -> all member `store_users` -> slug quarantine -> audit.
 *
 * R2 objects are deleted beforehand in the service; this repository only runs D1.
 */
export async function deleteStoreRows(db: Database, input: DeleteStoreInput): Promise<void> {
  const uniqueMembers = new Map<string, string>();
  for (const member of input.members) {
    uniqueMembers.set(member.userId, member.email.trim().toLowerCase());
  }
  const members = Array.from(uniqueMembers, ([userId, email]) => ({ userId, email }));
  if (members.length === 0) {
    throw new Error("deleteStoreRows requires at least the store owner");
  }

  await db.batch([
    db.delete(productImages).where(
      sql`${productImages.productId} in (select ${products.id} from ${products} where ${products.storeId} = ${input.storeId})`,
    ),
    db.delete(products).where(eq(products.storeId, input.storeId)),
    db.delete(categories).where(eq(categories.storeId, input.storeId)),
    db.delete(heroSlides).where(eq(heroSlides.storeId, input.storeId)),
    db.delete(storeLinks).where(eq(storeLinks.storeId, input.storeId)),
    db.delete(storeInvitations).where(eq(storeInvitations.storeId, input.storeId)),
    db.delete(storeMembers).where(eq(storeMembers.storeId, input.storeId)),
    ...members.map((member) => db.delete(storeSessions).where(eq(storeSessions.userId, member.userId))),
    ...members.map((member) => db.delete(storeAccounts).where(eq(storeAccounts.userId, member.userId))),
    ...members.map((member) => {
      const [plainEmail, emailIdentifier, verifyEmailIdentifier] = storeVerificationIdentifiers(
        member.email,
      );
      return db
        .delete(storeVerifications)
        .where(
          or(
            eq(storeVerifications.value, member.userId),
            sql`lower(${storeVerifications.identifier}) in (${plainEmail}, ${emailIdentifier}, ${verifyEmailIdentifier})`,
          ),
        );
    }),
    db.delete(storeVerifications).where(lte(storeVerifications.expiresAt, input.now)),
    db.delete(stores).where(eq(stores.id, input.storeId)),
    ...members.map((member) => db.delete(storeUsers).where(eq(storeUsers.id, member.userId))),
    // Replace any prior reservation for the same slug so the unique constraint does not abort the batch.
    db.delete(slugReservations).where(eq(slugReservations.slug, input.slug)),
    db.insert(slugReservations).values({
      id: input.reservation.id,
      slug: input.slug,
      storeId: input.storeId,
      reason: "deleted",
      reservedUntil: input.reservation.reservedUntil,
      createdAt: input.reservation.createdAt,
    }),
    db.insert(auditLogs).values({
      id: input.audit.id,
      actorType: input.audit.actorType,
      actorId: input.audit.actorId,
      storeId: input.storeId,
      storeSlug: input.slug,
      action: input.audit.action,
      targetType: "store",
      targetId: input.storeId,
      metadata: input.audit.metadata,
      ipHash: null,
      createdAt: input.audit.createdAt,
    }),
  ]);
}

/** Tienda + dueño para el panel (email del propietario en la ficha). */
export async function getStoreWithOwner(
  db: Database,
  storeId: string,
): Promise<{ store: Store; owner: { id: string; email: string; name: string } } | null> {
  const rows = await db
    .select()
    .from(stores)
    .innerJoin(storeUsers, eq(storeUsers.id, stores.ownerId))
    .where(eq(stores.id, storeId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    store: row.store,
    owner: { id: row.store_users.id, email: row.store_users.email, name: row.store_users.name },
  };
}

/** Cuenta de la tienda por email, para la limpieza de verificaciones. */
export async function getStoreOwnerEmail(db: Database, ownerId: string): Promise<string | null> {
  const rows = await db
    .select({ email: storeUsers.email })
    .from(storeUsers)
    .where(eq(storeUsers.id, ownerId))
    .limit(1);
  return rows[0]?.email ?? null;
}
