/**
 * Store member and invitation service (E03, issue #85).
 *
 * Enforces email normalization, token hashing, 48h single-use invitation lifecycle,
 * role transitions (`editor` <-> `reader`), atomic member expulsion, and strict
 * invariants without Drizzle imports or silent fallbacks.
 */
import type { Database, Store } from "@tucatalogo/db";
import {
  MEMBER_ERROR_REASONS,
  storeInvitationRoleSchema,
  storeInvitationStatusSchema,
  storeRoleSchema,
  type MemberInviteAcceptInput,
  type MemberInviteAcceptResponse,
  type MemberInviteCreateInput,
  type MemberInvitePreview,
  type MemberRemoveResponse,
  type MemberRoleUpdateInput,
  type PanelInvitation,
  type PanelMember,
  type PanelMemberList,
  type StoreInvitationRole,
} from "@tucatalogo/types";
import type { ColorMode } from "@tucatalogo/types";
import { ThemeNotAvailableError } from "@tucatalogo/themes";
import { hashPassword } from "better-auth/crypto";

import { AUTH_MESSAGES, MEMBER_INVITATION, MEMBER_MESSAGES } from "../constants/auth";
import type { Env } from "../env";
import { AppError } from "../errors";
import { hashInvitationToken, randomToken, timingSafeEqual } from "../libs/crypto";
import { createEmailDriver, resolveInviteEmailPalette } from "../libs/email";
import {
  acceptStoreInvitationAtomically,
  createOrRotateStoreInvitation,
  expelStoreMemberAtomically,
  findInvitationById,
  findInvitationWithStoreByTokenHash,
  findStoreInvitationById,
  findStoreMemberById,
  findStoreUserWithMembershipByEmail,
  listPendingStoreInvitations,
  listStoreMembers,
  updateStoreInvitationStatus,
  updateStoreMemberRole,
  type StoreInvitationRow,
  type StoreMemberWithUserRow,
} from "../repositories/members";
import { sendInviteEmail, storeOrigin } from "./auth-email";
import { toMediaUrl } from "./media";

