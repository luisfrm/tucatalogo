/**
 * Console realm auth routes (`/auth/console/*`).
 *
 * `/init` is one-time and protected externally by Cloudflare Access.
 * 2FA is optional and can be enabled or disabled from console settings;
 * when enabled, login requires `/2fa/verify` and password reset never skips it.
 */
import { Hono } from "hono";

import {
  consoleInitSchema,
  consoleLoginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  twoFactorConfirmSchema,
  twoFactorDisableSchema,
  twoFactorEnableSchema,
  twoFactorVerifySchema,
} from "@tucatalogo/types";

import { getConsoleAuth } from "../auth";
import { applySetCookies } from "../auth/shared";
import { AppError } from "../errors";
import { getClientIp } from "../libs/ip";
import { parseJsonBody } from "../libs/validate";
import { dbFor, requireAdminSession } from "../middleware/session";
import {
  confirmConsoleTwoFactor,
  disableConsoleTwoFactor,
  enableConsoleTwoFactor,
  getInitStatus,
  initConsole,
  loginConsole,
  logoutConsole,
  readConsoleSession,
  requestConsolePasswordReset,
  resetConsolePassword,
  verifyConsoleTwoFactor,
} from "../services/auth-console";
import type { AppEnv } from "../types";

function requireAdminActor(c: { get(key: "adminUser"): AppEnv["Variables"]["adminUser"] }) {
  const admin = c.get("adminUser");
  if (!admin) {
    throw new AppError("INTERNAL", "Contexto de admin ausente.");
  }
  return admin;
}

export const consoleAuthRoutes = new Hono<AppEnv>()
  /** GET /auth/console/init-status — whether initial admin setup is still open. */
  .get("/init-status", async (c) => {
    const status = await getInitStatus(dbFor(c));
    return c.json(status);
  })
  /** POST /auth/console/init — one-time initial admin creation (410 afterwards). */
  .post("/init", async (c) => {
    const input = await parseJsonBody(c, consoleInitSchema);
    const result = await initConsole(
      c.env,
      dbFor(c),
      getConsoleAuth(c.env),
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );

    applySetCookies(c, result.setCookies);
    return c.json(result.response, 201);
  })
  /** POST /auth/console/login — password sign-in (or 2FA challenge if enabled). */
  .post("/login", async (c) => {
    const input = await parseJsonBody(c, consoleLoginSchema);
    const result = await loginConsole(
      c.env,
      dbFor(c),
      getConsoleAuth(c.env),
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );

    applySetCookies(c, result.setCookies);
    return c.json(result.response);
  })
  /** GET /auth/console/session — validates active console session. */
  .get("/session", async (c) => {
    const result = await readConsoleSession(
      dbFor(c),
      getConsoleAuth(c.env),
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );

    if (!result) {
      throw new AppError("UNAUTHORIZED", "Inicia sesión para continuar.");
    }

    applySetCookies(c, result.setCookies);
    return c.json(result.response);
  })
  /** POST /auth/console/logout. */
  .post("/logout", async (c) => {
    const setCookies = await logoutConsole(
      getConsoleAuth(c.env),
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );
    applySetCookies(c, setCookies);
    return c.body(null, 204);
  })
  /** POST /auth/console/2fa/enable — starts optional 2FA setup from settings. */
  .post("/2fa/enable", requireAdminSession, async (c) => {
    const input = await parseJsonBody(c, twoFactorEnableSchema);
    const admin = requireAdminActor(c);
    const result = await enableConsoleTwoFactor(
      c.env,
      dbFor(c),
      getConsoleAuth(c.env),
      admin,
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );

    return c.json(result);
  })
  /** POST /auth/console/2fa/confirm — confirms first TOTP code and activates 2FA. */
  .post("/2fa/confirm", requireAdminSession, async (c) => {
    const input = await parseJsonBody(c, twoFactorConfirmSchema);
    const admin = requireAdminActor(c);
    const setCookies = await confirmConsoleTwoFactor(
      c.env,
      dbFor(c),
      getConsoleAuth(c.env),
      admin,
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );

    applySetCookies(c, setCookies);
    return c.body(null, 204);
  })
  /** POST /auth/console/2fa/disable — disables optional 2FA with password check. */
  .post("/2fa/disable", requireAdminSession, async (c) => {
    const input = await parseJsonBody(c, twoFactorDisableSchema);
    const admin = requireAdminActor(c);
    const setCookies = await disableConsoleTwoFactor(
      c.env,
      dbFor(c),
      getConsoleAuth(c.env),
      admin,
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );

    applySetCookies(c, setCookies);
    return c.body(null, 204);
  })
  /** POST /auth/console/2fa/verify — login 2FA verification (TOTP or backup code). */
  .post("/2fa/verify", async (c) => {
    const input = await parseJsonBody(c, twoFactorVerifySchema);
    const setCookies = await verifyConsoleTwoFactor(
      c.env,
      dbFor(c),
      getConsoleAuth(c.env),
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );

    applySetCookies(c, setCookies);
    return c.body(null, 204);
  })
  /** POST /auth/console/password/forgot — always returns 202. */
  .post("/password/forgot", async (c) => {
    const input = await parseJsonBody(c, forgotPasswordSchema);
    await requestConsolePasswordReset(
      c.env,
      dbFor(c),
      getConsoleAuth(c.env),
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );
    return c.json({ ok: true }, 202);
  })
  /** POST /auth/console/password/reset — revokes sessions without skipping 2FA. */
  .post("/password/reset", async (c) => {
    const input = await parseJsonBody(c, resetPasswordSchema);
    await resetConsolePassword(
      c.env,
      dbFor(c),
      getConsoleAuth(c.env),
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );
    return c.body(null, 204);
  });
