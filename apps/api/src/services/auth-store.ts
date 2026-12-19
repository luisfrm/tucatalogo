/**
 * Store authentication (PLAN §4.5 B / §7.2 / §7.6).
 *
 * The store is always resolved server-side from the internal `x-store-slug`
 * header set by the host-facing worker (never from the body or `?siteId`).
 * Access requires fresh membership in `store_members` (`403 STORE_MISMATCH`
 * without issuing a cookie otherwise), and panel permissions are enforced per
 * endpoint via `requirePermission`.
 */
import type { Database } from "@tucatalogo/db";
import { getSlugRejectionReason, normalizeSlugInput } from "@tucatalogo/shared";
import {
  storeRoleSchema,
  type ForgotPasswordInput,
  type ResetPasswordInput,
  type StoreLoginInput,
  type StoreRole,
  type StoreSessionResponse,
} from "@tucatalogo/types";

import {
  AUTH_HEADERS,
  AUTH_MESSAGES,
  AUTH_REASONS,
  INTERNAL_AUTH_ORIGIN,
  SESSION_POLICY,
} from "../constants/auth";
import type { Env } from "../env";
import { AppError } from "../errors";
import {
  deleteStoreSessionByToken,
  findStoreBySlug,
  findStoreMembershipContext,
  type StoreRow,
} from "../repositories/auth-store";
import { assertRateLimit } from "./rate-limit";
import { hashEmail, hashIp } from "../libs/crypto";
import { asSessionExpiry, asSessionUser, callAuthEndpoint, toAppError, AuthEndpointError, toAuthHeaders } from "../auth/shared";
import type { StoreAuth, StoreAuthScope, StoreLogoutAuth } from "../auth/store";

export interface ResolvedStore {
  store: StoreRow;
  slug: string;
}

/**
 * Slug de la tienda según la cabecera interna. El frontend debe
 * **sobrescribir** `x-store-slug` con el host real (nunca reenviar el valor del
 * navegador). Cualquier intento de resolver la tienda por query (B1) se ignora.
 */
export function resolveStoreSlug(headers: Headers): string | null {
  return headers.get(AUTH_HEADERS.storeSlug);
}

export async function resolveStore(
  db: Database,
  headers: Headers,
): Promise<ResolvedStore> {
  const raw = resolveStoreSlug(headers);
  if (!raw) {
    throw new AppError(
      "VALIDATION_ERROR",
      AUTH_MESSAGES.storeSlugMissing,
      undefined,
      AUTH_REASONS.storeSlugMissing,
    );
  }

  const slug = normalizeSlugInput(raw);
  if (getSlugRejectionReason(slug) !== null) {
    throw new AppError(
      "VALIDATION_ERROR",
      AUTH_MESSAGES.storeSlugInvalid,
      undefined,
      AUTH_REASONS.storeSlugInvalid,
    );
  }

  const store = await findStoreBySlug(db, slug);
  if (!store) {
    throw new AppError("NOT_FOUND", AUTH_MESSAGES.storeNotFound, undefined, AUTH_REASONS.storeNotFound);
  }
  return { store, slug };
}

export interface StoreMembership {
  id: string;
  role: StoreRole;
}

/**
 * Resolves fresh membership for `userId` in `store` and enforces the invariant
 * that the store's `owner` membership row matches `store.ownerId`.
 * Fails closed with 500 + structured log on any data corruption.
 */
export async function resolveStoreMembership(
  db: Database,
  store: Pick<StoreRow, "id" | "ownerId">,
  userId: string,
  requestId?: string,
): Promise<StoreMembership> {
  const { member, ownerMembers } = await findStoreMembershipContext(db, store.id, userId);

  if (ownerMembers.length !== 1 || ownerMembers[0]?.userId !== store.ownerId) {
    console.error(
      JSON.stringify({
        level: "error",
        ...(requestId ? { requestId } : {}),
        message: "Store owner membership invariant violated in D1",
        storeId: store.id,
        ownerMemberCount: ownerMembers.length,
      }),
    );
    throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
  }

  if (!member) {
    throw new AppError(
      "FORBIDDEN",
      AUTH_MESSAGES.storeMismatch,
      undefined,
      AUTH_REASONS.storeMismatch,
    );
  }

  const parsedRole = storeRoleSchema.safeParse(member.role);
  if (!parsedRole.success || (parsedRole.data === "owner") !== (store.ownerId === userId)) {
    console.error(
      JSON.stringify({
        level: "error",
        ...(requestId ? { requestId } : {}),
        message: "Invalid store member role in D1",
        storeId: store.id,
        memberId: member.id,
      }),
    );
    throw new AppError("INTERNAL", "Error interno. Inténtalo de nuevo.");
  }

  return { id: member.id, role: parsedRole.data };
}

export interface StoreLoginResult {
  session: StoreSessionResponse;
  setCookies: string[];
}

