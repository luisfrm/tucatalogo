/**
 * Console realm authentication service.
 *
 * - `/init` is one-time: if an admin already exists -> **410**. Protected
 *   externally by Cloudflare Access on `/init`, plus IP rate limit and race
 *   guard.
 * - Optional TOTP 2FA: admins start with 2FA disabled and can enable or
 *   disable it at any time from console settings.
 * - When 2FA IS enabled (`twoFactorEnabled = true` and
 *   `admin_two_factor.verified = true`), login issues only the `console.two_factor`
 *   challenge cookie and never emits a session cookie until `/2fa/verify`
 *   succeeds (preserving invariant M1).
 * - Password reset revokes active sessions and never disables 2FA.
 */
import type { Database } from "@tucatalogo/db";
import type {
  ConsoleInitInput,
  ConsoleInitResponse,
  ConsoleLoginInput,
  ConsoleLoginResponse,
  ForgotPasswordInput,
  ResetPasswordInput,
  TwoFactorConfirmInput,
  TwoFactorDisableInput,
  TwoFactorEnableInput,
  TwoFactorEnableResponse,
  TwoFactorVerifyInput,
} from "@tucatalogo/types";
import { hashPassword, symmetricEncrypt } from "better-auth/crypto";

import type { ConsoleAuth } from "../auth/console";
import {
  asSessionExpiry,
  asSessionUser,
  AuthEndpointError,
  callAuthEndpoint,
  toAppError,
  toAuthHeaders,
} from "../auth/shared";
import {
  AUTH_MESSAGES,
  AUTH_REASONS,
  CONSOLE_TOTP_ISSUER,
} from "../constants/auth";
import type { Env } from "../env";
import { AppError } from "../errors";
import { hashEmail, hashIp } from "../libs/crypto";
import { buildOtpAuthUri, generateBase32TotpSecret } from "../libs/totp";
import {
  countAdmins,
  createAdmin,
  deleteAdmin,
  deleteAdminSessionByToken,
  deleteUnverifiedAdminTwoFactor,
  findAdminByEmail,
  findAdminTwoFactor,
  insertAuditLog,
  isTwoFactorVerified,
  updateAdminTwoFactorSecret,
} from "../repositories/auth-console";
import { assertRateLimit } from "./rate-limit";

function requireConsoleSecret(env: Env): string {
  const secret = env.BETTER_AUTH_SECRET_CONSOLE;
  if (!secret || secret.length < 16) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Falta BETTER_AUTH_SECRET_CONSOLE",
      }),
    );
    throw new AppError("SERVICE_UNAVAILABLE", AUTH_MESSAGES.configMissing);
  }
  return secret;
}

function consumedError(): AppError {
  return new AppError(
    "GONE",
    AUTH_MESSAGES.initConsumed,
    undefined,
    AUTH_REASONS.initConsumed,
  );
}

function alreadyEnabledError(): AppError {
  return new AppError(
    "CONFLICT",
    AUTH_MESSAGES.twoFactorAlreadyEnabled,
    undefined,
    AUTH_REASONS.twoFactorAlreadyEnabled,
  );
}