export interface MemberPanelContext {
  store: Store;
  actor: { id: string; email: string; name: string };
  requestId?: string;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function requireStoreSecret(env: Env, requestId?: string): string {
  const secret = env.BETTER_AUTH_SECRET_STORE?.trim();
  if (!secret) {
    console.error(
      JSON.stringify({
        level: "error",
        ...(requestId ? { requestId } : {}),
        message: "BETTER_AUTH_SECRET_STORE missing",
      }),
    );
    throw new AppError("SERVICE_UNAVAILABLE", AUTH_MESSAGES.configMissing);
  }
  return secret;
}

async function assertEmailAvailableForStore(
  db: Database,
  storeId: string,
  email: string,
  requestId?: string,
): Promise<void> {
  const existing = await findStoreUserWithMembershipByEmail(db, storeId, email);
  if (!existing) return;

  if (existing.memberStoreId === storeId) {
    throw new AppError(
      "CONFLICT",
      MEMBER_MESSAGES.alreadyStoreMember,
      undefined,
      MEMBER_ERROR_REASONS.alreadyStoreMember,
    );
  }

  // An orphan store_users row scoped to this store without store_members is corrupt state.
  console.error(
    JSON.stringify({
      level: "error",
      ...(requestId ? { requestId } : {}),
      message: "Store user exists for store without membership row",
      storeId,
      userId: existing.userId,
    }),
  );
  throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
}

function toPanelMember(row: StoreMemberWithUserRow, store: Store, requestId?: string): PanelMember {
  const parsedRole = storeRoleSchema.safeParse(row.role);
  if (!parsedRole.success || (parsedRole.data === "owner") !== (row.userId === store.ownerId)) {
    console.error(
      JSON.stringify({
        level: "error",
        ...(requestId ? { requestId } : {}),
        message: "Invalid store member role invariant in D1",
        storeId: store.id,
        memberId: row.id,
      }),
    );
    throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
  }

  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    email: row.email,
    role: parsedRole.data,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toPanelInvitation(
  row: StoreInvitationRow,
  storeId: string,
  requestId?: string,
): PanelInvitation {
  const parsedRole = storeInvitationRoleSchema.safeParse(row.role);
  const parsedStatus = storeInvitationStatusSchema.safeParse(row.status);
  if (!parsedRole.success || !parsedStatus.success) {
    console.error(
      JSON.stringify({
        level: "error",
        ...(requestId ? { requestId } : {}),
        message: "Invalid store invitation state in D1",
        storeId,
        invitationId: row.id,
      }),
    );
    throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
  }

  return {
    id: row.id,
    email: row.email,
    role: parsedRole.data,
    status: parsedStatus.data,
    expiresAt: row.expiresAt.toISOString(),
    invitedBy: row.invitedBy,
    createdAt: row.createdAt.toISOString(),
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
  };
}

export async function listPanelMembers(
  db: Database,
  context: MemberPanelContext,
  now: Date = new Date(),
): Promise<PanelMemberList> {
  const [memberRows, invitationRows] = await Promise.all([
    listStoreMembers(db, context.store.id),
    listPendingStoreInvitations(db, context.store.id, now),
  ]);

  const members = memberRows
    .map((row) => toPanelMember(row, context.store, context.requestId))
    .sort((left, right) => {
      if (left.role === "owner" && right.role !== "owner") return -1;
      if (right.role === "owner" && left.role !== "owner") return 1;
      return left.createdAt.localeCompare(right.createdAt);
    });

  const invitations = invitationRows.map((row) =>
    toPanelInvitation(row, context.store.id, context.requestId),
  );

  return { members, invitations };
}

/** Generates a single-use token, hashes it, rotates any pending invite, and sends the email. */
async function issueStoreInvitation(
  env: Env,
  db: Database,
  context: MemberPanelContext,
  email: string,
  role: StoreInvitationRole,
  now: Date,
): Promise<PanelInvitation> {
  const secret = requireStoreSecret(env, context.requestId);
  const origin = storeOrigin(env, context.store.slug);
  // Fail fast with 503 if email driver configuration is incomplete before mutating D1.
  createEmailDriver(env);

  const colorMode = context.store.colorModeDefault as ColorMode;
  try {
    // Validate theme/mode before mutating D1: never fall back to platform colors.
    resolveInviteEmailPalette(context.store.themeId, colorMode);
  } catch (error) {
    if (error instanceof ThemeNotAvailableError) {
      console.error(
        JSON.stringify({
          level: "error",
          ...(context.requestId ? { requestId: context.requestId } : {}),
          message: "Store theme unavailable for invitation email",
          storeId: context.store.id,
          errorCode: error.code,
        }),
      );
      throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
    }
    throw error;
  }

  // Resolve the logo URL before mutating D1: missing/malformed MEDIA_BASE_URL
  // is a 503 (MEDIA_BASE_URL_MISSING), never a silent host fallback.
  const logoUrl = context.store.logoKey ? toMediaUrl(env, context.store.logoKey) : null;

  await assertEmailAvailableForStore(db, context.store.id, email, context.requestId);

  const token = randomToken(32);
  const tokenHash = await hashInvitationToken(secret, token);
  const id = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + MEMBER_INVITATION.ttlMs);

  await createOrRotateStoreInvitation(db, {
    id,
    storeId: context.store.id,
    email,
    role,
    tokenHash,
    expiresAt,
    invitedBy: context.actor.id,
    createdAt: now,
  });

  await sendInviteEmail(env, {
    to: email,
    origin,
    token,
    storeName: context.store.name,
    role,
    themeId: context.store.themeId,
    colorMode,
    logoUrl,
  });

  return {
    id,
    email,
    role,
    status: "pending",
    expiresAt: expiresAt.toISOString(),
    invitedBy: context.actor.id,
    createdAt: now.toISOString(),
    acceptedAt: null,
  };
}

export async function inviteStoreMember(
  env: Env,
  db: Database,
  context: MemberPanelContext,
  input: MemberInviteCreateInput,
  now: Date = new Date(),
): Promise<PanelInvitation> {
  return issueStoreInvitation(
    env,
    db,
    context,
    normalizeEmail(input.email),
    input.role,
    now,
  );
}

export async function resendStoreInvitation(
  env: Env,
  db: Database,
  context: MemberPanelContext,
  invitationId: string,
  now: Date = new Date(),
): Promise<PanelInvitation> {
  const existing = await findStoreInvitationById(db, context.store.id, invitationId);
  if (!existing) {
    throw new AppError(
      "NOT_FOUND",
      MEMBER_MESSAGES.invitationNotFound,
      undefined,
      MEMBER_ERROR_REASONS.invitationNotFound,
    );
  }
  if (existing.status === "accepted") {
    throw new AppError(
      "CONFLICT",
      MEMBER_MESSAGES.invitationAlreadyUsed,
      undefined,
      MEMBER_ERROR_REASONS.invitationAlreadyUsed,
    );
  }
  if (existing.status === "revoked") {
    throw new AppError(
      "CONFLICT",
      MEMBER_MESSAGES.invitationRevoked,
      undefined,
      MEMBER_ERROR_REASONS.invitationRevoked,
    );
  }

  const parsedRole = storeInvitationRoleSchema.safeParse(existing.role);
  if (!parsedRole.success) {
    console.error(
      JSON.stringify({
        level: "error",
        ...(context.requestId ? { requestId: context.requestId } : {}),
        message: "Invalid store invitation role in D1",
        storeId: context.store.id,
        invitationId: existing.id,
      }),
    );
    throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
  }

  return issueStoreInvitation(
    env,
    db,
    context,
    normalizeEmail(existing.email),
    parsedRole.data,
    now,
  );
}

export async function revokeStoreInvitation(
  db: Database,
  context: MemberPanelContext,
  invitationId: string,
  now: Date = new Date(),
): Promise<void> {
  const existing = await findStoreInvitationById(db, context.store.id, invitationId);
  if (!existing) {
    throw new AppError(
      "NOT_FOUND",
      MEMBER_MESSAGES.invitationNotFound,
      undefined,
      MEMBER_ERROR_REASONS.invitationNotFound,
    );
  }
  if (existing.status === "accepted") {
    throw new AppError(
      "CONFLICT",
      MEMBER_MESSAGES.invitationAlreadyUsed,
      undefined,
      MEMBER_ERROR_REASONS.invitationAlreadyUsed,
    );
  }
  if (existing.status === "revoked") {
    throw new AppError(
      "CONFLICT",
      MEMBER_MESSAGES.invitationRevoked,
      undefined,
      MEMBER_ERROR_REASONS.invitationRevoked,
    );
  }
  if (existing.status === "expired" || existing.expiresAt.getTime() <= now.getTime()) {
    if (existing.status === "pending") {
      await updateStoreInvitationStatus(db, existing.id, "expired");
    }
    throw new AppError(
      "GONE",
      MEMBER_MESSAGES.invitationExpired,
      undefined,
      MEMBER_ERROR_REASONS.invitationExpired,
    );
  }

  await updateStoreInvitationStatus(db, existing.id, "revoked");
}

async function resolveValidInvitationForToken(
  env: Env,
  db: Database,
  rawToken: string,
  expectedStoreId: string | undefined,
  now: Date,
  markExpiredOnRead: boolean,
  requestId?: string,
) {
  const secret = requireStoreSecret(env, requestId);
  const tokenHash = await hashInvitationToken(secret, rawToken.trim());
  const found = await findInvitationWithStoreByTokenHash(db, tokenHash);

  if (
    !found ||
    !timingSafeEqual(found.invitation.tokenHash, tokenHash) ||
    (expectedStoreId && found.invitation.storeId !== expectedStoreId)
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      MEMBER_MESSAGES.invitationInvalid,
      undefined,
      MEMBER_ERROR_REASONS.invitationInvalid,
    );
  }

