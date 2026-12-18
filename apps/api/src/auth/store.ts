/**
 * Instancia Better Auth del reino **tienda** (PLAN §7.1).
 *
 * - Drizzle/D1 sobre `store_users|sessions|accounts|verifications`.
 * - Email + contraseña, reset por enlace de un solo uso.
 * - Cookie host-only `store.*` (con `__Secure-` fuera de local), sin `domain`.
 * - Sin 2FA: el dueño no lo usa en el MVP.
 * - `requireEmailVerification: true` es seguro porque el usuario se crea ya
 *   verificado en el POST final del registro (el OTP prueba el email).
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
  COOKIE_PREFIX,
  INTERNAL_AUTH_ORIGIN,
  SESSION_POLICY,
} from "../constants/auth";
import type { Env } from "../env";
import { findStoreByMemberUserId } from "../repositories/auth-store";
import { sendPasswordResetEmail, storeOrigin } from "../services/auth-email";
import { resolveStoreMembership } from "../services/auth-store";
import { createAuthLogger, isLocalEnv, requireAuthSecret } from "./shared";

export type StoreAuth = ReturnType<typeof createStoreAuth>;

export function createStoreAuth(env: Env) {
  const db = createDb(env.DB);
  const secure = !isLocalEnv(env);

  return betterAuth({
    appName: "TuCatálogo",
    secret: requireAuthSecret(env, "store"),
    baseURL: INTERNAL_AUTH_ORIGIN,
    basePath: AUTH_BASE_PATH.store,
    trustedOrigins: [INTERNAL_AUTH_ORIGIN],
    logger: createAuthLogger("store"),
    // §7.7 se implementa en D1 (route + counter): el rate limit interno de la
    // librería queda apagado para no tener dos fuentes de verdad.
    rateLimit: { enabled: false },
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
    // `store_users.store_id` es NOT NULL (E05, issue #128) y lo escribe el
    // repositorio del registro/invitaciones, no Better Auth. Se declara como
    // campo adicional oculto para que la validación de esquema de Better Auth
    // reconozca la columna y no rechace cada petición por un falso mismatch.
    user: {
      additionalFields: {
        storeId: {
          type: "string",
          required: false,
          input: false,
          returned: false,
          fieldName: "storeId",
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      autoSignIn: false,
      resetPasswordTokenExpiresIn: 30 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }, request) => {
        // Store password reset links live on the store host; resolve slug from membership.
        // Without an active membership, do not guess a host and do not send an email.
        const requestId = request?.headers.get("x-request-id") ?? undefined;
        const resolved = await findStoreByMemberUserId(db, user.id);
        if (!resolved) {
          console.error(
            JSON.stringify({
              level: "error",
              ...(requestId ? { requestId } : {}),
              message: "Store password reset requested for user without membership",
              userId: user.id,
            }),
          );
          return;
        }
        await resolveStoreMembership(db, resolved.store, user.id, requestId);
        await sendPasswordResetEmail(env, {
          realm: "store",
          to: user.email,
          origin: storeOrigin(env, resolved.store.slug),
          token,
        });
      },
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
        sameSite: "lax",
        secure,
        path: "/",
      },
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
    },
  });
}