/** Console auth audit log helper: never logs email, password, or codes. */
async function recordConsoleAudit(
  db: Database,
  input: {
    action:
      | "admin.login"
      | "admin.login_failed"
      | "admin.2fa_enabled"
      | "admin.2fa_disabled";
    adminId: string | null;
    ipHash: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await insertAuditLog(db, {
    id: crypto.randomUUID(),
    actorType: input.adminId ? "admin" : "system",
    actorId: input.adminId,
    action: input.action,
    targetType: "admin",
    targetId: input.adminId,
    metadata: input.metadata ?? null,
    ipHash: input.ipHash,
    now: new Date(),
  });
}

/** `GET /auth/console/init-status`. */
export async function getInitStatus(db: Database): Promise<{ available: boolean }> {
  return { available: (await countAdmins(db)) === 0 };
}

export interface ConsoleInitResult {
  response: ConsoleInitResponse;
  setCookies: string[];
}

/**
 * `POST /auth/console/init`: creates the single console admin with 2FA
 * disabled by default and opens a session immediately.
 */
export async function initConsole(
  env: Env,
  db: Database,
  auth: ConsoleAuth,
  input: ConsoleInitInput,
  request: Request,
  ip: string,
): Promise<ConsoleInitResult> {
  if ((await countAdmins(db)) > 0) {
    throw consumedError();
  }

  const secret = requireConsoleSecret(env);
  const ipHash = await hashIp(secret, ip);
  await assertRateLimit(db, "consoleInitByIp", ipHash);

  const now = new Date();
  const adminId = crypto.randomUUID();
  await createAdmin(db, {
    now,
    user: { id: adminId, email: input.email, name: input.name, emailVerified: true },
    account: { id: crypto.randomUUID(), passwordHash: await hashPassword(input.password) },
  });

  // Handle concurrent `/init` requests: only the first survives.
  if ((await countAdmins(db)) !== 1) {
    await deleteAdmin(db, adminId);
    throw consumedError();
  }

  try {
    const signIn = await callAuthEndpoint<{ token?: string }>(
      auth.api.signInEmail({
        body: { email: input.email, password: input.password },
        headers: toAuthHeaders(request, ip),
        asResponse: true,
      }),
    );

    if (signIn.setCookies.length === 0) {
      throw new AppError("INTERNAL", "No pudimos abrir la sesión inicial.");
    }

    await insertAuditLog(db, {
      id: crypto.randomUUID(),
      actorType: "admin",
      actorId: adminId,
      action: "admin.init",
      targetType: "admin",
      targetId: adminId,
      metadata: { source: "init" },
      ipHash,
      now,
    });

    return {
      response: {
        admin: {
          id: adminId,
          name: input.name,
          email: input.email,
          twoFactorEnabled: false,
        },
      },
      setCookies: signIn.setCookies,
    };
  } catch (error) {
    // Roll back admin creation so `/init` stays open if sign-in fails.
    await deleteAdmin(db, adminId).catch(() => undefined);
    if (error instanceof AuthEndpointError) {
      throw toAppError(error, "No pudimos crear el administrador.");
    }
    throw error;
  }
}

export interface ConsoleLoginResult {
  response: ConsoleLoginResponse;
  setCookies: string[];
}

/**
 * `POST /auth/console/login`:
 * - If 2FA is enabled, returns `{ admin: null, twoFactorRequired: true }` with
 *   only the `console.two_factor` challenge cookie (no session cookie).
 * - If 2FA is disabled, opens the session directly and records `admin.login`.
 */
export async function loginConsole(
  env: Env,
  db: Database,
  auth: ConsoleAuth,
  input: ConsoleLoginInput,
  request: Request,
  ip: string,
): Promise<ConsoleLoginResult> {
  const secret = requireConsoleSecret(env);
  const ipHash = await hashIp(secret, ip);
  await assertRateLimit(
    db,
    "consoleLogin",
    `${await hashEmail(secret, input.email)}:${ipHash}`,
  );

  let result;
  try {
    result = await callAuthEndpoint<{ twoFactorRedirect?: boolean; token?: string }>(
      auth.api.signInEmail({
        body: { email: input.email, password: input.password },
        headers: toAuthHeaders(request, ip),
        asResponse: true,
      }),
    );
  } catch (error) {
    if (error instanceof AuthEndpointError) {
      const admin = await findAdminByEmail(db, input.email).catch(() => null);
      await recordConsoleAudit(db, {
        action: "admin.login_failed",
        adminId: admin?.id ?? null,
        ipHash,
        metadata: { stage: "password" },
      }).catch((auditError: unknown) => {
        console.error(
          JSON.stringify({
            level: "error",
            message: "No se pudo auditar el login fallido del console",
            error: auditError instanceof Error ? auditError.message : String(auditError),
          }),
        );
      });
      throw toAppError(error, AUTH_MESSAGES.invalidCredentials, AUTH_REASONS.invalidCredentials);
    }
    throw error;
  }

  if (result.data?.twoFactorRedirect) {
    // Better Auth `two_factor` challenge cookie (10 min). No session yet.
    return {
      response: { admin: null, twoFactorRequired: true },
      setCookies: result.setCookies,
    };
  }

  const user = asSessionUser(result.data);
  if (!user) {
    throw new AppError(
      "UNAUTHORIZED",
      AUTH_MESSAGES.invalidCredentials,
      undefined,
      AUTH_REASONS.invalidCredentials,
    );
  }

  // Fail-closed guard against inconsistent DB state (verified 2FA row while flag is false).
  if (await isTwoFactorVerified(db, user.id)) {
    if (result.data?.token) {
      await deleteAdminSessionByToken(db, result.data.token).catch(() => undefined);
    }
    throw new AppError(
      "FORBIDDEN",
      AUTH_MESSAGES.twoFactorRequired,
      undefined,
      AUTH_REASONS.twoFactorRequired,
    );
  }

  // Remove any abandoned unverified 2FA setup so settings start clean.
  await deleteUnverifiedAdminTwoFactor(db, user.id).catch(() => undefined);

  await recordConsoleAudit(db, {
    action: "admin.login",
    adminId: user.id,
    ipHash,
    metadata: { stage: "password", twoFactor: false },
  }).catch(() => undefined);

  return {
    response: {
      admin: {
        id: user.id,
        name: user.name,
        email: user.email,
        twoFactorEnabled: false,
      },
      twoFactorRequired: false,
    },
    setCookies: result.setCookies,
  };
}

export interface ConsoleSessionResult {
  response: {
    admin: { id: string; name: string; email: string; twoFactorEnabled: boolean };
    expiresAt: string;
  };
  setCookies: string[];
}

/** `GET /auth/console/session`: validates session and 2FA state consistency. */
export async function readConsoleSession(
  db: Database,
  auth: ConsoleAuth,
  request: Request,
  ip: string,
): Promise<ConsoleSessionResult | null> {
  const result = await callAuthEndpoint<unknown>(
    auth.api.getSession({ headers: toAuthHeaders(request, ip), asResponse: true }),
  );

  const user = asSessionUser(result.data);
  if (!user) return null;

  const twoFactorVerified = await isTwoFactorVerified(db, user.id);
  if (user.twoFactorEnabled !== twoFactorVerified) {
    throw new AppError(
      "FORBIDDEN",
      AUTH_MESSAGES.twoFactorRequired,
      undefined,
      AUTH_REASONS.twoFactorRequired,
    );
  }

  return {
    response: {
      admin: {
        id: user.id,
        name: user.name,
        email: user.email,
        twoFactorEnabled: user.twoFactorEnabled,
      },
      expiresAt: asSessionExpiry(result.data),
    },
    setCookies: result.setCookies,
  };
}

/** `POST /auth/console/logout`. */
export async function logoutConsole(
  auth: ConsoleAuth,
  request: Request,
  ip: string,
): Promise<string[]> {
  const result = await callAuthEndpoint<{ success?: boolean }>(
    auth.api.signOut({ headers: toAuthHeaders(request, ip), asResponse: true }),
  );
  return result.setCookies;
}

/**
 * `POST /auth/console/2fa/enable`: verifies the admin's current password,
 * generates a standard 160-bit (32-char Base32) TOTP secret compatible with
 * Microsoft Authenticator and other RFC 6238 apps, and returns the URI,
 * manual secret, and backup codes without activating 2FA until confirmed.
 */
export async function enableConsoleTwoFactor(
  env: Env,
  db: Database,
  auth: ConsoleAuth,
  admin: { id: string; email: string; twoFactorEnabled: boolean },
  input: TwoFactorEnableInput,
  request: Request,
  ip: string,
): Promise<TwoFactorEnableResponse> {
  requireConsoleSecret(env);
  await assertRateLimit(db, "consoleTwoFactor", `enable:${admin.id}`);

  if (admin.twoFactorEnabled || (await isTwoFactorVerified(db, admin.id))) {
    throw alreadyEnabledError();
  }

  try {
    const enable = await callAuthEndpoint<{ totpURI?: string; backupCodes?: string[] }>(
      auth.api.enableTwoFactor({
        body: { password: input.password, method: "totp" },
        headers: toAuthHeaders(request, ip),
        asResponse: true,
      }),
    );

    if (!enable.data?.totpURI || !enable.data.backupCodes) {
      throw new AppError("INTERNAL", "No pudimos iniciar la configuración del autenticador.");
    }

    // Replace Better Auth's 32-byte UTF-8 secret with a canonical 20-byte
    // (160-bit, 32-char Base32) secret stored with the `base32:` prefix that
    // Better Auth's `decryptTOTPSecret` natively decodes.
    const secretBase32 = generateBase32TotpSecret();
    const authContext = await auth.$context;
    const encryptedSecret = await symmetricEncrypt({
      key: authContext.secretConfig,
      data: `base32:${secretBase32}`,
    });
    await updateAdminTwoFactorSecret(db, admin.id, encryptedSecret, new Date());

    const totpUri = buildOtpAuthUri({
      issuer: CONSOLE_TOTP_ISSUER,
      account: admin.email,
      secret: secretBase32,
      digits: 6,
      period: 30,
    });

    return {
      totpUri,
      secret: secretBase32,
      issuer: CONSOLE_TOTP_ISSUER,
      account: admin.email,
      backupCodes: enable.data.backupCodes,
    };
  } catch (error) {
    if (error instanceof AuthEndpointError) {
      if (error.authCode === "TOTP_ALREADY_ENABLED") throw alreadyEnabledError();
      if (error.authCode === "INVALID_PASSWORD") {
        throw new AppError(
          "UNAUTHORIZED",
          AUTH_MESSAGES.invalidPassword,
          undefined,
          AUTH_REASONS.invalidPassword,
        );
      }
      throw toAppError(error, "No pudimos iniciar la configuración del autenticador.");
    }
    throw error;
  }
}

/**
 * `POST /auth/console/2fa/confirm`: verifies the first 6-digit TOTP code
 * from Settings, activates `twoFactorEnabled = true` and `verified = true`,
 * rotates the session cookie, and writes `admin.2fa_enabled`.
 */
export async function confirmConsoleTwoFactor(
  env: Env,
  db: Database,
  auth: ConsoleAuth,
  admin: { id: string; twoFactorEnabled: boolean },
  input: TwoFactorConfirmInput,
  request: Request,
  ip: string,
): Promise<string[]> {
  const secret = requireConsoleSecret(env);
  const ipHash = await hashIp(secret, ip);
  await assertRateLimit(db, "consoleTwoFactor", `confirm:${admin.id}`);

  const twoFactor = await findAdminTwoFactor(db, admin.id);
  if (!twoFactor) {
    throw new AppError(
      "VALIDATION_ERROR",
      AUTH_MESSAGES.twoFactorSetupRequired,
      undefined,
      AUTH_REASONS.twoFactorSetupRequired,
    );
  }
  if (twoFactor.verified || admin.twoFactorEnabled) {
    throw alreadyEnabledError();
  }

  try {
    const result = await callAuthEndpoint<unknown>(
      auth.api.verifyTOTP({
        body: { code: input.code },
        headers: toAuthHeaders(request, ip),
        asResponse: true,
      }),
    );

    await recordConsoleAudit(db, {
      action: "admin.2fa_enabled",
      adminId: admin.id,
      ipHash,
      metadata: { method: "totp" },
    }).catch(() => undefined);

    return result.setCookies;
  } catch (error) {
    if (error instanceof AuthEndpointError) {
      if (error.status === 429) {
        throw toAppError(error, AUTH_MESSAGES.rateLimited);
      }
      throw new AppError(
        "UNAUTHORIZED",
        AUTH_MESSAGES.twoFactorInvalid,
        undefined,
        AUTH_REASONS.twoFactorInvalid,
      );
    }
    throw error;
  }
}

/**
 * `POST /auth/console/2fa/disable`: disables 2FA after verifying the admin's
 * current password, rotates the session cookie, and writes `admin.2fa_disabled`.
 */
export async function disableConsoleTwoFactor(
  env: Env,
  db: Database,
  auth: ConsoleAuth,
  admin: { id: string; twoFactorEnabled: boolean },
  input: TwoFactorDisableInput,
  request: Request,
  ip: string,
): Promise<string[]> {
  const secret = requireConsoleSecret(env);
  const ipHash = await hashIp(secret, ip);
  await assertRateLimit(db, "consoleTwoFactor", `disable:${admin.id}`);

  if (!admin.twoFactorEnabled && !(await isTwoFactorVerified(db, admin.id))) {
    throw new AppError(
      "CONFLICT",
      AUTH_MESSAGES.twoFactorNotEnabled,
      undefined,
      AUTH_REASONS.twoFactorNotEnabled,
    );
  }

  try {
    const result = await callAuthEndpoint<{ status?: boolean }>(
      auth.api.disableTwoFactor({
        body: { password: input.password },
        headers: toAuthHeaders(request, ip),
        asResponse: true,
      }),
    );

    await recordConsoleAudit(db, {
      action: "admin.2fa_disabled",
      adminId: admin.id,
      ipHash,
    }).catch(() => undefined);

    return result.setCookies;
  } catch (error) {
    if (error instanceof AuthEndpointError) {
      if (error.authCode === "INVALID_PASSWORD") {
        throw new AppError(
          "UNAUTHORIZED",
          AUTH_MESSAGES.invalidPassword,
          undefined,
          AUTH_REASONS.invalidPassword,
        );
      }
      throw toAppError(error, "No pudimos desactivar la autenticación en dos pasos.");
    }
    throw error;
  }
}

/**
 * `POST /auth/console/2fa/verify`: verifies a TOTP or single-use backup code
 * against the `console.two_factor` challenge cookie emitted on login.
 */
export async function verifyConsoleTwoFactor(
  env: Env,
  db: Database,
  auth: ConsoleAuth,
  input: TwoFactorVerifyInput,
  request: Request,
  ip: string,
): Promise<string[]> {
  const secret = requireConsoleSecret(env);
  const ipHash = await hashIp(secret, ip);
  await assertRateLimit(db, "consoleTwoFactor", ipHash);

  try {
    const result = await callAuthEndpoint<unknown>(
      callVerify(auth, input, toAuthHeaders(request, ip)),
    );
    const user = asSessionUser(result.data);
    await recordConsoleAudit(db, {
      action: "admin.login",
      adminId: user?.id ?? null,
      ipHash,
      metadata: { stage: "2fa", method: input.type },
    }).catch(() => undefined);
    return result.setCookies;
  } catch (error) {
    if (error instanceof AuthEndpointError) {
      await recordConsoleAudit(db, {
        action: "admin.login_failed",
        adminId: null,
        ipHash,
        metadata: { stage: "2fa", method: input.type },
      }).catch(() => undefined);
      if (error.status === 429) {
        throw toAppError(error, AUTH_MESSAGES.rateLimited);
      }
      throw new AppError(
        "UNAUTHORIZED",
        AUTH_MESSAGES.twoFactorInvalid,
        undefined,
        AUTH_REASONS.twoFactorInvalid,
      );
    }
    throw error;
  }
}

function callVerify(
  auth: ConsoleAuth,
  input: TwoFactorVerifyInput,
  headers: Headers,
): Promise<Response> {
  return input.type === "backup"
    ? auth.api.verifyBackupCode({
        body: { code: input.code },
        headers,
        asResponse: true,
      })
    : auth.api.verifyTOTP({
        body: { code: input.code },
        headers,
        asResponse: true,
      });
}

/** `POST /auth/console/password/forgot`: always returns 202. */
export async function requestConsolePasswordReset(
  env: Env,
  db: Database,
  auth: ConsoleAuth,
  input: ForgotPasswordInput,
  request: Request,
  ip: string,
): Promise<void> {
  const secret = requireConsoleSecret(env);
  await assertRateLimit(db, "passwordResetByEmail", await hashEmail(secret, input.email));
  await assertRateLimit(db, "passwordResetByIp", await hashIp(secret, ip));

  try {
    await callAuthEndpoint(
      auth.api.requestPasswordReset({
        body: { email: input.email },
        headers: toAuthHeaders(request, ip),
        asResponse: true,
      }),
    );
  } catch (error) {
    if (error instanceof AuthEndpointError && error.status >= 500) {
      throw toAppError(error, AUTH_MESSAGES.configMissing);
    }
  }
}

/** `POST /auth/console/password/reset`: revokes sessions without skipping 2FA. */
export async function resetConsolePassword(
  env: Env,
  db: Database,
  auth: ConsoleAuth,
  input: ResetPasswordInput,
  request: Request,
  ip: string,
): Promise<void> {
  const secret = requireConsoleSecret(env);
  await assertRateLimit(db, "passwordResetTokenByIp", await hashIp(secret, ip));

  try {
    await callAuthEndpoint(
      auth.api.resetPassword({
        body: { token: input.token, newPassword: input.password },
        headers: toAuthHeaders(request, ip),
        asResponse: true,
      }),
    );
  } catch (error) {
    if (error instanceof AuthEndpointError) {
      throw new AppError(
        "VALIDATION_ERROR",
        "El enlace no es válido o caducó. Pide uno nuevo.",
        undefined,
        "RESET_TOKEN_INVALID",
      );
    }
    throw error;
  }
}