  const { invitation, store } = found;
  if (invitation.status === "accepted") {
    throw new AppError(
      "CONFLICT",
      MEMBER_MESSAGES.invitationAlreadyUsed,
      undefined,
      MEMBER_ERROR_REASONS.invitationAlreadyUsed,
    );
  }
  if (invitation.status === "revoked") {
    throw new AppError(
      "GONE",
      MEMBER_MESSAGES.invitationRevoked,
      undefined,
      MEMBER_ERROR_REASONS.invitationRevoked,
    );
  }
  if (invitation.status === "expired" || invitation.expiresAt.getTime() <= now.getTime()) {
    if (markExpiredOnRead && invitation.status === "pending") {
      await updateStoreInvitationStatus(db, invitation.id, "expired");
    }
    throw new AppError(
      "GONE",
      MEMBER_MESSAGES.invitationExpired,
      undefined,
      MEMBER_ERROR_REASONS.invitationExpired,
    );
  }

  const parsedRole = storeInvitationRoleSchema.safeParse(invitation.role);
  if (!parsedRole.success) {
    console.error(
      JSON.stringify({
        level: "error",
        ...(requestId ? { requestId } : {}),
        message: "Invalid store invitation role in D1",
        storeId: store.id,
        invitationId: invitation.id,
      }),
    );
    throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
  }

  return { invitation, store, role: parsedRole.data };
}

export async function previewStoreInvitation(
  env: Env,
  db: Database,
  token: string,
  expectedStoreId?: string,
  requestId?: string,
  now: Date = new Date(),
): Promise<MemberInvitePreview> {
  const { invitation, store, role } = await resolveValidInvitationForToken(
    env,
    db,
    token,
    expectedStoreId,
    now,
    false,
    requestId,
  );

  return {
    email: normalizeEmail(invitation.email),
    role,
    expiresAt: invitation.expiresAt.toISOString(),
    store,
  };
}

