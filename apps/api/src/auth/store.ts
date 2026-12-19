/**
 * Instancia Better Auth del reino **tienda** (PLAN §7.1, E05 #129).
 *
 * - Drizzle/D1 sobre `store_users|sessions|accounts|verifications`, acotado
 *   estrictamente al `storeId` resuelto en servidor desde `x-store-slug`.
 * - Email + contraseña, reset por enlace de un solo uso (verificaciones bajo
 *   `store:<storeId>:` para aislar completamente dos tiendas con el mismo email).
 * - Cookie host-only `store.*` (con `__Secure-` fuera de local), sin `domain`.
 * - Sin 2FA: el dueño no lo usa en el MVP.
 * - `requireEmailVerification: true` es seguro porque el usuario se crea ya
 *   verificado en el POST final del registro o al aceptar invitación.
 */
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth";

import { createDb } from "@tucatalogo/db";
import {
  storeAccounts,
  storeSessions,
  storeUsers,
  storeVerifications,
} from "@tucatalogo/db/schema";

import {
  AUTH_BASE_PATH,
  AUTH_REASONS,
  COOKIE_PREFIX,
  INTERNAL_AUTH_ORIGIN,
  SESSION_POLICY,
} from "../constants/auth";
import type { Env } from "../env";
import { AppError } from "../errors";
import { sendPasswordResetEmail, storeOrigin } from "../services/auth-email";
import { resolveStoreMembership } from "../services/auth-store";
import { createAuthLogger, isLocalEnv, requireAuthSecret } from "./shared";
import { createStoreScopedAdapter } from "./store-adapter";

/** Identidad mínima de la tienda resuelta en servidor desde `x-store-slug`. */
export interface StoreAuthScope {
  id: string;
  slug: string;
  ownerId: string;
}

export type StoreAuth = ReturnType<typeof createStoreAuth>;
export type StoreLogoutAuth = ReturnType<typeof createStoreLogoutAuth>;

const STORE_USER_ADDITIONAL_FIELDS = {
  // `store_users.store_id` es NOT NULL (E05, issue #128) y lo escribe el
  // repositorio del registro/invitaciones, no Better Auth. Se declara como
  // campo adicional oculto para que la validación de esquema de Better Auth
  // reconozca la columna y el adapter acotado pueda filtrar por `storeId`.
  storeId: {
    type: "string" as const,
    required: false,
    input: false,
    returned: false,
    fieldName: "storeId",
  },
};

function commonStoreAuthConfig(env: Env) {
  const secure = !isLocalEnv(env);
  return {
    appName: "TuCatálogo",
    secret: requireAuthSecret(env, "store"),
    baseURL: INTERNAL_AUTH_ORIGIN,
    basePath: AUTH_BASE_PATH.store,
    trustedOrigins: [INTERNAL_AUTH_ORIGIN],
    logger: createAuthLogger("store"),
    // §7.7 se implementa en D1 (route + counter): el rate limit interno de la
    // librería queda apagado para no tener dos fuentes de verdad.
    rateLimit: { enabled: false },
    user: {
      additionalFields: STORE_USER_ADDITIONAL_FIELDS,
    },
    emailVerification: {
      sendOnSignUp: false,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
    },
    session: {
      expiresIn: SESSION_POLICY.store.expiresInSeconds,
      updateAge: SESSION_POLICY.store.updateAgeSeconds,
      cookieCache: { enabled: false },
    },
    advanced: {
      cookiePrefix: COOKIE_PREFIX.store,
      useSecureCookies: secure,
      disableCSRFCheck: false,
      disableOriginCheck: false,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax" as const,
        secure,
        path: "/",
      },
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
    },
  };
}

export function createStoreAuth(env: Env, store: StoreAuthScope) {
  const db = createDb(env.DB);

  return betterAuth({
    ...commonStoreAuthConfig(env),
    database: createStoreScopedAdapter(db, store.id),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      autoSignIn: false,
      resetPasswordTokenExpiresIn: 30 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }, request) => {
        // Store password reset links live on the server-resolved store host.
        // Re-verify active membership (and the owner invariant) in this store before emailing.
        const requestId = request?.headers.get("x-request-id") ?? undefined;
        try {
          await resolveStoreMembership(db, store, user.id, requestId);
        } catch (error) {
          if (error instanceof AppError && error.reason === AUTH_REASONS.storeMismatch) {
            console.error(
              JSON.stringify({
                level: "error",
                ...(requestId ? { requestId } : {}),
                message: "Store password reset requested for user without membership",
                storeId: store.id,
                userId: user.id,
              }),
            );
            return;
          }
          throw error;
        }
        await sendPasswordResetEmail(env, {
          realm: "store",
          to: user.email,
          origin: storeOrigin(env, store.slug),
          token,
        });
      },
    },
  });
}

/**
 * Instancia reducida solo para `POST /auth/store/logout`: invalida la fila de
 * `store_sessions` por token de cookie y emite la cookie de borrado sin
 * depender de `x-store-slug`. `emailAndPassword` queda deshabilitado para que
 * nunca pueda usarse para login ni reset sin scope de tienda.
 */
export function createStoreLogoutAuth(env: Env) {
  const db = createDb(env.DB);

  return betterAuth({
    ...commonStoreAuthConfig(env),
    database: drizzleAdapter(db, {
      provider: "sqlite",
      transaction: false,
      schema: {
        user: storeUsers,
        session: storeSessions,
        account: storeAccounts,
        verification: storeVerifications,
      },
    }),
    emailAndPassword: { enabled: false },
  });
}
