/**
 * Repositorio del reino tienda (PLAN §6.3). Drizzle/D1 solo aquí.
 *
 * El registro crea `store_users` + `store_accounts` + `store` y consume el
 * `signup_intent` en **un único `batch`** de D1 (atómico): nunca queda un
 * usuario sin tienda ni una tienda sin dueño.
 */
import { and, eq, gt, isNull, lt, or, sql } from "@tucatalogo/db";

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

import { SIGNUP_OTP } from "../constants/auth";

/**
 * In-transaction sentinel written to `signup_intent.consumed_at` so the
 * `store_users.email` subquery only matches the row claimed by this batch,
 * even when two concurrent requests share the exact same `now` millisecond.
 * Committed rows only ever store `NULL` or a positive epoch timestamp.
 */
const SIGNUP_INTENT_CLAIM_SENTINEL = new Date(-1);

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
 * Atomic write for final signup (D1 `batch` runs in a single transaction).
 *
 * Statement 1 claims the `signup_intent` with `SIGNUP_INTENT_CLAIM_SENTINEL`
 * only if it is unconsumed, unexpired, belongs to `user.email`, and has
 * remaining attempts. Statement 2 derives `store_users.email` from that claimed
 * row; if Statement 1 updated 0 rows, the subquery evaluates to `NULL`,
 * violating `store_users.email NOT NULL` and rolling back the entire batch.
 * Statement 6 replaces the sentinel with `now` before commit.
 *
 * `store.slug` enforces store slug uniqueness: if another request claimed the
 * slug first, D1 aborts the entire batch (including the intent claim) and the
 * service translates the conflict to 409. `store_users(store_id, email)` scopes
 * email uniqueness per store so the same email can own or join multiple
 * independent stores.
 */
export async function createStoreWithOwner(
  db: Database,
  input: CreateStoreWithOwnerInput,
): Promise<void> {
  const { now, user, account, store } = input;

  await db.batch([
    // Claim the intent only while it is still active and valid for this email.
    db
      .update(signupIntents)
      .set({ consumedAt: SIGNUP_INTENT_CLAIM_SENTINEL })
      .where(
        and(
          eq(signupIntents.id, input.intentId),
          eq(signupIntents.email, user.email),
          isNull(signupIntents.consumedAt),
          gt(signupIntents.expiresAt, now),
          lt(signupIntents.attempts, SIGNUP_OTP.maxAttempts),
        ),
      ),
    // Tie the user insert to the claim via NOT NULL email subquery so a 0-row
    // claim aborts the whole D1 batch even under identical `now` timestamps.
    db.insert(storeUsers).values({
      id: user.id,
      storeId: store.id,
      email: sql<string>`(SELECT ${signupIntents.email} FROM ${signupIntents} WHERE ${signupIntents.id} = ${input.intentId} AND ${signupIntents.consumedAt} = ${SIGNUP_INTENT_CLAIM_SENTINEL.getTime()})`,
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
    // Finalize consumption timestamp before committing the transaction.
    db
      .update(signupIntents)
      .set({ consumedAt: now })
      .where(
        and(
          eq(signupIntents.id, input.intentId),
          eq(signupIntents.consumedAt, SIGNUP_INTENT_CLAIM_SENTINEL),
        ),
      ),
  ]);
}

/**
 * Deletes a store session by token. Used to revoke a Better Auth session
 * created right before store membership or owner-invariant validation fails.
 */
export async function deleteStoreSessionByToken(db: Database, token: string): Promise<void> {
  await db.delete(storeSessions).where(eq(storeSessions.token, token));
}