export async function acceptStoreInvitation(
  env: Env,
  db: Database,
  input: MemberInviteAcceptInput,
  expectedStoreId?: string,
  requestId?: string,
  now: Date = new Date(),
): Promise<MemberInviteAcceptResponse> {
  const { invitation, store, role } = await resolveValidInvitationForToken(
    env,
    db,
    input.token,
    expectedStoreId,
    now,
    true,
    requestId,
  );

  const email = normalizeEmail(invitation.email);
  const userId = crypto.randomUUID();
  const accountId = crypto.randomUUID();
  const memberId = crypto.randomUUID();

  try {
    await assertEmailAvailableForStore(db, store.id, email, requestId);
    const passwordHash = await hashPassword(input.password);

    await acceptStoreInvitationAtomically(db, {
      invitationId: invitation.id,
      storeId: store.id,
      role,
      now,
      user: { id: userId, name: input.name },
      account: { id: accountId, passwordHash },
      member: { id: memberId },
    });
  } catch (error) {
    // Check invitation state first so concurrent double-accept maps to INVITATION_ALREADY_USED
    // rather than ALREADY_STORE_MEMBER before checking email collisions.
    const latest = await findInvitationById(db, invitation.id);
    if (latest?.status === "accepted") {
      throw new AppError(
        "CONFLICT",
        MEMBER_MESSAGES.invitationAlreadyUsed,
        undefined,
        MEMBER_ERROR_REASONS.invitationAlreadyUsed,
      );
    }
    if (latest?.status === "revoked") {
      throw new AppError(
        "GONE",
        MEMBER_MESSAGES.invitationRevoked,
        undefined,
        MEMBER_ERROR_REASONS.invitationRevoked,
      );
    }
    if (latest?.status === "expired" || (latest && latest.expiresAt.getTime() <= now.getTime())) {
      throw new AppError(
        "GONE",
        MEMBER_MESSAGES.invitationExpired,
        undefined,
        MEMBER_ERROR_REASONS.invitationExpired,
      );
    }

    // Preserve explicit domain errors (e.g. ALREADY_STORE_MEMBER) while invitation stays pending.
    if (error instanceof AppError) {
      throw error;
    }

    await assertEmailAvailableForStore(db, store.id, email, requestId);

    console.error(
      JSON.stringify({
        level: "error",
        ...(requestId ? { requestId } : {}),
        message: "Failed to accept store invitation atomically",
        storeId: store.id,
        invitationId: invitation.id,
        errorName: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    throw new AppError("INTERNAL", "No pudimos aceptar la invitación. Inténtalo de nuevo.");
  }

  return {
    user: { id: userId, name: input.name, email },
    store,
    role,
    expiresAt: invitation.expiresAt.toISOString(),
  };
}

export async function updateStoreMemberRoleService(
  db: Database,
  context: MemberPanelContext,
  memberId: string,
  input: MemberRoleUpdateInput,
  now: Date = new Date(),
): Promise<PanelMember> {
  const member = await findStoreMemberById(db, context.store.id, memberId);
  if (!member) {
    throw new AppError(
      "NOT_FOUND",
      MEMBER_MESSAGES.memberNotFound,
      undefined,
      MEMBER_ERROR_REASONS.memberNotFound,
    );
  }
  if (member.role === "owner" || member.userId === context.store.ownerId) {
    throw new AppError(
      "FORBIDDEN",
      MEMBER_MESSAGES.ownerRoleImmutable,
      undefined,
      MEMBER_ERROR_REASONS.ownerRoleImmutable,
    );
  }

  const updated = await updateStoreMemberRole(db, context.store.id, member.id, input.role, now);
  if (!updated) {
    throw new AppError(
      "NOT_FOUND",
      MEMBER_MESSAGES.memberNotFound,
      undefined,
      MEMBER_ERROR_REASONS.memberNotFound,
    );
  }

  return {
    id: member.id,
    userId: member.userId,
    name: member.name,
    email: member.email,
    role: input.role,
    createdAt: member.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function removeStoreMember(
  db: Database,
  context: MemberPanelContext,
  memberId: string,
): Promise<MemberRemoveResponse> {
  const member = await findStoreMemberById(db, context.store.id, memberId);
  if (!member) {
    throw new AppError(
      "NOT_FOUND",
      MEMBER_MESSAGES.memberNotFound,
      undefined,
      MEMBER_ERROR_REASONS.memberNotFound,
    );
  }
  if (
    member.role === "owner" ||
    member.userId === context.store.ownerId ||
    member.userId === context.actor.id
  ) {
    throw new AppError(
      "FORBIDDEN",
      MEMBER_MESSAGES.ownerRoleImmutable,
      undefined,
      MEMBER_ERROR_REASONS.ownerRoleImmutable,
    );
  }

  await expelStoreMemberAtomically(db, {
    storeId: context.store.id,
    memberId: member.id,
    userId: member.userId,
    userEmail: member.email,
  });

  return {
    ok: true,
    removedMemberId: member.id,
  };
}
