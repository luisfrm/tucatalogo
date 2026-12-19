/**
 * Store member and invitation repository (E03, issue #85). Drizzle/D1 only here.
 *
 * `storeId` is always resolved server-side from the store session or `x-store-slug`.
 */
import { and, asc, desc, eq, gt, or, sql } from "@tucatalogo/db";
import type { Database } from "@tucatalogo/db";
import {
  storeAccounts,
  storeInvitations,
  storeMembers,
  storeSessions,
  storeUsers,
  storeVerifications,
  stores,
  type StoreInvitationRole,
  type StoreInvitationStatus,
} from "@tucatalogo/db/schema";

import {
  scopedStoreVerificationIdentifiers,
  storeVerificationIdentifiers,
} from "../libs/verifications";

export interface StoreMemberWithUserRow {
  id: string;
  storeId: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoreInvitationRow {
  id: string;
  storeId: string;
  email: string;
  role: string;
  tokenHash: string;
  status: string;
  expiresAt: Date;
  invitedBy: string;
  createdAt: Date;
  acceptedAt: Date | null;
}

export interface StoreUserWithMembershipRow {
  userId: string;
  email: string;
  name: string;
  memberId: string | null;
  memberStoreId: string | null;
  memberRole: string | null;
}

export interface InvitationWithStoreRow {
  invitation: StoreInvitationRow;
  store: {
    id: string;
    slug: string;
    name: string;
    status: "pending" | "active" | "suspended";
  };
}

export async function listStoreMembers(
  db: Database,
  storeId: string,
): Promise<StoreMemberWithUserRow[]> {
  return db
    .select({
      id: storeMembers.id,
      storeId: storeMembers.storeId,
      userId: storeMembers.userId,
      name: storeUsers.name,
      email: storeUsers.email,
      role: storeMembers.role,
      createdAt: storeMembers.createdAt,
      updatedAt: storeMembers.updatedAt,
    })
    .from(storeMembers)
    .innerJoin(storeUsers, eq(storeUsers.id, storeMembers.userId))
    .where(eq(storeMembers.storeId, storeId))
    .orderBy(asc(storeMembers.createdAt));
}

export async function listPendingStoreInvitations(
  db: Database,
  storeId: string,
  now: Date,
): Promise<StoreInvitationRow[]> {
  return db
    .select()
    .from(storeInvitations)
    .where(
      and(
        eq(storeInvitations.storeId, storeId),
        eq(storeInvitations.status, "pending"),
        gt(storeInvitations.expiresAt, now),
      ),
    )
    .orderBy(desc(storeInvitations.createdAt));
}

export async function findStoreMemberById(
  db: Database,
  storeId: string,
  memberId: string,
): Promise<StoreMemberWithUserRow | null> {
  const rows = await db
    .select({
      id: storeMembers.id,
      storeId: storeMembers.storeId,
      userId: storeMembers.userId,
      name: storeUsers.name,
      email: storeUsers.email,
      role: storeMembers.role,
      createdAt: storeMembers.createdAt,
      updatedAt: storeMembers.updatedAt,
    })
    .from(storeMembers)
    .innerJoin(storeUsers, eq(storeUsers.id, storeMembers.userId))
    .where(and(eq(storeMembers.id, memberId), eq(storeMembers.storeId, storeId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findStoreUserWithMembershipByEmail(
  db: Database,
  storeId: string,
  email: string,
): Promise<StoreUserWithMembershipRow | null> {
  const rows = await db
    .select({
      userId: storeUsers.id,
      email: storeUsers.email,
      name: storeUsers.name,
      memberId: storeMembers.id,
      memberStoreId: storeMembers.storeId,
      memberRole: storeMembers.role,
    })
    .from(storeUsers)
    .leftJoin(
      storeMembers,
      and(eq(storeMembers.userId, storeUsers.id), eq(storeMembers.storeId, storeId)),
    )
    .where(and(eq(storeUsers.storeId, storeId), eq(storeUsers.email, email)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findStoreInvitationById(
  db: Database,
  storeId: string,
  invitationId: string,
): Promise<StoreInvitationRow | null> {
  const rows = await db
    .select()
    .from(storeInvitations)
    .where(and(eq(storeInvitations.id, invitationId), eq(storeInvitations.storeId, storeId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findInvitationById(
  db: Database,
  invitationId: string,
): Promise<StoreInvitationRow | null> {
  const rows = await db
    .select()
    .from(storeInvitations)
    .where(eq(storeInvitations.id, invitationId))
    .limit(1);
  return rows[0] ?? null;
}

export async function findInvitationWithStoreByTokenHash(
  db: Database,
  tokenHash: string,
): Promise<InvitationWithStoreRow | null> {
  const rows = await db
    .select({
      invitation: storeInvitations,
      store: {
        id: stores.id,
        slug: stores.slug,
        name: stores.name,
        status: stores.status,
      },
    })
    .from(storeInvitations)
    .innerJoin(stores, eq(stores.id, storeInvitations.storeId))
    .where(eq(storeInvitations.tokenHash, tokenHash))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    invitation: row.invitation,
    store: {
      id: row.store.id,
      slug: row.store.slug,
      name: row.store.name,
      status: row.store.status,
    },
  };
}

export interface CreateOrRotateInvitationInput {
  id: string;
  storeId: string;
  email: string;
  role: StoreInvitationRole;
  tokenHash: string;
  expiresAt: Date;
  invitedBy: string;
  createdAt: Date;
}

/**
 * Atomically revokes any existing `pending` invitation for `(store_id, email)`
 * and inserts the new `pending` invitation, preserving the single-pending-row
 * partial unique index invariant.
 */
export async function createOrRotateStoreInvitation(
  db: Database,
  input: CreateOrRotateInvitationInput,
): Promise<void> {
  await db.batch([
    db
      .update(storeInvitations)
      .set({ status: "revoked" })
      .where(
        and(
          eq(storeInvitations.storeId, input.storeId),
          eq(storeInvitations.email, input.email),
          eq(storeInvitations.status, "pending"),
        ),
      ),
    db.insert(storeInvitations).values({
      id: input.id,
      storeId: input.storeId,
      email: input.email,
      role: input.role,
      tokenHash: input.tokenHash,
      status: "pending",
      expiresAt: input.expiresAt,
      invitedBy: input.invitedBy,
      createdAt: input.createdAt,
      acceptedAt: null,
    }),
  ]);
}

export async function updateStoreInvitationStatus(
  db: Database,
  invitationId: string,
  status: StoreInvitationStatus,
): Promise<void> {
  await db
    .update(storeInvitations)
    .set({ status })
    .where(eq(storeInvitations.id, invitationId));
}

export interface AcceptInvitationInput {
  invitationId: string;
  storeId: string;
  role: StoreInvitationRole;
  now: Date;
  user: {
    id: string;
    name: string;
  };
  account: {
    id: string;
    passwordHash: string;
  };
  member: {
    id: string;
  };
}

/**
 * Atomically consumes a pending, unexpired invitation and creates `store_users`,
 * `store_accounts`, and `store_members`. If a concurrent request already consumed,
 * revoked, or expired the invitation, Statement 1 updates 0 rows and Statement 2's
 * `NOT NULL` email subquery evaluates to `NULL`, rolling back the entire batch.
 */
export async function acceptStoreInvitationAtomically(
  db: Database,
  input: AcceptInvitationInput,
): Promise<void> {
  await db.batch([
    db
      .update(storeInvitations)
      .set({ status: "accepted", acceptedAt: input.now })
      .where(
        and(
          eq(storeInvitations.id, input.invitationId),
          eq(storeInvitations.status, "pending"),
          gt(storeInvitations.expiresAt, input.now),
        ),
      ),
    db.insert(storeUsers).values({
      id: input.user.id,
      storeId: input.storeId,
      email: sql<string>`(SELECT ${storeInvitations.email} FROM ${storeInvitations} WHERE ${storeInvitations.id} = ${input.invitationId} AND ${storeInvitations.status} = 'accepted' AND ${storeInvitations.acceptedAt} = ${input.now.getTime()})`,
      name: input.user.name,
      emailVerified: true,
      createdAt: input.now,
      updatedAt: input.now,
    }),
    db.insert(storeAccounts).values({
      id: input.account.id,
      userId: input.user.id,
      accountId: input.user.id,
      providerId: "credential",
      password: input.account.passwordHash,
      createdAt: input.now,
      updatedAt: input.now,
    }),
    db.insert(storeMembers).values({
      id: input.member.id,
      storeId: input.storeId,
      userId: input.user.id,
      role: input.role,
      createdAt: input.now,
      updatedAt: input.now,
    }),
  ]);
}

export async function updateStoreMemberRole(
  db: Database,
  storeId: string,
  memberId: string,
  role: StoreInvitationRole,
  now: Date,
): Promise<{ id: string; updatedAt: Date } | null> {
  const rows = await db
    .update(storeMembers)
    .set({ role, updatedAt: now })
    .where(
      and(
        eq(storeMembers.id, memberId),
        eq(storeMembers.storeId, storeId),
        sql`${storeMembers.role} != 'owner'`,
      ),
    )
    .returning({ id: storeMembers.id, updatedAt: storeMembers.updatedAt });
  return rows[0] ?? null;
}

export interface ExpelMemberInput {
  storeId: string;
  memberId: string;
  userId: string;
  userEmail: string;
}

/**
 * Atomically deletes the member's membership, sessions, credential accounts,
 * verification rows, and `store_users` row in FK-safe order (no orphan accounts).
 */
export async function expelStoreMemberAtomically(
  db: Database,
  input: ExpelMemberInput,
): Promise<void> {
  const [scopedPlain, scopedEmail, scopedVerifyEmail] = scopedStoreVerificationIdentifiers(
    input.storeId,
    input.userEmail,
  );
  const [plainEmail, emailIdentifier, verifyEmailIdentifier] = storeVerificationIdentifiers(
    input.userEmail,
  );
  await db.batch([
    db
      .delete(storeMembers)
      .where(and(eq(storeMembers.id, input.memberId), eq(storeMembers.storeId, input.storeId))),
    db.delete(storeSessions).where(eq(storeSessions.userId, input.userId)),
    db.delete(storeAccounts).where(eq(storeAccounts.userId, input.userId)),
    db
      .delete(storeVerifications)
      .where(
        or(
          eq(storeVerifications.value, input.userId),
          sql`lower(${storeVerifications.identifier}) in (${scopedPlain}, ${scopedEmail}, ${scopedVerifyEmail})`,
          // Legacy unprefixed email identifiers: purge only when no other store shares the email.
          sql`(lower(${storeVerifications.identifier}) in (${plainEmail}, ${emailIdentifier}, ${verifyEmailIdentifier}) and not exists (select 1 from store_users other where other.store_id != ${input.storeId} and lower(trim(other.email)) = ${plainEmail}))`,
        ),
      ),
    db.delete(storeUsers).where(eq(storeUsers.id, input.userId)),
  ]);
}