/** `POST /auth/store/login`. */
export async function loginStore(
  env: Env,
  db: Database,
  auth: StoreAuth,
  input: StoreLoginInput,
  store: StoreRow,
  request: Request,
  ip: string,
  requestId?: string,
): Promise<StoreLoginResult> {
  const secret = env.BETTER_AUTH_SECRET_STORE;
  if (!secret) {
    throw new AppError("SERVICE_UNAVAILABLE", AUTH_MESSAGES.configMissing);
  }

  await assertRateLimit(
    db,
    "storeLogin",
    `${store.id}:${await hashEmail(secret, input.email)}:${await hashIp(secret, ip)}`,
  );

  const headers = toAuthHeaders(request, ip);

  let result;
  try {
    result = await callAuthEndpoint<{ token?: string; user?: { id: string; email: string; name: string } }>(
      auth.api.signInEmail({
        body: { email: input.email, password: input.password, rememberMe: true },
        headers,
        asResponse: true,
      }),
    );
  } catch (error) {
    if (error instanceof AuthEndpointError) {
      throw toAppError(error, AUTH_MESSAGES.invalidCredentials, AUTH_REASONS.invalidCredentials);
    }
    throw error;
  }

  const user = result.data?.user;
  if (!user?.id) {
    throw new AppError("UNAUTHORIZED", AUTH_MESSAGES.invalidCredentials, undefined, AUTH_REASONS.invalidCredentials);
  }

  let membership: StoreMembership;
  try {
    membership = await resolveStoreMembership(db, store, user.id, requestId);
  } catch (error) {
    // Better Auth already created a session row; revoke it and never forward `Set-Cookie`.
    if (result.data?.token) {
      await deleteStoreSessionByToken(db, result.data.token);
    }
    throw error;
  }

  return {
    session: {
      user: { id: user.id, name: user.name, email: user.email },
      store: {
        id: store.id,
        slug: store.slug,
        name: store.name,
        status: store.status,
      },
      role: membership.role,
      expiresAt: new Date(
        Date.now() + SESSION_POLICY.store.expiresInSeconds * 1000,
      ).toISOString(),
    },
    setCookies: result.setCookies,
  };
}

export interface StoreSessionResult {
  session: StoreSessionResponse;
  setCookies: string[];
}

/** `GET /auth/store/session`: sesión + tienda para el loader del panel. */
export async function readStoreSession(
  db: Database,
  auth: StoreAuth,
  store: StoreRow,
  request: Request,
  ip: string,
  requestId?: string,
): Promise<StoreSessionResult | null> {
  const headers = toAuthHeaders(request, ip);
  // Read without refreshing first so a cookie from another store cannot extend
  // its session in D1 or emit a Set-Cookie before membership is verified.
  let result = await callAuthEndpoint<unknown>(
    auth.api.getSession({
      headers,
      query: { disableRefresh: true },
      asResponse: true,
    }),
  );

  const user = asSessionUser(result.data);
  if (!user) return null;

  const membership = await resolveStoreMembership(db, store, user.id, requestId);

  const expiresAtIso = asSessionExpiry(result.data);
  const expiresAtMs = Date.parse(expiresAtIso);
  const { expiresInSeconds, updateAgeSeconds } = SESSION_POLICY.store;
  const needsRefresh =
    Number.isFinite(expiresAtMs) &&
    expiresAtMs - expiresInSeconds * 1000 + updateAgeSeconds * 1000 <= Date.now();

  if (needsRefresh) {
    result = await callAuthEndpoint<unknown>(
      auth.api.getSession({ headers, asResponse: true }),
    );
  }

  return {
    session: {
      user: { id: user.id, name: user.name, email: user.email },
      store: { id: store.id, slug: store.slug, name: store.name, status: store.status },
      role: membership.role,
      expiresAt: asSessionExpiry(result.data),
    },
    setCookies: result.setCookies,
  };
}

/** `POST /auth/store/logout`: invalida la fila de sesión y borra la cookie. */
export async function logoutStore(
  auth: StoreLogoutAuth,
  request: Request,
  ip: string,
): Promise<string[]> {
  const result = await callAuthEndpoint<{ success?: boolean }>(
    auth.api.signOut({ headers: toAuthHeaders(request, ip), asResponse: true }),
  );
  return result.setCookies;
}

/** `POST /auth/store/password/forgot`: misma respuesta exista o no el email en esa tienda. */
export async function requestStorePasswordReset(
  env: Env,
  db: Database,
  auth: StoreAuth,
  store: StoreAuthScope,
  input: ForgotPasswordInput,
  request: Request,
  ip: string,
  requestId?: string,
): Promise<void> {
  const secret = env.BETTER_AUTH_SECRET_STORE;
  if (!secret) {
    throw new AppError("SERVICE_UNAVAILABLE", AUTH_MESSAGES.configMissing);
  }

  await assertRateLimit(
    db,
    "passwordResetByEmail",
    `${store.id}:${await hashEmail(secret, input.email)}`,
  );
  await assertRateLimit(db, "passwordResetByIp", await hashIp(secret, ip));

  const authHeaders = toAuthHeaders(request, ip);
  // Propagate server-generated requestId on the internal sanitized headers so
  // Better Auth's sendResetPassword callback can log it without client spoofing.
  if (requestId) {
    authHeaders.set("x-request-id", requestId);
  }
  const authRequest = new Request(INTERNAL_AUTH_ORIGIN, {
    method: "POST",
    headers: authHeaders,
  });

  try {
    await callAuthEndpoint(
      auth.api.requestPasswordReset({
        body: { email: input.email },
        headers: authHeaders,
        request: authRequest,
        asResponse: true,
      }),
    );
  } catch (error) {
    if (error instanceof AuthEndpointError && error.status >= 500) {
      throw toAppError(error, AUTH_MESSAGES.configMissing);
    }
    // El endpoint real ya responde igual para emails inexistentes; si aun así
    // falla por validación, la respuesta sigue siendo la misma para el cliente.
  }
}

/** `POST /auth/store/password/reset`. */
export async function resetStorePassword(
  env: Env,
  db: Database,
  auth: StoreAuth,
  input: ResetPasswordInput,
  request: Request,
  ip: string,
): Promise<void> {
  const secret = env.BETTER_AUTH_SECRET_STORE;
  if (!secret) {
    throw new AppError("SERVICE_UNAVAILABLE", AUTH_MESSAGES.configMissing);
  }
  // B4: frena la fuerza bruta de tokens inválidos desde una misma IP.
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
