/**
 * Session and authorization middlewares for panel and console routes.
 *
 * Rules (PLAN §7.2 / §7.8):
 * - `storeId` always comes from server-resolved `x-store-slug` plus the
 *   store-realm session, never from body, query (`?siteId` removed in B1),
 *   or browser headers.
 * - The store session must belong to an active member in `store_members`
 *   (re-read fresh per request; `403 STORE_MISMATCH` if absent), and each panel
 *   endpoint enforces its role permission via `requirePermission` (`403 ROLE_FORBIDDEN`).
 * - Console sessions require verified 2FA (`admin_two_factor.verified = 1`);
 *   a store cookie never opens console and vice versa.
 */
import type { MiddlewareHandler } from "hono";

import type { Database } from "@tucatalogo/db";
import { createDb } from "@tucatalogo/db";
import { can, type PermissionAction, type PermissionModule } from "@tucatalogo/shared";
import { MEMBER_ERROR_REASONS } from "@tucatalogo/types";

import { getConsoleAuth, getStoreAuth } from "../auth";
import { asSessionUser, callAuthEndpoint, toAuthHeaders } from "../auth/shared";
import { AUTH_MESSAGES, AUTH_REASONS } from "../constants/auth";
import { AppError } from "../errors";
import { getClientIp } from "../libs/ip";
import { isTwoFactorVerified } from "../repositories/auth-console";
import { resolveStore, resolveStoreMembership } from "../services/auth-store";
import type { AppEnv } from "../types";
import { sessionRole } from "./store-context";

export function dbFor(c: { env: AppEnv["Bindings"] }): Database {
  return createDb(c.env.DB);
}

/**
 * Requires a valid store-realm session and an active membership in the resolved
 * host store. Re-reads membership from `store_members` on every request and
 * attaches `store`, `storeId`, `storeSlug`, `storeUser`, and `storeRole`.
 */
export const requireStoreSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const db = dbFor(c);
  const { store, slug } = await resolveStore(db, c.req.raw.headers);

  const auth = getStoreAuth(c.env, store);
  const ip = getClientIp(c.req.raw.headers);

  const result = await callAuthEndpoint<unknown>(
    auth.api.getSession({
      headers: toAuthHeaders(c.req.raw, ip),
      query: { disableRefresh: true },
      asResponse: true,
    }),
  );
  const user = asSessionUser(result.data);
  if (!user) {
    throw new AppError("UNAUTHORIZED", "Inicia sesión para continuar.");
  }

  const membership = await resolveStoreMembership(db, store, user.id, c.get("requestId"));

  c.set("store", store);
  c.set("storeId", store.id);
  c.set("storeSlug", slug);
  c.set("storeUser", { id: user.id, email: user.email, name: user.name });
  c.set("storeRole", membership.role);

  await next();
};

/**
 * Enforces the shared role permission matrix on a panel route after
 * `requireStoreSession` has populated `storeRole`.
 */
export function requirePermission(
  module: PermissionModule,
  action: PermissionAction,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const role = sessionRole(c);
    if (!can(role, module, action)) {
      throw new AppError(
        "FORBIDDEN",
        AUTH_MESSAGES.roleForbidden,
        undefined,
        MEMBER_ERROR_REASONS.roleForbidden,
      );
    }
    await next();
  };
}

/**
 * Requires a valid console admin session.
 * When 2FA is enabled on the account, `admin_two_factor.verified` must match
 * `twoFactorEnabled` (fail-closed if inconsistent).
 */
export const requireAdminSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = getConsoleAuth(c.env);
  const ip = getClientIp(c.req.raw.headers);

  const result = await callAuthEndpoint<unknown>(
    auth.api.getSession({ headers: toAuthHeaders(c.req.raw, ip), asResponse: true }),
  );
  const user = asSessionUser(result.data);
  if (!user) {
    throw new AppError("UNAUTHORIZED", "Inicia sesión para continuar.");
  }

  const twoFactorVerified = await isTwoFactorVerified(dbFor(c), user.id);
  if (user.twoFactorEnabled !== twoFactorVerified) {
    throw new AppError(
      "FORBIDDEN",
      AUTH_MESSAGES.twoFactorRequired,
      undefined,
      AUTH_REASONS.twoFactorRequired,
    );
  }

  c.set("adminId", user.id);
  c.set("adminUser", {
    id: user.id,
    email: user.email,
    name: user.name,
    twoFactorEnabled: user.twoFactorEnabled,
  });

  await next();
};
