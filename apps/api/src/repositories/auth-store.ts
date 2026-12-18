/**
 * Repositorio del reino tienda (PLAN §6.3). Drizzle/D1 solo aquí.
 *
 * El registro crea `store_users` + `store_accounts` + `store` y consume el
 * `signup_intent` en **un único `batch`** de D1 (atómico): nunca queda un
 * usuario sin tienda ni una tienda sin dueño.
 */
import { and, eq, isNull, or } from "@tucatalogo/db";

import type { Database } from "@tucatalogo/db";
import {
  signupIntents,
  storeMembers,
  storeSessions,
  stores,
  storeAccounts,
  storeUsers,
  type Currency,
} from "@tucatalogo/db/schema";

export interface StoreRow {
  id: string;
  ownerId: string;
  slug: string;
  name: string;
  status: "pending" | "active" | "suspended";
  themeId: string;
  primaryColor: string;
  colorModeDefault: "light" | "dark";
  currency: string;
  plan: string;
  suspendedBy: "owner" | "admin" | null;
  whatsappNumber: string | null;
  whatsappMessageTemplate: string | null;
  logoKey: string | null;
  faviconKey: string | null;
  appleTouchIconKey: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoreUserRow {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

export interface StoreMemberRow {
  id: string;
  storeId: string;
  userId: string;
  role: string;
}

export async function findStoreBySlug(db: Database, slug: string): Promise<StoreRow | null> {
  const rows = await db.select().from(stores).where(eq(stores.slug, slug)).limit(1);
  return (rows[0] as StoreRow | undefined) ?? null;
}

/** Resolves the store and membership row for any store member (`owner`, `editor`, or `reader`). */
export async function findStoreByMemberUserId(
  db: Database,
  userId: string,
): Promise<{ store: StoreRow; membership: StoreMemberRow } | null> {
  const rows = await db
    .select({
      store: stores,
      membership: {
        id: storeMembers.id,
        storeId: storeMembers.storeId,
        userId: storeMembers.userId,
        role: storeMembers.role,
      },
    })
    .from(storeMembers)
    .innerJoin(stores, eq(stores.id, storeMembers.storeId))
    .where(eq(storeMembers.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return { store: row.store as StoreRow, membership: row.membership };
}

/**
 * Fetches both the user's membership and the store's `owner` membership row(s)
 * in one query so services can validate membership and the owner invariant
 * without extra round-trips.
 */
export async function findStoreMembershipContext(
  db: Database,
  storeId: string,
  userId: string,
): Promise<{ member: StoreMemberRow | null; ownerMembers: StoreMemberRow[] }> {
  const rows = await db
    .select({
      id: storeMembers.id,
      storeId: storeMembers.storeId,
      userId: storeMembers.userId,
      role: storeMembers.role,
    })
    .from(storeMembers)
    .where(
      and(
        eq(storeMembers.storeId, storeId),
        or(eq(storeMembers.userId, userId), eq(storeMembers.role, "owner")),
      ),
    );

  return {
    member: rows.find((row) => row.userId === userId) ?? null,
    ownerMembers: rows.filter((row) => row.role === "owner"),
  };
}

export async function findStoreUserById(
  db: Database,
  userId: string,
): Promise<StoreUserRow | null> {
  const rows = await db
    .select({
      id: storeUsers.id,
      email: storeUsers.email,
      name: storeUsers.name,
      emailVerified: storeUsers.emailVerified,
    })
    .from(storeUsers)
    .where(eq(storeUsers.id, userId))
    .limit(1);
  return rows[0] ?? null;
}

export interface CreateStoreWithOwnerInput {
  now: Date;
  intentId: string;
  user: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
  };
  account: {
    id: string;
    passwordHash: string;
  };
  store: {
    id: string;
    slug: string;
    name: string;
    status: "pending" | "active" | "suspended";
    themeId: string;
    primaryColor: string;
    colorModeDefault: "light" | "dark";
    currency: Currency;
    plan: string;
    whatsappNumber: string | null;
    whatsappMessageTemplate: string;
  };
  ownerMember: {
    id: string;
  };
}

/**
 * Escritura atómica del registro final. Las constraints únicas
 * (`store.slug`, `store.owner_id`) son la última palabra en la carrera de
 * registro: si otro registro ganó la carrera, D1 aborta el batch completo y el
 * service traduce el fallo a 409. `store_users(store_id, email)` protege
 * duplicados dentro de una misma tienda; la unicidad global de email en el
 * registro depende de `isStoreEmailTaken` hasta que #130 retire ese bloqueo.
 */
export async function createStoreWithOwner(
  db: Database,
  input: CreateStoreWithOwnerInput,
): Promise<void> {
  const { now, user, account, store } = input;

  await db.batch([
    // El intent solo se consume si sigue libre: si ya se usó, no hay updates
    // y el service lo detecta con el `returning` de su propia comprobación.
    db
      .update(signupIntents)
      .set({ consumedAt: now })
      .where(and(eq(signupIntents.id, input.intentId), isNull(signupIntents.consumedAt))),
    db.insert(storeUsers).values({
      id: user.id,
      storeId: store.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(storeAccounts).values({
      id: account.id,
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: account.passwordHash,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(stores).values({
      id: store.id,
      ownerId: user.id,
      slug: store.slug,
      name: store.name,
      status: store.status,
      themeId: store.themeId,
      primaryColor: store.primaryColor,
      colorModeDefault: store.colorModeDefault,
      currency: store.currency,
      plan: store.plan,
      whatsappNumber: store.whatsappNumber,
      whatsappMessageTemplate: store.whatsappMessageTemplate,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(storeMembers).values({
      id: input.ownerMember.id,
      storeId: store.id,
      userId: user.id,
      role: "owner",
      createdAt: now,
      updatedAt: now,
    }),
  ]);
}

/**
 * Deletes a store session by token. Used to revoke a Better Auth session
 * created right before store membership or owner-invariant validation fails.
 */
export async function deleteStoreSessionByToken(db: Database, token: string): Promise<void> {
  await db.delete(storeSessions).where(eq(storeSessions.token, token));
}
