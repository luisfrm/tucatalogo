/**
 * Rutas del reino **tienda** (PLAN §8.2): `/auth/store/*`.
 *
 * Cada route valida Zod, aplica rate limits y delega en el service. El API
 * nunca confía en `store_id`: la tienda sale de la cabecera interna
 * `x-store-slug` (o `?siteId` en dev) y de la sesión.
 *
 * Se encadena la definición para que `AppType` exponga el contrato a Hono RPC
 * (el comportamiento es idéntico al de las llamadas sueltas).
 */
import { Hono } from "hono";
import { z } from "zod";

import {
  forgotPasswordSchema,
  invitationTokenSchema,
  memberInviteAcceptResponseSchema,
  memberInviteAcceptSchema,
  memberInvitePreviewSchema,
  resetPasswordSchema,
  signupOtpSchema,
  signupSchema,
  slugCheckInputSchema,
  storeLoginSchema,
  storeSessionResponseSchema,
} from "@tucatalogo/types";

import { getStoreAuth, getStoreLogoutAuth } from "../auth";
import { applySetCookies } from "../auth/shared";
import { AppError } from "../errors";
import { getClientIp } from "../libs/ip";
import { parseJsonBody, parseQuery } from "../libs/validate";
import { dbFor } from "../middleware/session";
import {
  loginStore,
  logoutStore,
  readStoreSession,
  requestStorePasswordReset,
  resetStorePassword,
  resolveStore,
  resolveStoreSlug,
} from "../services/auth-store";
import { acceptStoreInvitation, previewStoreInvitation } from "../services/members";
import {
  checkSlugAvailability,
  completeSignup,
  requestSignupOtp,
} from "../services/signup";
import type { AppEnv } from "../types";

export const storeAuthRoutes = new Hono<AppEnv>()
  /** GET /auth/store/slug-check?slug= — formato, reservados, ocupado, cuarentena. */
  .get("/slug-check", async (c) => {
    const { slug } = parseQuery(c, slugCheckInputSchema);
    const availability = await checkSlugAvailability(c.env, dbFor(c), slug);
    return c.json(availability);
  })
  /** POST /auth/store/signup/otp — Turnstile + rate limits + envío del código. */
  .post("/signup/otp", async (c) => {
    const input = await parseJsonBody(c, signupOtpSchema);
    const result = await requestSignupOtp(
      c.env,
      dbFor(c),
      input,
      getClientIp(c.req.raw.headers),
    );
    return c.json(result, 202);
  })
  /** POST /auth/store/signup — payload completo + código; crea tienda y dueño. */
  .post("/signup", async (c) => {
    const input = await parseJsonBody(c, signupSchema);
    const result = await completeSignup(
      c.env,
      dbFor(c),
      input,
      getClientIp(c.req.raw.headers),
      new Date(),
      c.get("requestId"),
    );
    return c.json(result, 201);
  })
  /** POST /auth/store/login — credenciales + propiedad de la tienda del host. */
  .post("/login", async (c) => {
    const input = await parseJsonBody(c, storeLoginSchema);
    const db = dbFor(c);
    // B1: la tienda sale solo de `x-store-slug`; `?siteId` ya no resuelve nada.
    const { store } = await resolveStore(db, c.req.raw.headers);

    const result = await loginStore(
      c.env,
      db,
      getStoreAuth(c.env, store),
      input,
      store,
      c.req.raw,
      getClientIp(c.req.raw.headers),
      c.get("requestId"),
    );

    applySetCookies(c, result.setCookies);
    return c.json(storeSessionResponseSchema.parse(result.session));
  })
  /** GET /auth/store/session — sesión + tienda para el loader del panel. */
  .get("/session", async (c) => {
    const db = dbFor(c);
    const { store } = await resolveStore(db, c.req.raw.headers);

    const result = await readStoreSession(
      db,
      getStoreAuth(c.env, store),
      store,
      c.req.raw,
      getClientIp(c.req.raw.headers),
      c.get("requestId"),
    );

    if (!result) {
      throw new AppError("UNAUTHORIZED", "Inicia sesión para continuar.");
    }

    applySetCookies(c, result.setCookies);
    return c.json(storeSessionResponseSchema.parse(result.session));
  })
  /** POST /auth/store/logout — invalida la fila de sesión y borra la cookie. */
  .post("/logout", async (c) => {
    const setCookies = await logoutStore(
      getStoreLogoutAuth(c.env),
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );
    applySetCookies(c, setCookies);
    return c.body(null, 204);
  })
  /** POST /auth/store/password/forgot — misma respuesta exista o no el email en esa tienda. */
  .post("/password/forgot", async (c) => {
    const input = await parseJsonBody(c, forgotPasswordSchema);
    const db = dbFor(c);
    const { store } = await resolveStore(db, c.req.raw.headers);
    await requestStorePasswordReset(
      c.env,
      db,
      getStoreAuth(c.env, store),
      store,
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
      c.get("requestId"),
    );
    return c.json({ ok: true }, 202);
  })
  /** POST /auth/store/password/reset — enlace de un solo uso (30 min), acotado a la tienda. */
  .post("/password/reset", async (c) => {
    const input = await parseJsonBody(c, resetPasswordSchema);
    const db = dbFor(c);
    const { store } = await resolveStore(db, c.req.raw.headers);
    await resetStorePassword(
      c.env,
      db,
      getStoreAuth(c.env, store),
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );
    return c.body(null, 204);
  })
  /** GET /auth/store/invitations/preview?token= — public invitation details before acceptance. */
  .get("/invitations/preview", async (c) => {
    const { token } = parseQuery(c, z.object({ token: invitationTokenSchema }));
    const db = dbFor(c);
    const expectedStoreId = resolveStoreSlug(c.req.raw.headers)
      ? (await resolveStore(db, c.req.raw.headers)).store.id
      : undefined;
    const preview = await previewStoreInvitation(
      c.env,
      db,
      token,
      expectedStoreId,
      c.get("requestId"),
    );
    return c.json(memberInvitePreviewSchema.parse(preview));
  })
  /** POST /auth/store/invitations/accept — public single-use acceptance without creating a session. */
  .post("/invitations/accept", async (c) => {
    const input = await parseJsonBody(c, memberInviteAcceptSchema);
    const db = dbFor(c);
    const expectedStoreId = resolveStoreSlug(c.req.raw.headers)
      ? (await resolveStore(db, c.req.raw.headers)).store.id
      : undefined;
    const result = await acceptStoreInvitation(
      c.env,
      db,
      input,
      expectedStoreId,
      c.get("requestId"),
    );
    return c.json(memberInviteAcceptResponseSchema.parse(result), 201);
  });
