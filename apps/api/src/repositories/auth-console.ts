/**
 * Repositorio del reino console (PLAN §6.2). Drizzle/D1 solo aquí.
 *
 * `/init` es one-time: la comprobación de "no hay admins" vive en el service y
 * aquí se ofrece la escritura atómica del admin (`admin_users` +
 * `admin_accounts`) para que nunca exista un usuario sin contraseña.
 */
import { and, eq, sql } from "@tucatalogo/db";

import type { Database } from "@tucatalogo/db";
import {
  adminAccounts,
  adminSessions,
  adminTwoFactor,
  adminUsers,
  adminVerifications,
  auditLogs,
} from "@tucatalogo/db/schema";
import { CONSOLE_ENROLLMENT } from "../constants/auth";

export interface AdminRow {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
}

/** Número de administradores (0 = `/init` disponible). */
export async function countAdmins(db: Database): Promise<number> {
  const rows = await db.select({ count: sql<number>`count(*)` }).from(adminUsers);
  return Number(rows[0]?.count ?? 0);
}

export async function findAdminById(db: Database, adminId: string): Promise<AdminRow | null> {
  const rows = await db
    .select({
      id: adminUsers.id,
      email: adminUsers.email,
      name: adminUsers.name,
      emailVerified: adminUsers.emailVerified,
      twoFactorEnabled: adminUsers.twoFactorEnabled,
    })
    .from(adminUsers)
    .where(eq(adminUsers.id, adminId))
    .limit(1);
  return rows[0] ?? null;
}

export async function findAdminByEmail(db: Database, email: string): Promise<AdminRow | null> {
  const rows = await db
    .select({
      id: adminUsers.id,
      email: adminUsers.email,
      name: adminUsers.name,
      emailVerified: adminUsers.emailVerified,
      twoFactorEnabled: adminUsers.twoFactorEnabled,
    })
    .from(adminUsers)
    .where(eq(adminUsers.email, email))
    .limit(1);
  return rows[0] ?? null;
}

export interface CreateAdminInput {
  now: Date;
  user: { id: string; email: string; name: string; emailVerified: boolean };
  account: { id: string; passwordHash: string };
}

/** Crea el admin con su cuenta de credenciales en un `batch` atómico. */
export async function createAdmin(db: Database, input: CreateAdminInput): Promise<void> {
  const { now, user, account } = input;
  await db.batch([
    db.insert(adminUsers).values({
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified,
      twoFactorEnabled: false,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(adminAccounts).values({
      id: account.id,
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: account.passwordHash,
      createdAt: now,
      updatedAt: now,
    }),
  ]);
}

/**
 * Deshace un `/init` que falló al enrolar el 2FA: sin admin no queda acceso
 * abierto ni un email bloqueado para reintentar.
 */
export async function deleteAdmin(db: Database, adminId: string): Promise<void> {
  await db.batch([
    db.delete(adminSessions).where(eq(adminSessions.userId, adminId)),
    db.delete(adminVerifications).where(
      and(
        eq(adminVerifications.value, adminId),
        sql`${adminVerifications.identifier} like ${`${CONSOLE_ENROLLMENT.prefix}%`}`,
      ),
    ),
    db.delete(adminAccounts).where(eq(adminAccounts.userId, adminId)),
    db.delete(adminUsers).where(eq(adminUsers.id, adminId)),
  ]);
}

/**
 * Checks whether 2FA is verified for this admin in `admin_two_factor`.
 */
export async function isTwoFactorVerified(db: Database, adminId: string): Promise<boolean> {
  const rows = await db
    .select({ verified: adminTwoFactor.verified })
    .from(adminTwoFactor)
    .where(eq(adminTwoFactor.userId, adminId))
    .limit(1);
  return rows[0]?.verified === true;
}

/** Returns the admin's two-factor row status, or null if none exists. */
export async function findAdminTwoFactor(
  db: Database,
  adminId: string,
): Promise<{ id: string; verified: boolean } | null> {
  const rows = await db
    .select({ id: adminTwoFactor.id, verified: adminTwoFactor.verified })
    .from(adminTwoFactor)
    .where(eq(adminTwoFactor.userId, adminId))
    .limit(1);
  return rows[0] ?? null;
}

/** Updates the encrypted TOTP secret for an admin's pending 2FA setup. */
export async function updateAdminTwoFactorSecret(
  db: Database,
  adminId: string,
  encryptedSecret: string,
  now: Date,
): Promise<void> {
  await db
    .update(adminTwoFactor)
    .set({ secret: encryptedSecret, updatedAt: now })
    .where(eq(adminTwoFactor.userId, adminId));
}

/** Removes any unverified 2FA setup row left abandoned by the admin. */
export async function deleteUnverifiedAdminTwoFactor(
  db: Database,
  adminId: string,
): Promise<void> {
  await db
    .delete(adminTwoFactor)
    .where(and(eq(adminTwoFactor.userId, adminId), eq(adminTwoFactor.verified, false)));
}

export async function deleteAdminSessionByToken(db: Database, token: string): Promise<void> {
  await db.delete(adminSessions).where(eq(adminSessions.token, token));
}

export interface AuditLogInput {
  id: string;
  actorType: "admin" | "owner" | "system";
  actorId: string | null;
  storeId?: string | null;
  storeSlug?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipHash?: string | null;
  now: Date;
}

/** Append-only (PLAN §6.11): nunca se actualiza ni se borra desde aquí. */
export async function insertAuditLog(db: Database, input: AuditLogInput): Promise<void> {
  await db.insert(auditLogs).values({
    id: input.id,
    actorType: input.actorType,
    actorId: input.actorId,
    storeId: input.storeId ?? null,
    storeSlug: input.storeSlug ?? null,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    ipHash: input.ipHash ?? null,
    createdAt: input.now,
  });
}
