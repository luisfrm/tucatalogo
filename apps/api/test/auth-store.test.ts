import { testEnv } from "./env";
import { describe, expect, it, vi } from "vitest";

import { app } from "../src/app";
import { emailOutbox, findLastEmailTo } from "../src/libs/email";
import {
  cookiePair,
  extractOtp,
  extractResetToken,
  getJson,
  hasCookie,
  nextTestIp,
  postJson,
  setCookies,
  uniqueEmail,
  uniqueSlug,
  type ApiErrorBody,
} from "./helpers";

const PASSWORD = "Contraseña123";

interface SignupOptions {
  themeId?: string;
  currency?: string;
  email?: string;
  slug?: string;
}

async function requestOtp(email: string, slug: string, ip = nextTestIp()) {
  return postJson(
    "/auth/store/signup/otp",
    { email, slug, turnstileToken: "test-token" },
    { "x-client-ip": ip },
  );
}

/** Registro completo contra el API. Devuelve todo lo útil para asserts. */
async function signup(options: SignupOptions = {}) {
  const email = options.email ?? uniqueEmail();
  const slug = options.slug ?? uniqueSlug();

  const otpResponse = await requestOtp(email, slug);
  expect(otpResponse.status).toBe(202);

  const message = findLastEmailTo(email);
  expect(message).toBeTruthy();
  const code = extractOtp(message!.text);

  const response = await postJson("/auth/store/signup", {
    name: "Dueña Ejemplo",
    email,
    password: PASSWORD,
    storeName: "Tienda Ejemplo",
    slug,
    currency: options.currency ?? "USD",
    themeId: options.themeId ?? "rose",
    code,
  });

  return { email, slug, code, response };
}

async function login(email: string, password: string, slug: string, ip = nextTestIp()) {
  return postJson(
    "/auth/store/login",
    { email, password },
    { "x-store-slug": slug, "x-client-ip": ip },
  );
}

describe("GET /auth/store/slug-check", () => {
  it("informa formato, reservados y disponibilidad", async () => {
    const available = await getJson("/auth/store/slug-check?slug=Mi-Tienda");
    expect(available.status).toBe(200);
    const body = (await available.json()) as {
      slug: string;
      available: boolean;
      reason: string | null;
      links: { storefront: string } | null;
    };
    expect(body).toMatchObject({ slug: "mi-tienda", available: true, reason: null });
    expect(body.links?.storefront).toBe("http://mi-tienda.localhost:5173");

    const reserved = await getJson("/auth/store/slug-check?slug=www");
    expect(await reserved.json()).toMatchObject({ available: false, reason: "reserved" });

    const badFormat = await getJson("/auth/store/slug-check?slug=-mal-");
    expect(await badFormat.json()).toMatchObject({ available: false, reason: "format" });

    const empty = await getJson("/auth/store/slug-check?slug=");
    expect(empty.status).toBe(400);
  });

  it("detecta slug ocupado y cuarentena vigente", async () => {
    const { slug } = await signup();
    const taken = await getJson(`/auth/store/slug-check?slug=${slug}`);
    expect(await taken.json()).toMatchObject({ available: false, reason: "taken" });

    const quarantined = uniqueSlug("cuarentena");
    await testEnv.DB.prepare(
      "INSERT INTO slug_reservation (id, slug, store_id, reason, reserved_until, created_at) VALUES (?, ?, NULL, 'deleted', ?, ?)",
    )
      .bind(
        crypto.randomUUID(),
        quarantined,
        Date.now() + 86_400_000,
        Date.now(),
      )
      .run();

    const check = await getJson(`/auth/store/slug-check?slug=${quarantined}`);
    expect(await check.json()).toMatchObject({ available: false, reason: "quarantined" });
  });
});

describe("POST /auth/store/signup", () => {
  it("crea usuario y tienda activa de forma atómica tras el OTP", async () => {
    const { email, slug, response } = await signup();

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      user: { id: string; email: string };
      store: { id: string; slug: string; status: string };
      links: { storefront: string; panel: string };
    };
    expect(body.user.email).toBe(email);
    expect(body.store).toMatchObject({ slug, status: "active" });
    expect(body.links.panel).toBe(`http://${slug}.localhost:5173/panel-admin`);
    expect(JSON.stringify(body)).not.toContain(PASSWORD);

    const ownerMember = await testEnv.DB.prepare(
      "SELECT store_id, user_id, role FROM store_members WHERE store_id = ? AND user_id = ?",
    )
      .bind(body.store.id, body.user.id)
      .first<{ store_id: string; user_id: string; role: string }>();
    expect(ownerMember).toEqual({
      store_id: body.store.id,
      user_id: body.user.id,
      role: "owner",
    });

    const store = await testEnv.DB.prepare(
      "SELECT owner_id, status, plan, theme_id, primary_color, color_mode_default, currency, name FROM store WHERE slug = ?",
    )
      .bind(slug)
      .first<{
        owner_id: string;
        status: string;
        plan: string;
        theme_id: string;
        primary_color: string;
        color_mode_default: string;
        currency: string;
        name: string;
      }>();

    expect(store).toMatchObject({
      owner_id: body.user.id,
      status: "active",
      plan: "free",
      theme_id: "rose",
      // El service escribe internamente el primario por defecto del tema (issue #9).
      primary_color: "#321F1A",
      color_mode_default: "light",
      currency: "USD",
      name: "Tienda Ejemplo",
    });

    const account = await testEnv.DB.prepare(
      "SELECT provider_id, password FROM store_accounts WHERE user_id = ?",
    )
      .bind(body.user.id)
      .first<{ provider_id: string; password: string }>();
    expect(account?.provider_id).toBe("credential");
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toContain(PASSWORD);

    const verified = await testEnv.DB.prepare(
      "SELECT email_verified FROM store_users WHERE id = ?",
    )
      .bind(body.user.id)
      .first<{ email_verified: number }>();
    expect(verified?.email_verified).toBe(1);

    const intent = await testEnv.DB.prepare(
      "SELECT consumed_at FROM signup_intent WHERE email = ?",
    )
      .bind(email)
      .first<{ consumed_at: number | null }>();
    expect(intent?.consumed_at).toBeTruthy();
  });

  it("rechaza primaryColor en el registro y escribe internamente el color del tema", async () => {
    const email = uniqueEmail();
    const slug = uniqueSlug();
    expect((await requestOtp(email, slug)).status).toBe(202);
    const code = extractOtp(findLastEmailTo(email)!.text);

    const rejected = await postJson(
      "/auth/store/signup",
      {
        name: "Dueña Ejemplo",
        email,
        password: PASSWORD,
        storeName: "Tienda Ejemplo",
        slug,
        currency: "USD",
        themeId: "rose",
        primaryColor: "#112233",
        code,
      },
      { "x-client-ip": nextTestIp() },
    );
    expect(rejected.status).toBe(400);
    expect((await rejected.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });

    const created = await postJson(
      "/auth/store/signup",
      {
        name: "Dueña Ejemplo",
        email,
        password: PASSWORD,
        storeName: "Tienda Ejemplo",
        slug,
        currency: "USD",
        themeId: "rose",
        code,
      },
      { "x-client-ip": nextTestIp() },
    );
    expect(created.status).toBe(201);
    const row = await testEnv.DB.prepare(
      "SELECT primary_color FROM store WHERE slug = ?",
    )
      .bind(slug)
      .first<{ primary_color: string }>();
    const { getTheme } = await import("@tucatalogo/themes");
    expect(row?.primary_color).toBe(getTheme("rose").defaultPrimaryColor);
  });

  it("rechaza un OTP expirado", async () => {
    const email = uniqueEmail();
    const slug = uniqueSlug();
    await requestOtp(email, slug);
    const code = extractOtp(findLastEmailTo(email)!.text);

    await testEnv.DB.prepare("UPDATE signup_intent SET expires_at = ? WHERE email = ?")
      .bind(Date.now() - 1000, email)
      .run();

    const response = await postJson("/auth/store/signup", {
      name: "Dueña",
      email,
      password: PASSWORD,
      storeName: "Tienda",
      slug,
      currency: "USD",
      themeId: "rose",
      code,
    });

    expect(response.status).toBe(400);
    expect((await response.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "OTP_EXPIRED" },
    });
  });

  it("rechaza un código incorrecto y cuenta el intento", async () => {
    const email = uniqueEmail();
    const slug = uniqueSlug();
    await requestOtp(email, slug);
    const code = extractOtp(findLastEmailTo(email)!.text);
    const wrong = code === "000000" ? "111111" : "000000";

    const response = await postJson("/auth/store/signup", {
      name: "Dueña",
      email,
      password: PASSWORD,
      storeName: "Tienda",
      slug,
      currency: "USD",
      themeId: "rose",
      code: wrong,
    });

    expect(response.status).toBe(400);
    expect((await response.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "OTP_INVALID" },
    });

    const intent = await testEnv.DB.prepare(
      "SELECT attempts FROM signup_intent WHERE email = ?",
    )
      .bind(email)
      .first<{ attempts: number }>();
    expect(intent?.attempts).toBe(1);
  });

  it("invalida el intent a los 5 intentos fallidos", async () => {
    const email = uniqueEmail();
    const slug = uniqueSlug();
    await requestOtp(email, slug);
    const code = extractOtp(findLastEmailTo(email)!.text);
    const wrong = code === "000000" ? "111111" : "000000";

    const payload = {
      name: "Dueña",
      email,
      password: PASSWORD,
      storeName: "Tienda",
      slug,
      currency: "USD",
      themeId: "rose",
    };

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await postJson("/auth/store/signup", { ...payload, code: wrong });
      expect(response.status).toBe(400);
      expect((await response.json()) as ApiErrorBody).toMatchObject({
        error: { reason: "OTP_INVALID" },
      });
    }

    const fifth = await postJson("/auth/store/signup", { ...payload, code: wrong });
    expect(fifth.status).toBe(400);
    expect((await fifth.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "OTP_ATTEMPTS_EXHAUSTED" },
    });

    // Incluso con el código correcto el intent ya no sirve.
    const afterExhaustion = await postJson("/auth/store/signup", { ...payload, code });
    expect(afterExhaustion.status).toBe(400);
    expect((await afterExhaustion.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "OTP_INVALID" },
    });

    const stores = await testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store WHERE slug = ?")
      .bind(slug)
      .first<{ total: number }>();
    expect(stores?.total).toBe(0);
  });

  it("bloquea el reenvío antes de 60 s y aplica el tope por email", async () => {
    const email = uniqueEmail();
    const slug = uniqueSlug();

    expect((await requestOtp(email, slug)).status).toBe(202);

    const cooldown = await requestOtp(email, slug);
    expect(cooldown.status).toBe(429);
    expect(cooldown.headers.get("retry-after")).toBeTruthy();
    expect((await cooldown.json()) as ApiErrorBody).toMatchObject({
      error: { code: "RATE_LIMITED", reason: "OTP_COOLDOWN" },
    });

    // Simula que pasaron los 60 s del reenvío: el tope es 3 envíos por hora.
    await testEnv.DB.prepare("UPDATE signup_intent SET last_sent_at = ? WHERE email = ?")
      .bind(Date.now() - 120_000, email)
      .run();
    expect((await requestOtp(email, slug)).status).toBe(202);

    await testEnv.DB.prepare("UPDATE signup_intent SET last_sent_at = ? WHERE email = ?")
      .bind(Date.now() - 120_000, email)
      .run();
    const limited = await requestOtp(email, slug);
    expect(limited.status).toBe(429);
    expect((await limited.json()) as ApiErrorBody).toMatchObject({
      error: { code: "RATE_LIMITED" },
    });
  });

  it("limita el registro completo a 5 por hora e IP", async () => {
    const ip = "203.0.113.99";
    for (let i = 0; i < 5; i += 1) {
      const response = await postJson(
        "/auth/store/signup",
        {
          name: "Dueña",
          email: uniqueEmail(),
          password: PASSWORD,
          storeName: "Tienda",
          slug: uniqueSlug(),
          currency: "USD",
          themeId: "rose",
          code: "123456",
        },
        { "x-client-ip": ip },
      );
      // Sin intent previo: 400, pero el contador por IP avanza.
      expect(response.status).toBe(400);
    }

    const blocked = await postJson(
      "/auth/store/signup",
      {
        name: "Dueña",
        email: uniqueEmail(),
        password: PASSWORD,
        storeName: "Tienda",
        slug: uniqueSlug(),
        currency: "USD",
        themeId: "rose",
        code: "123456",
      },
      { "x-client-ip": ip },
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("permite email creado en otra tienda durante la ventana OTP y rechaza slug ocupado o en cuarentena", async () => {
    const first = await signup();
    expect(first.response.status).toBe(201);

    // Real race: the intent starts with a free email and, before the final POST,
    // another store registers the same email. Signup must succeed with a new
    // store_users row scoped to the new store.
    const email = uniqueEmail("carrera");
    const slug = uniqueSlug("carrera");
    expect((await requestOtp(email, slug)).status).toBe(202);
    const code = extractOtp(findLastEmailTo(email)!.text);

    const otherStoreId = crypto.randomUUID();
    const otherUserId = crypto.randomUUID();
    await testEnv.DB.prepare(
      "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Otro', ?, ?)",
    )
      .bind(otherUserId, otherStoreId, email, Date.now(), Date.now())
      .run();

    const sameEmailAllowed = await postJson(
      "/auth/store/signup",
      {
        name: "Dueña",
        email,
        password: PASSWORD,
        storeName: "Tienda",
        slug,
        currency: "USD",
        themeId: "rose",
        code,
      },
      { "x-client-ip": nextTestIp() },
    );
    expect(sameEmailAllowed.status).toBe(201);
    const createdBody = (await sameEmailAllowed.json()) as {
      user: { id: string; email: string };
      store: { id: string; slug: string };
    };
    expect(createdBody.user.id).not.toBe(otherUserId);
    const newUserRow = await testEnv.DB.prepare(
      "SELECT store_id, email FROM store_users WHERE id = ?",
    )
      .bind(createdBody.user.id)
      .first<{ store_id: string; email: string }>();
    expect(newUserRow).toEqual({ store_id: createdBody.store.id, email });

    // Slug race: another owner took the slug before the final POST.
    const email2 = uniqueEmail("carrera2");
    const slug2 = uniqueSlug("carrera2");
    expect((await requestOtp(email2, slug2)).status).toBe(202);
    const code2 = extractOtp(findLastEmailTo(email2)!.text);

    const ownerId = crypto.randomUUID();
    const storeId = crypto.randomUUID();
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Otro', ?, ?)",
      ).bind(ownerId, storeId, uniqueEmail("otro"), now, now),
      testEnv.DB.prepare(
        "INSERT INTO store (id, owner_id, slug, name, status, theme_id, primary_color, color_mode_default, currency, plan, created_at, updated_at) VALUES (?, ?, ?, 'Otra', 'active', 'rose', '#C09299', 'light', 'USD', 'free', ?, ?)",
      ).bind(storeId, ownerId, slug2, now, now),
    ]);

    const duplicatedSlug = await postJson(
      "/auth/store/signup",
      {
        name: "Dueña",
        email: email2,
        password: PASSWORD,
        storeName: "Tienda",
        slug: slug2,
        currency: "USD",
        themeId: "rose",
        code: code2,
      },
      { "x-client-ip": nextTestIp() },
    );
    expect(duplicatedSlug.status).toBe(409);
    expect((await duplicatedSlug.json()) as ApiErrorBody).toMatchObject({
      error: { code: "CONFLICT", reason: "SLUG_TAKEN" },
    });

    // Quarantined slug: rejected both at OTP request and final signup revalidation.
    const quarantinedSlug = uniqueSlug("cuarentena-signup");
    await testEnv.DB.prepare(
      "INSERT INTO slug_reservation (id, slug, store_id, reason, reserved_until, created_at) VALUES (?, ?, NULL, 'deleted', ?, ?)",
    )
      .bind(crypto.randomUUID(), quarantinedSlug, now + 86_400_000, now)
      .run();

    const otpQuarantined = await requestOtp(email2, quarantinedSlug);
    expect(otpQuarantined.status).toBe(409);
    expect((await otpQuarantined.json()) as ApiErrorBody).toMatchObject({
      error: { code: "CONFLICT", reason: "SLUG_QUARANTINED" },
    });

    const email3 = uniqueEmail("carrera3");
    const slug3 = uniqueSlug("carrera3");
    expect((await requestOtp(email3, slug3)).status).toBe(202);
    const code3 = extractOtp(findLastEmailTo(email3)!.text);
    await testEnv.DB.prepare(
      "INSERT INTO slug_reservation (id, slug, store_id, reason, reserved_until, created_at) VALUES (?, ?, NULL, 'deleted', ?, ?)",
    )
      .bind(crypto.randomUUID(), slug3, now + 86_400_000, now)
      .run();

    const signupQuarantined = await postJson(
      "/auth/store/signup",
      {
        name: "Dueña",
        email: email3,
        password: PASSWORD,
        storeName: "Tienda",
        slug: slug3,
        currency: "USD",
        themeId: "rose",
        code: code3,
      },
      { "x-client-ip": nextTestIp() },
    );
    expect(signupQuarantined.status).toBe(409);
    expect((await signupQuarantined.json()) as ApiErrorBody).toMatchObject({
      error: { code: "CONFLICT", reason: "SLUG_QUARANTINED" },
    });
  });

  it("rechaza slugs reservados y temas desconocidos", async () => {
    const reserved = await postJson("/auth/store/signup/otp", {
      email: uniqueEmail(),
      slug: "api",
      turnstileToken: "test-token",
    });
    expect(reserved.status).toBe(400);
    expect((await reserved.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "SLUG_RESERVED" },
    });

    const email = uniqueEmail();
    const slug = uniqueSlug();
    await requestOtp(email, slug);
    const code = extractOtp(findLastEmailTo(email)!.text);
    const badTheme = await postJson("/auth/store/signup", {
      name: "Dueña",
      email,
      password: PASSWORD,
      storeName: "Tienda",
      slug,
      currency: "USD",
      themeId: "no-existe",
      code,
    });
    expect(badTheme.status).toBe(400);
    expect((await badTheme.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "THEME_UNAVAILABLE" },
    });
  });

  it("exige Turnstile aunque el resto sea válido", async () => {
    const response = await postJson("/auth/store/signup/otp", {
      email: uniqueEmail(),
      slug: uniqueSlug(),
      turnstileToken: "",
    });
    expect(response.status).toBe(400);
  });

  it("permite registrar una segunda tienda con el mismo correo como cuenta independiente (E05 #130)", async () => {
    const sharedEmail = uniqueEmail("multi-store-signup");
    const passA = "PassTiendaA123!";
    const passB = "PassTiendaB456!";
    const slugA = uniqueSlug("tienda-a");
    const slugB = uniqueSlug("tienda-b");

    // Store A signup and login.
    expect((await requestOtp(sharedEmail, slugA)).status).toBe(202);
    const codeA = extractOtp(findLastEmailTo(sharedEmail)!.text);
    const signupA = await postJson(
      "/auth/store/signup",
      {
        name: "Ana Tienda A",
        email: sharedEmail,
        password: passA,
        storeName: "Tienda A",
        slug: slugA,
        currency: "USD",
        themeId: "rose",
        code: codeA,
      },
      { "x-client-ip": nextTestIp() },
    );
    expect(signupA.status).toBe(201);
    const bodyA = (await signupA.json()) as {
      user: { id: string; email: string };
      store: { id: string; slug: string };
    };
    const loginA = await login(sharedEmail, passA, slugA);
    expect(loginA.status).toBe(200);
    const cookieA = cookiePair(loginA, "store.session_token");

    // Requesting OTP for Store B with the same email sends a fresh OTP email.
    const outboxBeforeB = emailOutbox.length;
    const otpB = await requestOtp(sharedEmail, slugB);
    expect(otpB.status).toBe(202);
    expect(emailOutbox.length).toBe(outboxBeforeB + 1);
    const codeB = extractOtp(findLastEmailTo(sharedEmail)!.text);

    // Same email with a taken slug still fails with SLUG_TAKEN (3rd OTP request in window).
    const takenSlugOtp = await requestOtp(sharedEmail, slugA);
    expect(takenSlugOtp.status).toBe(409);
    expect((await takenSlugOtp.json()) as ApiErrorBody).toMatchObject({
      error: { code: "CONFLICT", reason: "SLUG_TAKEN" },
    });

    // Completing signup for Store B creates an independent store_users row and owner membership.
    const signupB = await postJson(
      "/auth/store/signup",
      {
        name: "Ana Tienda B",
        email: sharedEmail,
        password: passB,
        storeName: "Tienda B",
        slug: slugB,
        currency: "EUR",
        themeId: "rose",
        code: codeB,
      },
      { "x-client-ip": nextTestIp() },
    );
    expect(signupB.status).toBe(201);
    const bodyB = (await signupB.json()) as {
      user: { id: string; email: string };
      store: { id: string; slug: string };
    };
    expect(bodyB.user.id).not.toBe(bodyA.user.id);
    expect(bodyB.store.id).not.toBe(bodyA.store.id);

    const userRowB = await testEnv.DB.prepare(
      "SELECT store_id, email FROM store_users WHERE id = ?",
    )
      .bind(bodyB.user.id)
      .first<{ store_id: string; email: string }>();
    expect(userRowB).toEqual({ store_id: bodyB.store.id, email: sharedEmail });

    const ownerMemberB = await testEnv.DB.prepare(
      "SELECT store_id, user_id, role FROM store_members WHERE store_id = ? AND user_id = ?",
    )
      .bind(bodyB.store.id, bodyB.user.id)
      .first<{ store_id: string; user_id: string; role: string }>();
    expect(ownerMemberB).toEqual({
      store_id: bodyB.store.id,
      user_id: bodyB.user.id,
      role: "owner",
    });

    // Independent login and cross-store rejection.
    const loginAAgain = await login(sharedEmail, passA, slugA);
    expect(loginAAgain.status).toBe(200);
    expect(((await loginAAgain.json()) as { user: { id: string }; store: { id: string } })).toMatchObject({
      user: { id: bodyA.user.id },
      store: { id: bodyA.store.id },
    });

    const loginB = await login(sharedEmail, passB, slugB);
    expect(loginB.status).toBe(200);
    expect(((await loginB.json()) as { user: { id: string }; store: { id: string } })).toMatchObject({
      user: { id: bodyB.user.id },
      store: { id: bodyB.store.id },
    });
    const cookieB = cookiePair(loginB, "store.session_token");

    const passBOnA = await login(sharedEmail, passB, slugA);
    expect(passBOnA.status).toBe(401);
    expect(hasCookie(passBOnA, "store.session_token")).toBe(false);
    expect((await passBOnA.json()) as ApiErrorBody).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
    });

    const passAOnB = await login(sharedEmail, passA, slugB);
    expect(passAOnB.status).toBe(401);
    expect(hasCookie(passAOnB, "store.session_token")).toBe(false);
    expect((await passAOnB.json()) as ApiErrorBody).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
    });

    const cookieBOnASession = await getJson("/auth/store/session", {
      cookie: cookieB,
      "x-store-slug": slugA,
    });
    expect(cookieBOnASession.status).toBe(403);
    expect(setCookies(cookieBOnASession)).toHaveLength(0);
    expect((await cookieBOnASession.json()) as ApiErrorBody).toMatchObject({
      error: { code: "FORBIDDEN", reason: "STORE_MISMATCH" },
    });

    const cookieBOnAPanel = await getJson("/panel/store", {
      cookie: cookieB,
      "x-store-slug": slugA,
    });
    expect(cookieBOnAPanel.status).toBe(403);
    expect(setCookies(cookieBOnAPanel)).toHaveLength(0);
    expect((await cookieBOnAPanel.json()) as ApiErrorBody).toMatchObject({
      error: { code: "FORBIDDEN", reason: "STORE_MISMATCH" },
    });

    const cookieAOnBSession = await getJson("/auth/store/session", {
      cookie: cookieA,
      "x-store-slug": slugB,
    });
    expect(cookieAOnBSession.status).toBe(403);
    expect((await cookieAOnBSession.json()) as ApiErrorBody).toMatchObject({
      error: { code: "FORBIDDEN", reason: "STORE_MISMATCH" },
    });

    // Deleting Store B leaves Store A's account, password, and session intact.
    const deleteB = await (await import("./helpers")).api("/panel/store", {
      method: "DELETE",
      headers: {
        "content-type": "application/json",
        cookie: cookieB,
        "x-store-slug": slugB,
        "x-client-ip": nextTestIp(),
      },
      body: JSON.stringify({ password: passB, confirmSlug: slugB }),
    });
    expect(deleteB.status).toBe(204);

    expect(
      (await getJson("/auth/store/session", { cookie: cookieA, "x-store-slug": slugA })).status,
    ).toBe(200);
    expect((await login(sharedEmail, passA, slugA)).status).toBe(200);
  });

  it("consumes the OTP atomically on concurrent double signup with two free slugs", async () => {
    const email = uniqueEmail("concurrent-otp");
    const slugA = uniqueSlug("otp-race-a");
    const slugB = uniqueSlug("otp-race-b");

    expect((await requestOtp(email, slugA)).status).toBe(202);
    const code = extractOtp(findLastEmailTo(email)!.text);

    // Hold both requests at a 2-party barrier right before D1 batch() so both
    // reliably pass findActiveSignupIntent() before either consumes the OTP.
    const originalDb = testEnv.DB;
    let batchArrived = 0;
    let releaseBarrier!: () => void;
    const barrierReady = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    const barrierDb = {
      prepare: (query: string) => originalDb.prepare(query),
      exec: (query: string) => originalDb.exec(query),
      dump: () => originalDb.dump(),
      withSession: (constraint?: string) => originalDb.withSession(constraint),
      batch: async <T = unknown>(statements: D1PreparedStatement[]) => {
        batchArrived += 1;
        if (batchArrived === 2) {
          releaseBarrier();
        } else {
          await Promise.race([
            barrierReady,
            new Promise<void>((_, reject) =>
              setTimeout(
                () => reject(new Error("Barrier timeout: expected 2 concurrent batch calls")),
                5000,
              ),
            ),
          ]);
        }
        return originalDb.batch<T>(statements);
      },
    } as unknown as D1Database;
    const barrierEnv = { ...testEnv, DB: barrierDb };

    const makeSignupRequest = (name: string, storeName: string, slug: string) =>
      new Request("http://api.internal/auth/store/signup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-client-ip": nextTestIp(),
        },
        body: JSON.stringify({
          name,
          email,
          password: PASSWORD,
          storeName,
          slug,
          currency: "USD",
          themeId: "rose",
          code,
        }),
      });

    const [resA, resB] = await Promise.all([
      app.fetch(makeSignupRequest("Race Owner A", "Race Store A", slugA), barrierEnv),
      app.fetch(makeSignupRequest("Race Owner B", "Race Store B", slugB), barrierEnv),
    ]);
    expect(batchArrived).toBe(2);

    const sorted = [resA, resB].sort((left, right) => left.status - right.status);
    expect(sorted[0]!.status).toBe(201);
    const created = (await sorted[0]!.json()) as {
      user: { id: string };
      store: { id: string; slug: string };
    };
    expect([slugA, slugB]).toContain(created.store.slug);

    expect(sorted[1]!.status).toBe(400);
    expect((await sorted[1]!.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "OTP_INVALID" },
    });

    const storeCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store WHERE slug IN (?, ?)",
    )
      .bind(slugA, slugB)
      .first<{ total: number }>();
    expect(storeCount?.total).toBe(1);

    const userCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_users WHERE email = ?",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(userCount?.total).toBe(1);

    const accountCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_accounts WHERE user_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(accountCount?.total).toBe(1);

    const memberCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_members WHERE user_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(memberCount?.total).toBe(1);

    const intent = await testEnv.DB.prepare(
      "SELECT consumed_at FROM signup_intent WHERE email = ?",
    )
      .bind(email)
      .first<{ consumed_at: number | null }>();
    expect(intent?.consumed_at).toBeGreaterThan(0);
  });

  it("rejects sequential replay of an already consumed OTP with 400 OTP_INVALID", async () => {
    const first = await signup();
    expect(first.response.status).toBe(201);

    const replaySlug = uniqueSlug("replay");
    const replay = await postJson(
      "/auth/store/signup",
      {
        name: "Replay Owner",
        email: first.email,
        password: PASSWORD,
        storeName: "Replay Store",
        slug: replaySlug,
        currency: "USD",
        themeId: "rose",
        code: first.code,
      },
      { "x-client-ip": nextTestIp() },
    );

    expect(replay.status).toBe(400);
    expect((await replay.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "OTP_INVALID" },
    });

    const userCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_users WHERE email = ?",
    )
      .bind(first.email)
      .first<{ total: number }>();
    expect(userCount?.total).toBe(1);

    const storeCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store WHERE owner_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(first.email)
      .first<{ total: number }>();
    expect(storeCount?.total).toBe(1);

    const accountCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_accounts WHERE user_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(first.email)
      .first<{ total: number }>();
    expect(accountCount?.total).toBe(1);

    const memberCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_members WHERE user_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(first.email)
      .first<{ total: number }>();
    expect(memberCount?.total).toBe(1);

    const replayStoreCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store WHERE slug = ?",
    )
      .bind(replaySlug)
      .first<{ total: number }>();
    expect(replayStoreCount?.total).toBe(0);
  });

  it("aborts createStoreWithOwner batch without inserting rows when intent is already consumed", async () => {
    const email = uniqueEmail("atomic-direct");
    const slug1 = uniqueSlug("atomic-1");
    const slug2 = uniqueSlug("atomic-2");

    expect((await requestOtp(email, slug1)).status).toBe(202);
    const intentRow = await testEnv.DB.prepare(
      "SELECT id FROM signup_intent WHERE email = ?",
    )
      .bind(email)
      .first<{ id: string }>();
    expect(intentRow?.id).toBeTruthy();

    const consumedAtMs = Date.now();
    await testEnv.DB.prepare("UPDATE signup_intent SET consumed_at = ? WHERE id = ?")
      .bind(consumedAtMs, intentRow!.id)
      .run();

    const { createDb } = await import("@tucatalogo/db");
    const { createStoreWithOwner } = await import("../src/repositories/auth-store");

    const userId = crypto.randomUUID();
    const storeId = crypto.randomUUID();

    await expect(
      createStoreWithOwner(createDb(testEnv.DB), {
        now: new Date(consumedAtMs),
        intentId: intentRow!.id,
        user: { id: userId, email, name: "Race", emailVerified: true },
        account: { id: crypto.randomUUID(), passwordHash: "hash" },
        store: {
          id: storeId,
          slug: slug2,
          name: "Race Store",
          status: "active",
          themeId: "rose",
          primaryColor: "#321F1A",
          colorModeDefault: "light",
          currency: "USD",
          plan: "free",
          whatsappNumber: null,
          whatsappMessageTemplate: "¡Hola {tienda}!",
        },
        ownerMember: { id: crypto.randomUUID() },
      }),
    ).rejects.toThrow();

    const userCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_users WHERE id = ?",
    )
      .bind(userId)
      .first<{ total: number }>();
    expect(userCount?.total).toBe(0);

    const accountCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_accounts WHERE user_id = ?",
    )
      .bind(userId)
      .first<{ total: number }>();
    expect(accountCount?.total).toBe(0);

    const storeCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store WHERE slug = ?",
    )
      .bind(slug2)
      .first<{ total: number }>();
    expect(storeCount?.total).toBe(0);

    const memberCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_members WHERE user_id = ?",
    )
      .bind(userId)
      .first<{ total: number }>();
    expect(memberCount?.total).toBe(0);

    const persistedIntent = await testEnv.DB.prepare(
      "SELECT consumed_at FROM signup_intent WHERE id = ?",
    )
      .bind(intentRow!.id)
      .first<{ consumed_at: number | null }>();
    expect(persistedIntent?.consumed_at).toBe(consumedAtMs);
  });

  it("rolls back signup_intent claim on slug conflict inside batch and allows retrying with a free slug", async () => {
    const email = uniqueEmail("slug-rollback");
    const conflictingSlug = uniqueSlug("slug-rollback-taken");
    const retrySlug = uniqueSlug("slug-rollback-retry");

    expect((await requestOtp(email, conflictingSlug)).status).toBe(202);
    const code = extractOtp(findLastEmailTo(email)!.text);

    // Inject a competing store with the same slug right before D1 batch() so
    // assertSlugFree passes and the UNIQUE(store.slug) violation fires inside
    // the transaction after Statement 1 has already claimed the OTP intent.
    const originalDb = testEnv.DB;
    const competingStoreId = crypto.randomUUID();
    const competingOwnerId = crypto.randomUUID();
    let injected = false;

    const conflictDb = {
      prepare: (query: string) => originalDb.prepare(query),
      exec: (query: string) => originalDb.exec(query),
      dump: () => originalDb.dump(),
      withSession: (constraint?: string) => originalDb.withSession(constraint),
      batch: async <T = unknown>(statements: D1PreparedStatement[]) => {
        if (!injected) {
          injected = true;
          const now = Date.now();
          await originalDb.batch([
            originalDb
              .prepare(
                "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Competing Owner', ?, ?)",
              )
              .bind(competingOwnerId, competingStoreId, uniqueEmail("competing"), now, now),
            originalDb
              .prepare(
                "INSERT INTO store (id, owner_id, slug, name, status, theme_id, primary_color, color_mode_default, currency, plan, created_at, updated_at) VALUES (?, ?, ?, 'Competing Store', 'active', 'rose', '#321F1A', 'light', 'USD', 'free', ?, ?)",
              )
              .bind(competingStoreId, competingOwnerId, conflictingSlug, now, now),
          ]);
        }
        return originalDb.batch<T>(statements);
      },
    } as unknown as D1Database;

    const conflictResponse = await app.fetch(
      new Request("http://api.internal/auth/store/signup", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-client-ip": nextTestIp(),
        },
        body: JSON.stringify({
          name: "Rollback Owner",
          email,
          password: PASSWORD,
          storeName: "Rollback Store",
          slug: conflictingSlug,
          currency: "USD",
          themeId: "rose",
          code,
        }),
      }),
      { ...testEnv, DB: conflictDb },
    );

    expect(injected).toBe(true);
    expect(conflictResponse.status).toBe(409);
    expect((await conflictResponse.json()) as ApiErrorBody).toMatchObject({
      error: { code: "CONFLICT", reason: "SLUG_TAKEN" },
    });

    const intentAfterRollback = await testEnv.DB.prepare(
      "SELECT consumed_at FROM signup_intent WHERE email = ?",
    )
      .bind(email)
      .first<{ consumed_at: number | null }>();
    expect(intentAfterRollback?.consumed_at).toBeNull();

    const userCountBeforeRetry = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_users WHERE email = ?",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(userCountBeforeRetry?.total).toBe(0);

    const accountCountBeforeRetry = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_accounts WHERE user_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(accountCountBeforeRetry?.total).toBe(0);

    const memberCountBeforeRetry = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_members WHERE user_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(memberCountBeforeRetry?.total).toBe(0);

    const competingStoreRow = await testEnv.DB.prepare("SELECT id FROM store WHERE slug = ?")
      .bind(conflictingSlug)
      .first<{ id: string }>();
    expect(competingStoreRow?.id).toBe(competingStoreId);

    const retry = await postJson(
      "/auth/store/signup",
      {
        name: "Rollback Owner",
        email,
        password: PASSWORD,
        storeName: "Rollback Store",
        slug: retrySlug,
        currency: "USD",
        themeId: "rose",
        code,
      },
      { "x-client-ip": nextTestIp() },
    );
    expect(retry.status).toBe(201);

    const userCountAfterRetry = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_users WHERE email = ?",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(userCountAfterRetry?.total).toBe(1);

    const accountCountAfterRetry = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_accounts WHERE user_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(accountCountAfterRetry?.total).toBe(1);

    const memberCountAfterRetry = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_members WHERE user_id IN (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(memberCountAfterRetry?.total).toBe(1);

    const retryStoreCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store WHERE slug = ?",
    )
      .bind(retrySlug)
      .first<{ total: number }>();
    expect(retryStoreCount?.total).toBe(1);

    const intentAfterRetry = await testEnv.DB.prepare(
      "SELECT consumed_at FROM signup_intent WHERE email = ?",
    )
      .bind(email)
      .first<{ consumed_at: number | null }>();
    expect(intentAfterRetry?.consumed_at).toBeGreaterThan(0);
  });

  it("returns 500 INTERNAL and logs structured error without PII on unclassified batch failure even if slug is taken", async () => {
    const email = uniqueEmail("unclassified-batch");
    const slug = uniqueSlug("unclassified-slug");

    expect((await requestOtp(email, slug)).status).toBe(202);
    const code = extractOtp(findLastEmailTo(email)!.text);
    const intentRow = await testEnv.DB.prepare("SELECT id FROM signup_intent WHERE email = ?")
      .bind(email)
      .first<{ id: string }>();
    expect(intentRow?.id).toBeTruthy();

    // Populate the slug before throwing an unrelated I/O error so we prove the
    // error mapper does not misclassify unknown failures as 409 SLUG_TAKEN.
    const originalDb = testEnv.DB;
    const competingStoreId = crypto.randomUUID();
    const competingOwnerId = crypto.randomUUID();
    const failingDb = {
      prepare: (query: string) => originalDb.prepare(query),
      exec: (query: string) => originalDb.exec(query),
      dump: () => originalDb.dump(),
      withSession: (constraint?: string) => originalDb.withSession(constraint),
      batch: async () => {
        const now = Date.now();
        await originalDb.batch([
          originalDb
            .prepare(
              "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Other Owner', ?, ?)",
            )
            .bind(competingOwnerId, competingStoreId, uniqueEmail("other-owner"), now, now),
          originalDb
            .prepare(
              "INSERT INTO store (id, owner_id, slug, name, status, theme_id, primary_color, color_mode_default, currency, plan, created_at, updated_at) VALUES (?, ?, ?, 'Other Store', 'active', 'rose', '#321F1A', 'light', 'USD', 'free', ?, ?)",
            )
            .bind(competingStoreId, competingOwnerId, slug, now, now),
        ]);
        throw new Error("D1_ERROR: SQLITE_IOERR");
      },
    } as unknown as D1Database;

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await app.fetch(
        new Request("http://api.internal/auth/store/signup", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-client-ip": nextTestIp(),
          },
          body: JSON.stringify({
            name: "Error Owner",
            email,
            password: PASSWORD,
            storeName: "Error Store",
            slug,
            currency: "USD",
            themeId: "rose",
            code,
          }),
        }),
        { ...testEnv, DB: failingDb },
      );

      expect(response.status).toBe(500);
      const body = (await response.json()) as ApiErrorBody;
      expect(body.error.code).toBe("INTERNAL");
      expect(body.error.reason).toBeUndefined();
      expect(body.error.requestId).toBeTruthy();

      expect(errorSpy).toHaveBeenCalled();
      const rawLogs = errorSpy.mock.calls.map((args) => args.map(String).join(" "));
      const parsedEntry = rawLogs
        .map((line) => {
          try {
            return JSON.parse(line) as Record<string, unknown>;
          } catch {
            return null;
          }
        })
        .find((entry) => entry?.level === "error" && entry?.intentId === intentRow!.id);

      expect(parsedEntry).toBeTruthy();
      expect(parsedEntry?.requestId).toBe(body.error.requestId);
      expect(JSON.stringify(parsedEntry)).toContain("SQLITE_IOERR");

      const joinedLogs = rawLogs.join("\n");
      expect(joinedLogs).not.toContain(email);
      expect(joinedLogs).not.toContain(PASSWORD);
      expect(joinedLogs).not.toContain(code);
    } finally {
      errorSpy.mockRestore();
    }

    const intentAfterFailure = await testEnv.DB.prepare(
      "SELECT consumed_at FROM signup_intent WHERE id = ?",
    )
      .bind(intentRow!.id)
      .first<{ consumed_at: number | null }>();
    expect(intentAfterFailure?.consumed_at).toBeNull();

    const userCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_users WHERE email = ?",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(userCount?.total).toBe(0);
  });
});

describe("login de tienda", () => {
  it("inicia sesión con cookie host-only y sin tokens en el body", async () => {
    const { email, slug } = await signup();

    const response = await login(email, PASSWORD, slug);
    expect(response.status).toBe(200);

    const raw = setCookies(response);
    expect(raw.length).toBeGreaterThan(0);
    const sessionCookie = raw.find((cookie) => cookie.startsWith("store.session_token="));
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("SameSite=Lax");
    expect(sessionCookie).toContain("Path=/");
    expect(sessionCookie).not.toMatch(/domain=/i);
    expect(sessionCookie).not.toContain("Secure");

    const body = (await response.json()) as {
      user: { id: string; email: string };
      store: { slug: string; status: string };
      role?: string;
      expiresAt: string;
    };
    expect(body.user.email).toBe(email);
    expect(body.store.slug).toBe(slug);
    expect(body.role).toBe("owner");
    expect(body.expiresAt).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain("token");
  });

  it("rechaza credenciales incorrectas sin filtrar si el email existe", async () => {
    const { email, slug } = await signup();

    const wrongPassword = await login(email, "OtraContraseña1", slug);
    expect(wrongPassword.status).toBe(401);
    expect(hasCookie(wrongPassword, "store.session_token")).toBe(false);
    expect((await wrongPassword.json()) as ApiErrorBody).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
    });

    const unknownEmail = await login(uniqueEmail("nadie"), PASSWORD, slug);
    expect(unknownEmail.status).toBe(401);
    expect((await unknownEmail.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "INVALID_CREDENTIALS" },
    });
  });

  it("rechaza con 401 sin cookie si el correo solo existe en otra tienda (cuentas independientes)", async () => {
    const owner = await signup();
    const other = await signup();

    const response = await login(owner.email, PASSWORD, other.slug);
    expect(response.status).toBe(401);
    expect(hasCookie(response, "store.session_token")).toBe(false);
    expect((await response.json()) as ApiErrorBody).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
    });

    // Ninguna sesión se creó en D1 durante el intento en host ajeno.
    const sessions = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_sessions WHERE user_id = (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(owner.email)
      .first<{ total: number }>();
    expect(sessions?.total).toBe(0);
  });

  it("exige la cabecera interna de tienda y rechaza hosts inexistentes", async () => {
    const missing = await postJson("/auth/store/login", {
      email: uniqueEmail(),
      password: PASSWORD,
    });
    expect(missing.status).toBe(400);
    expect((await missing.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "STORE_SLUG_MISSING" },
    });

    const unknown = await login(uniqueEmail(), PASSWORD, "no-existe-esta-tienda");
    expect(unknown.status).toBe(404);
    expect((await unknown.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "STORE_NOT_FOUND" },
    });
  });

  it("B1: `?siteId` ya no resuelve la tienda en el API", async () => {
    const { email, slug, response } = await signup();
    const body = (await response.json()) as { store: { id: string } };

    // Con `?siteId` y sin `x-store-slug`, el API no adivina la tienda.
    const bySiteId = await postJson(
      `/auth/store/login?siteId=${body.store.id}`,
      { email, password: PASSWORD },
      { "x-client-ip": nextTestIp() },
    );
    expect(bySiteId.status).toBe(400);
    expect((await bySiteId.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "STORE_SLUG_MISSING" },
    });

    const sessionBySiteId = await getJson(
      `/auth/store/session?siteId=${body.store.id}`,
    );
    expect(sessionBySiteId.status).toBe(400);
    expect((await sessionBySiteId.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "STORE_SLUG_MISSING" },
    });

    // La cabecera interna sí (y solo ella) resuelve la tienda.
    expect((await login(email, PASSWORD, slug)).status).toBe(200);
  });
});

describe("sesión de tienda", () => {
  it("devuelve sesión + tienda y la invalida al cerrar sesión", async () => {
    const { email, slug } = await signup();
    const loginResponse = await login(email, PASSWORD, slug);
    const cookie = cookiePair(loginResponse, "store.session_token");

    const session = await getJson("/auth/store/session", {
      cookie,
      "x-store-slug": slug,
    });
    expect(session.status).toBe(200);
    const body = (await session.json()) as {
      user: { email: string };
      store: { slug: string };
      role?: string;
    };
    expect(body.user.email).toBe(email);
    expect(body.store.slug).toBe(slug);
    expect(body.role).toBe("owner");

    const logout = await postJson("/auth/store/logout", {}, { cookie });
    expect(logout.status).toBe(204);
    expect(hasCookie(logout, "store.session_token")).toBe(true);

    const afterLogout = await getJson("/auth/store/session", {
      cookie,
      "x-store-slug": slug,
    });
    expect(afterLogout.status).toBe(401);

    const sessions = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_sessions WHERE user_id = (SELECT id FROM store_users WHERE email = ?)",
    )
      .bind(email)
      .first<{ total: number }>();
    expect(sessions?.total).toBe(0);
  });

  it("401 sin cookie y 403 con la sesión de otra tienda", async () => {
    const anonymous = await getJson("/auth/store/session", {
      "x-store-slug": uniqueSlug(),
    });
    expect(anonymous.status).toBe(404);

    const owner = await signup();
    const other = await signup();
    const loginResponse = await login(owner.email, PASSWORD, owner.slug);
    const cookie = cookiePair(loginResponse, "store.session_token");

    const foreign = await getJson("/auth/store/session", {
      cookie,
      "x-store-slug": other.slug,
    });
    expect(foreign.status).toBe(403);
    expect((await foreign.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "STORE_MISMATCH" },
    });
  });

  it("una cookie del console no abre el reino tienda", async () => {
    const { slug } = await signup();
    const response = await getJson("/auth/store/session", {
      cookie: "console.session_token=falso",
      "x-store-slug": slug,
    });
    expect(response.status).toBe(401);
  });
});

describe("recuperación de contraseña de tienda", () => {
  it("responde igual para emails existentes e inexistentes", async () => {
    const { email, slug } = await signup();

    const known = await postJson(
      "/auth/store/password/forgot",
      { email },
      { "x-store-slug": slug },
    );
    expect(known.status).toBe(202);
    const knownBody = (await known.json()) as { ok: boolean };

    const unknown = await postJson(
      "/auth/store/password/forgot",
      { email: uniqueEmail("nadie") },
      { "x-store-slug": slug },
    );
    expect(unknown.status).toBe(202);
    expect(await unknown.json()).toEqual(knownBody);

    const message = findLastEmailTo(email);
    expect(message).toBeTruthy();
    expect(message!.text).toContain("http://");
  });

  it("cambia la contraseña con el enlace de un solo uso y revoca sesiones", async () => {
    const { email, slug } = await signup();
    const loginResponse = await login(email, PASSWORD, slug);
    const cookie = cookiePair(loginResponse, "store.session_token");

    expect(
      (await postJson("/auth/store/password/forgot", { email }, { "x-store-slug": slug })).status,
    ).toBe(202);
    const message = findLastEmailTo(email)!;
    const token = extractResetToken(message.text);

    const reset = await postJson(
      "/auth/store/password/reset",
      {
        token,
        password: "NuevaContraseña456",
      },
      { "x-store-slug": slug },
    );
    expect(reset.status).toBe(204);

    // La sesión anterior quedó revocada.
    const staleSession = await getJson("/auth/store/session", {
      cookie,
      "x-store-slug": slug,
    });
    expect(staleSession.status).toBe(401);

    // El enlace es de un solo uso.
    const reuse = await postJson(
      "/auth/store/password/reset",
      {
        token,
        password: "OtraContraseña789",
      },
      { "x-store-slug": slug },
    );
    expect(reuse.status).toBe(400);

    expect((await login(email, PASSWORD, slug)).status).toBe(401);
    expect((await login(email, "NuevaContraseña456", slug)).status).toBe(200);
  });

  it("limita las peticiones de reset por email", async () => {
    const { email, slug } = await signup();
    for (let i = 0; i < 3; i += 1) {
      expect(
        (await postJson("/auth/store/password/forgot", { email }, { "x-store-slug": slug })).status,
      ).toBe(202);
    }
    const blocked = await postJson(
      "/auth/store/password/forgot",
      { email },
      { "x-store-slug": slug },
    );
    expect(blocked.status).toBe(429);
  });

  it("B4: limita los tokens de reset inválidos por IP", async () => {
    const { slug } = await signup();
    const ip = nextTestIp();

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await postJson(
        "/auth/store/password/reset",
        { token: `inventado-${attempt}`, password: "OtraClave123" },
        { "x-store-slug": slug, "x-client-ip": ip },
      );
      expect(response.status).toBe(400);
      expect((await response.json()) as ApiErrorBody).toMatchObject({
        error: { code: "VALIDATION_ERROR" },
      });
    }

    const blocked = await postJson(
      "/auth/store/password/reset",
      { token: "inventado-final", password: "OtraClave123" },
      { "x-store-slug": slug, "x-client-ip": ip },
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });
});

describe("membresía por tienda en auth-store (#84)", () => {
  it("registro crea la membresía owner y permite login + acceso al panel", async () => {
    const { email, slug, response } = await signup();
    expect(response.status).toBe(201);

    const loginRes = await login(email, PASSWORD, slug);
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as { role?: string };
    expect(loginBody.role).toBe("owner");

    const cookie = cookiePair(loginRes, "store.session_token");
    const panelRes = await getJson("/panel/store", {
      cookie,
      "x-store-slug": slug,
    });
    expect(panelRes.status).toBe(200);
    expect((await panelRes.json()) as { role?: string }).toMatchObject({ role: "owner" });
  });

  it("admite login, session, logout y reset de contraseña para miembros editor y reader", async () => {
    const { hashPassword } = await import("better-auth/crypto");
    const owner = await signup();
    const storeBody = (await owner.response.json()) as { store: { id: string } };

    for (const role of ["editor", "reader"] as const) {
      const memberEmail = uniqueEmail(role);
      const userId = crypto.randomUUID();
      const now = Date.now();
      const passwordHash = await hashPassword(PASSWORD);

      await testEnv.DB.batch([
        testEnv.DB.prepare(
          "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)",
        ).bind(userId, storeBody.store.id, memberEmail, `Member ${role}`, now, now),
        testEnv.DB.prepare(
          "INSERT INTO store_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
        ).bind(crypto.randomUUID(), userId, userId, passwordHash, now, now),
        testEnv.DB.prepare(
          "INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        ).bind(crypto.randomUUID(), storeBody.store.id, userId, role, now, now),
      ]);

      const loginRes = await login(memberEmail, PASSWORD, owner.slug);
      expect(loginRes.status).toBe(200);
      expect(hasCookie(loginRes, "store.session_token")).toBe(true);
      expect((await loginRes.json()) as { role?: string; store: { slug: string } }).toMatchObject({
        role,
        store: { slug: owner.slug },
      });

      const cookie = cookiePair(loginRes, "store.session_token");
      const sessionRes = await getJson("/auth/store/session", {
        cookie,
        "x-store-slug": owner.slug,
      });
      expect(sessionRes.status).toBe(200);
      expect((await sessionRes.json()) as { role?: string; user: { email: string } }).toMatchObject({
        role,
        user: { email: memberEmail },
      });

      // Reset de contraseña resuelve la tienda desde x-store-slug y valida membresía en store_members.
      const forgotRes = await postJson(
        "/auth/store/password/forgot",
        { email: memberEmail },
        { "x-store-slug": owner.slug },
      );
      expect(forgotRes.status).toBe(202);
      const resetEmail = findLastEmailTo(memberEmail);
      expect(resetEmail).toBeTruthy();
      expect(resetEmail!.text).toContain(`http://${owner.slug}.localhost:5173/panel-admin/reset-password`);
      const token = extractResetToken(resetEmail!.text);

      const newPassword = "MiembroPassword456";
      const resetRes = await postJson(
        "/auth/store/password/reset",
        {
          token,
          password: newPassword,
        },
        { "x-store-slug": owner.slug },
      );
      expect(resetRes.status).toBe(204);

      // Sesión anterior revocada por el reset.
      expect(
        (await getJson("/auth/store/session", { cookie, "x-store-slug": owner.slug })).status,
      ).toBe(401);

      const reLogin = await login(memberEmail, newPassword, owner.slug);
      expect(reLogin.status).toBe(200);
      expect((await reLogin.json()) as { role?: string }).toMatchObject({ role });

      const newCookie = cookiePair(reLogin, "store.session_token");
      const logoutRes = await postJson("/auth/store/logout", {}, { cookie: newCookie });
      expect(logoutRes.status).toBe(204);
      expect(
        (await getJson("/auth/store/session", { cookie: newCookie, "x-store-slug": owner.slug }))
          .status,
      ).toBe(401);
    }
  });

  it("usuario sin membresía que pide reset recibe 202 anti-enumeración y no se envía correo", async () => {
    const { hashPassword } = await import("better-auth/crypto");
    const owner = await signup();
    const storeBody = (await owner.response.json()) as { store: { id: string } };
    const email = uniqueEmail("sin-membresia");
    const userId = crypto.randomUUID();
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Ex', ?, ?)",
      ).bind(userId, storeBody.store.id, email, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), userId, userId, await hashPassword(PASSWORD), now, now),
    ]);

    const before = emailOutbox.length;
    const forgot = await postJson(
      "/auth/store/password/forgot",
      { email },
      { "x-store-slug": owner.slug },
    );
    expect(forgot.status).toBe(202);
    expect(emailOutbox.length).toBe(before);
  });

  it("falla con 500 sin fallback si falta o diverge la membresía owner en D1", async () => {
    const { hashPassword } = await import("better-auth/crypto");
    const owner = await signup();
    const storeBody = (await owner.response.json()) as { store: { id: string } };
    const loginRes = await login(owner.email, PASSWORD, owner.slug);
    expect(loginRes.status).toBe(200);
    const cookie = cookiePair(loginRes, "store.session_token");

    // Borrar la fila owner rompe la invariante: ni login ni session hacen fallback a store.owner_id.
    await testEnv.DB.prepare("DELETE FROM store_members WHERE store_id = ?")
      .bind(storeBody.store.id)
      .run();

    const sessionMissing = await getJson("/auth/store/session", {
      cookie,
      "x-store-slug": owner.slug,
    });
    expect(sessionMissing.status).toBe(500);
    expect((await sessionMissing.json()) as ApiErrorBody).toMatchObject({
      error: { code: "INTERNAL" },
    });

    const loginMissing = await login(owner.email, PASSWORD, owner.slug);
    expect(loginMissing.status).toBe(500);
    expect(hasCookie(loginMissing, "store.session_token")).toBe(false);

    // Otro usuario con role='owner' distinto de store.owner_id también es corrupción -> 500.
    const impostorId = crypto.randomUUID();
    const impostorEmail = uniqueEmail("impostor");
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Impostor', ?, ?)",
      ).bind(impostorId, storeBody.store.id, impostorEmail, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), impostorId, impostorId, await hashPassword(PASSWORD), now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, 'owner', ?, ?)",
      ).bind(crypto.randomUUID(), storeBody.store.id, impostorId, now, now),
    ]);

    const impostorLogin = await login(impostorEmail, PASSWORD, owner.slug);
    expect(impostorLogin.status).toBe(500);
    expect(hasCookie(impostorLogin, "store.session_token")).toBe(false);
  });

  it("password/forgot con invariante owner rota responde 202 anti-enumeración, no envía correo y registra log con requestId", async () => {
    const { hashPassword } = await import("better-auth/crypto");
    const { createDb } = await import("@tucatalogo/db");
    const { getStoreAuth } = await import("../src/auth");
    const { requestStorePasswordReset } = await import("../src/services/auth-store");

    const owner = await signup();
    const storeBody = (await owner.response.json()) as {
      user: { id: string };
      store: { id: string };
    };

    const editorEmail = uniqueEmail("editor-reset");
    const editorId = crypto.randomUUID();
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Editor', ?, ?)",
      ).bind(editorId, storeBody.store.id, editorEmail, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), editorId, editorId, await hashPassword(PASSWORD), now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, 'editor', ?, ?)",
      ).bind(crypto.randomUUID(), storeBody.store.id, editorId, now, now),
    ]);

    // Case A: delete the owner membership row while editor membership remains.
    // Better Auth wraps sendResetPassword with runInBackgroundOrAwait and swallows
    // callback errors, so HTTP returns uniform 202 for anti-enumeration without sending email.
    await testEnv.DB.prepare("DELETE FROM store_members WHERE store_id = ? AND user_id = ?")
      .bind(storeBody.store.id, storeBody.user.id)
      .run();

    const outboxBeforeA = emailOutbox.length;
    const forgotDeletedOwner = await postJson(
      "/auth/store/password/forgot",
      {
        email: editorEmail,
      },
      { "x-store-slug": owner.slug },
    );
    expect(forgotDeletedOwner.status).toBe(202);
    expect(emailOutbox.length).toBe(outboxBeforeA);
    expect(findLastEmailTo(editorEmail)).toBeUndefined();

    // Case B: assign role='owner' to another user (diverges from store.owner_id).
    await testEnv.DB.prepare("UPDATE store_members SET role = 'owner' WHERE store_id = ? AND user_id = ?")
      .bind(storeBody.store.id, editorId)
      .run();

    const outboxBeforeB = emailOutbox.length;
    const forgotDivergent = await postJson(
      "/auth/store/password/forgot",
      {
        email: editorEmail,
      },
      { "x-store-slug": owner.slug },
    );
    expect(forgotDivergent.status).toBe(202);
    expect(emailOutbox.length).toBe(outboxBeforeB);
    expect(findLastEmailTo(editorEmail)).toBeUndefined();

    // Verify requestId propagation and PII-free structured error logging directly at service boundary.
    const testRequestId = crypto.randomUUID();
    const storeScope = { id: storeBody.store.id, slug: owner.slug, ownerId: storeBody.user.id };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await requestStorePasswordReset(
        testEnv,
        createDb(testEnv.DB),
        getStoreAuth(testEnv, storeScope),
        storeScope,
        { email: editorEmail },
        new Request("http://api.internal/auth/store/password/forgot", { method: "POST" }),
        nextTestIp(),
        testRequestId,
      );

      expect(emailOutbox.length).toBe(outboxBeforeB);
      const loggedPayloads = errorSpy.mock.calls.map((args) => args.map(String).join(" "));
      const matchingLog = loggedPayloads.find(
        (line) => line.includes(testRequestId) && line.includes("Store owner membership invariant violated"),
      );
      expect(matchingLog).toBeTruthy();
      expect(matchingLog).not.toContain(editorEmail);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("aislamiento por tienda en Better Auth (#129)", () => {
  async function seedStoreWithOwner(options: {
    email: string;
    password: string;
    slug?: string;
    name?: string;
  }) {
    const { hashPassword } = await import("better-auth/crypto");
    const slug = options.slug ?? uniqueSlug("iso");
    const storeId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    const now = Date.now();
    const passwordHash = await hashPassword(options.password);

    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)",
      ).bind(userId, storeId, options.email.toLowerCase(), options.name ?? "Ana", now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), userId, userId, passwordHash, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store (id, owner_id, slug, name, status, theme_id, primary_color, color_mode_default, currency, plan, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', 'rose', '#c45d6e', 'light', 'USD', 'free', ?, ?)",
      ).bind(storeId, userId, slug, `Tienda ${slug}`, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, 'owner', ?, ?)",
      ).bind(memberId, storeId, userId, now, now),
    ]);

    return { storeId, userId, memberId, slug, email: options.email.toLowerCase(), password: options.password };
  }

  async function seedStoreMember(options: {
    storeId: string;
    email: string;
    password: string;
    role: "editor" | "reader";
    name?: string;
  }) {
    const { hashPassword } = await import("better-auth/crypto");
    const userId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    const now = Date.now();
    const passwordHash = await hashPassword(options.password);

    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)",
      ).bind(userId, options.storeId, options.email.toLowerCase(), options.name ?? "Miembro", now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), userId, userId, passwordHash, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(memberId, options.storeId, userId, options.role, now, now),
    ]);

    return { userId, memberId, email: options.email.toLowerCase(), password: options.password };
  }

  it("password/forgot y password/reset exigen x-store-slug válido (mismo error que login)", async () => {
    const storeA = await seedStoreWithOwner({
      email: uniqueEmail("slug-req-a"),
      password: "PasswordA123",
    });
    const storeB = await seedStoreWithOwner({
      email: uniqueEmail("slug-req-b"),
      password: "PasswordB123",
    });

    // Sin x-store-slug -> 400 STORE_SLUG_MISSING
    const forgotMissing = await postJson("/auth/store/password/forgot", { email: storeA.email });
    expect(forgotMissing.status).toBe(400);
    expect((await forgotMissing.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "STORE_SLUG_MISSING" },
    });

    // Con ?siteId pero sin x-store-slug -> 400 STORE_SLUG_MISSING
    const forgotSiteId = await postJson(
      `/auth/store/password/forgot?siteId=${storeA.storeId}`,
      { email: storeA.email },
    );
    expect(forgotSiteId.status).toBe(400);
    expect((await forgotSiteId.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "STORE_SLUG_MISSING" },
    });

    // Slug reservado/inválido -> 400 STORE_SLUG_INVALID
    const forgotInvalid = await postJson(
      "/auth/store/password/forgot",
      { email: storeA.email },
      { "x-store-slug": "www" },
    );
    expect(forgotInvalid.status).toBe(400);
    expect((await forgotInvalid.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "STORE_SLUG_INVALID" },
    });

    // Tienda inexistente -> 404 STORE_NOT_FOUND
    const forgotUnknown = await postJson(
      "/auth/store/password/forgot",
      { email: storeA.email },
      { "x-store-slug": uniqueSlug("no-existe") },
    );
    expect(forgotUnknown.status).toBe(404);
    expect((await forgotUnknown.json()) as ApiErrorBody).toMatchObject({
      error: { code: "NOT_FOUND", reason: "STORE_NOT_FOUND" },
    });

    // Mismas validaciones en /auth/store/password/reset
    const resetMissing = await postJson("/auth/store/password/reset", {
      token: "tok-missing-slug",
      password: "NuevaPassword123",
    });
    expect(resetMissing.status).toBe(400);
    expect((await resetMissing.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "STORE_SLUG_MISSING" },
    });

    const resetInvalid = await postJson(
      "/auth/store/password/reset",
      { token: "tok-invalid-slug", password: "NuevaPassword123" },
      { "x-store-slug": "www" },
    );
    expect(resetInvalid.status).toBe(400);
    expect((await resetInvalid.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "STORE_SLUG_INVALID" },
    });

    const resetUnknown = await postJson(
      "/auth/store/password/reset",
      { token: "tok-unknown-slug", password: "NuevaPassword123" },
      { "x-store-slug": uniqueSlug("no-existe") },
    );
    expect(resetUnknown.status).toBe(404);
    expect((await resetUnknown.json()) as ApiErrorBody).toMatchObject({
      error: { code: "NOT_FOUND", reason: "STORE_NOT_FOUND" },
    });

    // Correo existente en A pero NO en B -> 202 anti-enumeración en host B, sin enviar correo ni crear verificación.
    const outboxBefore = emailOutbox.length;
    const forgotOtherStore = await postJson(
      "/auth/store/password/forgot",
      { email: storeA.email },
      { "x-store-slug": storeB.slug },
    );
    expect(forgotOtherStore.status).toBe(202);
    expect(await forgotOtherStore.json()).toEqual({ ok: true });
    expect(emailOutbox.length).toBe(outboxBefore);
    const verifsForA = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_verifications WHERE value = ?",
    )
      .bind(storeA.userId)
      .first<{ total: number }>();
    expect(verifsForA?.total).toBe(0);
  });

  it("aislamiento A/B: mismo correo con contraseñas distintas, login aislado, cookie ajena 403 STORE_MISMATCH sin cookie y console rechazada", async () => {
    const sharedEmail = uniqueEmail("ana-ab");
    const passA = "PassTiendaA123";
    const passB = "PassTiendaB456";

    const storeA = await seedStoreWithOwner({ email: sharedEmail, password: passA, name: "Ana A" });
    const storeB = await seedStoreWithOwner({ email: sharedEmail, password: passB, name: "Ana B" });
    const storeC = await seedStoreWithOwner({
      email: uniqueEmail("otra-c"),
      password: "PassTiendaC789",
    });

    // Login A con PassA -> 200
    const loginA = await login(sharedEmail, passA, storeA.slug);
    expect(loginA.status).toBe(200);
    expect(hasCookie(loginA, "store.session_token")).toBe(true);
    const bodyA = (await loginA.json()) as { user: { id: string; email: string }; store: { id: string } };
    expect(bodyA.user.id).toBe(storeA.userId);
    expect(bodyA.store.id).toBe(storeA.storeId);
    const cookieA = cookiePair(loginA, "store.session_token");

    // Login B con PassB -> 200
    const loginB = await login(sharedEmail, passB, storeB.slug);
    expect(loginB.status).toBe(200);
    expect(hasCookie(loginB, "store.session_token")).toBe(true);
    const bodyB = (await loginB.json()) as { user: { id: string; email: string }; store: { id: string } };
    expect(bodyB.user.id).toBe(storeB.userId);
    expect(bodyB.store.id).toBe(storeB.storeId);
    const cookieB = cookiePair(loginB, "store.session_token");

    // Contraseña de A en host B -> 401 INVALID_CREDENTIALS sin cookie
    const wrongPassInB = await login(sharedEmail, passA, storeB.slug);
    expect(wrongPassInB.status).toBe(401);
    expect(hasCookie(wrongPassInB, "store.session_token")).toBe(false);
    expect((await wrongPassInB.json()) as ApiErrorBody).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
    });

    // Contraseña de B en host A -> 401 INVALID_CREDENTIALS sin cookie
    const wrongPassInA = await login(sharedEmail, passB, storeA.slug);
    expect(wrongPassInA.status).toBe(401);
    expect(hasCookie(wrongPassInA, "store.session_token")).toBe(false);
    expect((await wrongPassInA.json()) as ApiErrorBody).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
    });

    // Credenciales de A en host C (donde sharedEmail no existe) -> 401 sin cookie ni sesión nueva
    const loginInC = await login(sharedEmail, passA, storeC.slug);
    expect(loginInC.status).toBe(401);
    expect(hasCookie(loginInC, "store.session_token")).toBe(false);
    expect((await loginInC.json()) as ApiErrorBody).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
    });

    // Cookie de A en host B con sesión elegible para sliding refresh:
    // debe devolver 403 STORE_MISMATCH sin emitir cookie ni extender expires_at en D1.
    const staleExpiryMs = Date.now() + 5 * 24 * 60 * 60 * 1000;
    await testEnv.DB.prepare("UPDATE store_sessions SET expires_at = ? WHERE user_id = ?")
      .bind(staleExpiryMs, storeA.userId)
      .run();

    const sessionAInB = await getJson("/auth/store/session", {
      cookie: cookieA,
      "x-store-slug": storeB.slug,
    });
    expect(sessionAInB.status).toBe(403);
    expect(setCookies(sessionAInB)).toHaveLength(0);
    expect((await sessionAInB.json()) as ApiErrorBody).toMatchObject({
      error: { code: "FORBIDDEN", reason: "STORE_MISMATCH" },
    });

    const panelAInB = await getJson("/panel/store", {
      cookie: cookieA,
      "x-store-slug": storeB.slug,
    });
    expect(panelAInB.status).toBe(403);
    expect(setCookies(panelAInB)).toHaveLength(0);
    expect((await panelAInB.json()) as ApiErrorBody).toMatchObject({
      error: { code: "FORBIDDEN", reason: "STORE_MISMATCH" },
    });

    const sessionRowAfterCrossHost = await testEnv.DB.prepare(
      "SELECT expires_at FROM store_sessions WHERE user_id = ?",
    )
      .bind(storeA.userId)
      .first<{ expires_at: number }>();
    expect(sessionRowAfterCrossHost?.expires_at).toBe(staleExpiryMs);

    // Cookie de A en su propio host A sí refresca y emite cookie renovada; cookie de B sigue válida en B.
    const sessionAInA = await getJson("/auth/store/session", {
      cookie: cookieA,
      "x-store-slug": storeA.slug,
    });
    expect(sessionAInA.status).toBe(200);
    expect(hasCookie(sessionAInA, "store.session_token")).toBe(true);
    expect((await getJson("/auth/store/session", { cookie: cookieB, "x-store-slug": storeB.slug })).status).toBe(200);

    // Cookie de console sigue rechazada en el reino store
    const consoleInA = await getJson("/auth/store/session", {
      cookie: "console.session_token=falso",
      "x-store-slug": storeA.slug,
    });
    expect(consoleInA.status).toBe(401);
    expect(hasCookie(consoleInA, "store.session_token")).toBe(false);
  });

  it("reset de contraseña en A solo cambia A, revoca solo sesiones de A y no consume/invalida el reset pendiente de B", async () => {
    const sharedEmail = uniqueEmail("ana-reset");
    const passA = "PassResetA123";
    const passB = "PassResetB456";
    const newPassA = "NuevaPassA999";
    const newPassB = "NuevaPassB888";

    const storeA = await seedStoreWithOwner({ email: sharedEmail, password: passA });
    const storeB = await seedStoreWithOwner({ email: sharedEmail, password: passB });

    const cookieA = cookiePair(await login(sharedEmail, passA, storeA.slug), "store.session_token");
    const cookieB = cookiePair(await login(sharedEmail, passB, storeB.slug), "store.session_token");

    // Pedir reset en A -> enlace al host de A
    const forgotA = await postJson(
      "/auth/store/password/forgot",
      { email: sharedEmail },
      { "x-store-slug": storeA.slug },
    );
    expect(forgotA.status).toBe(202);
    const emailA = findLastEmailTo(sharedEmail);
    expect(emailA).toBeTruthy();
    expect(emailA!.text).toContain(`http://${storeA.slug}.localhost:5173/panel-admin/reset-password`);
    const tokenA = extractResetToken(emailA!.text);

    // Pedir reset en B -> enlace al host de B
    const forgotB = await postJson(
      "/auth/store/password/forgot",
      { email: sharedEmail },
      { "x-store-slug": storeB.slug },
    );
    expect(forgotB.status).toBe(202);
    const emailB = findLastEmailTo(sharedEmail);
    expect(emailB).toBeTruthy();
    expect(emailB!.text).toContain(`http://${storeB.slug}.localhost:5173/panel-admin/reset-password`);
    const tokenB = extractResetToken(emailB!.text);
    expect(tokenB).not.toBe(tokenA);

    // Ambas filas en store_verifications quedan acotadas por prefijo store:<storeId>:
    const verifA = await testEnv.DB.prepare(
      "SELECT identifier, value FROM store_verifications WHERE identifier = ?",
    )
      .bind(`store:${storeA.storeId}:reset-password:${tokenA}`)
      .first<{ identifier: string; value: string }>();
    const verifB = await testEnv.DB.prepare(
      "SELECT identifier, value FROM store_verifications WHERE identifier = ?",
    )
      .bind(`store:${storeB.storeId}:reset-password:${tokenB}`)
      .first<{ identifier: string; value: string }>();
    expect(verifA?.value).toBe(storeA.userId);
    expect(verifB?.value).toBe(storeB.userId);

    // Intentar usar tokenA en host B -> 400 RESET_TOKEN_INVALID sin consumir tokenA ni tocar B
    const crossReset = await postJson(
      "/auth/store/password/reset",
      { token: tokenA, password: "HackPassword999" },
      { "x-store-slug": storeB.slug },
    );
    expect(crossReset.status).toBe(400);
    expect((await crossReset.json()) as ApiErrorBody).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "RESET_TOKEN_INVALID" },
    });

    // Ejecutar reset en A con tokenA -> 204
    const resetA = await postJson(
      "/auth/store/password/reset",
      { token: tokenA, password: newPassA },
      { "x-store-slug": storeA.slug },
    );
    expect(resetA.status).toBe(204);

    // A: sesión revocada, contraseña vieja rechazada, contraseña nueva aceptada
    expect((await getJson("/auth/store/session", { cookie: cookieA, "x-store-slug": storeA.slug })).status).toBe(401);
    expect((await login(sharedEmail, passA, storeA.slug)).status).toBe(401);
    expect((await login(sharedEmail, newPassA, storeA.slug)).status).toBe(200);

    // B: sesión intacta, contraseña original intacta y tokenB sigue siendo válido
    expect((await getJson("/auth/store/session", { cookie: cookieB, "x-store-slug": storeB.slug })).status).toBe(200);
    expect((await login(sharedEmail, passB, storeB.slug)).status).toBe(200);

    const resetB = await postJson(
      "/auth/store/password/reset",
      { token: tokenB, password: newPassB },
      { "x-store-slug": storeB.slug },
    );
    expect(resetB.status).toBe(204);
    expect((await login(sharedEmail, newPassB, storeB.slug)).status).toBe(200);
    // A sigue con newPassA sin cambios
    expect((await login(sharedEmail, newPassA, storeA.slug)).status).toBe(200);
  });

  it("borrar tienda A o expulsar miembro de A no toca cuenta, contraseña, sesión ni verificaciones de B con el mismo correo", async () => {
    const sharedOwnerEmail = uniqueEmail("ana-del-store");
    const passA = "DeletePassA123";
    const passB = "DeletePassB456";

    const storeA = await seedStoreWithOwner({ email: sharedOwnerEmail, password: passA });
    const storeB = await seedStoreWithOwner({ email: sharedOwnerEmail, password: passB });

    const cookieA = cookiePair(await login(sharedOwnerEmail, passA, storeA.slug), "store.session_token");
    const cookieB = cookiePair(await login(sharedOwnerEmail, passB, storeB.slug), "store.session_token");

    // Crear resets pendientes en ambas tiendas + verificaciones email scoped en ambas
    expect(
      (await postJson("/auth/store/password/forgot", { email: sharedOwnerEmail }, { "x-store-slug": storeA.slug })).status,
    ).toBe(202);
    expect(
      (await postJson("/auth/store/password/forgot", { email: sharedOwnerEmail }, { "x-store-slug": storeB.slug })).status,
    ).toBe(202);
    const tokenB = extractResetToken(findLastEmailTo(sharedOwnerEmail)!.text);

    const now = Date.now();
    const verifEmailAId = crypto.randomUUID();
    const verifEmailBId = crypto.randomUUID();
    const verifLegacySharedId = crypto.randomUUID();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(verifEmailAId, `store:${storeA.storeId}:email:${sharedOwnerEmail}`, "va", now + 60_000, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(verifEmailBId, `store:${storeB.storeId}:email:${sharedOwnerEmail}`, "vb", now + 60_000, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(verifLegacySharedId, `email:${sharedOwnerEmail}`, "v-legacy", now + 60_000, now, now),
    ]);

    // Borrar tienda A vía DELETE /panel/store
    const deleteA = await (await import("./helpers")).api("/panel/store", {
      method: "DELETE",
      headers: {
        "content-type": "application/json",
        cookie: cookieA,
        "x-store-slug": storeA.slug,
        "x-client-ip": nextTestIp(),
      },
      body: JSON.stringify({ password: passA, confirmSlug: storeA.slug }),
    });
    expect(deleteA.status).toBe(204);

    // Verificaciones de A borradas; cuenta, sesión, contraseña y verificaciones de B intactas
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?").bind(verifEmailAId).first(),
    ).toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?").bind(verifEmailBId).first(),
    ).not.toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?").bind(verifLegacySharedId).first(),
    ).not.toBeNull();
    expect((await getJson("/auth/store/session", { cookie: cookieB, "x-store-slug": storeB.slug })).status).toBe(200);
    expect((await login(sharedOwnerEmail, passB, storeB.slug)).status).toBe(200);
    expect(
      (
        await postJson(
          "/auth/store/password/reset",
          { token: tokenB, password: "AfterDeleteA789" },
          { "x-store-slug": storeB.slug },
        )
      ).status,
    ).toBe(204);

    // Ahora probar expulsión de miembro con mismo correo en dos tiendas vivas
    const sharedMemberEmail = uniqueEmail("ana-expel");
    const store1 = await seedStoreWithOwner({ email: uniqueEmail("owner-1"), password: "OwnerPass111" });
    const store2 = await seedStoreWithOwner({ email: uniqueEmail("owner-2"), password: "OwnerPass222" });

    const member1 = await seedStoreMember({
      storeId: store1.storeId,
      email: sharedMemberEmail,
      password: "MemberPass111",
      role: "editor",
    });
    const member2 = await seedStoreMember({
      storeId: store2.storeId,
      email: sharedMemberEmail,
      password: "MemberPass222",
      role: "editor",
    });

    const owner1Cookie = cookiePair(await login(store1.email, store1.password, store1.slug), "store.session_token");
    const member1Cookie = cookiePair(await login(sharedMemberEmail, member1.password, store1.slug), "store.session_token");
    const member2Cookie = cookiePair(await login(sharedMemberEmail, member2.password, store2.slug), "store.session_token");

    expect(
      (await postJson("/auth/store/password/forgot", { email: sharedMemberEmail }, { "x-store-slug": store1.slug })).status,
    ).toBe(202);
    expect(
      (await postJson("/auth/store/password/forgot", { email: sharedMemberEmail }, { "x-store-slug": store2.slug })).status,
    ).toBe(202);
    const member2ResetToken = extractResetToken(findLastEmailTo(sharedMemberEmail)!.text);

    const verifM1Id = crypto.randomUUID();
    const verifM2Id = crypto.randomUUID();
    const verifMemberLegacySharedId = crypto.randomUUID();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(verifM1Id, `store:${store1.storeId}:email:${sharedMemberEmail}`, "vm1", now + 60_000, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(verifM2Id, `store:${store2.storeId}:email:${sharedMemberEmail}`, "vm2", now + 60_000, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(verifMemberLegacySharedId, `email:${sharedMemberEmail}`, "vm-legacy", now + 60_000, now, now),
    ]);

    const expelRes = await (await import("./helpers")).api(`/panel/members/${member1.memberId}`, {
      method: "DELETE",
      headers: {
        cookie: owner1Cookie,
        "x-store-slug": store1.slug,
        "x-client-ip": nextTestIp(),
      },
    });
    expect(expelRes.status).toBe(200);

    // Miembro 1 eliminado; Miembro 2 intacto
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_users WHERE id = ?").bind(member1.userId).first(),
    ).toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?").bind(verifM1Id).first(),
    ).toBeNull();
    expect((await getJson("/auth/store/session", { cookie: member1Cookie, "x-store-slug": store1.slug })).status).toBe(401);

    expect(
      await testEnv.DB.prepare("SELECT id FROM store_users WHERE id = ?").bind(member2.userId).first(),
    ).not.toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?").bind(verifM2Id).first(),
    ).not.toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?").bind(verifMemberLegacySharedId).first(),
    ).not.toBeNull();
    expect((await getJson("/auth/store/session", { cookie: member2Cookie, "x-store-slug": store2.slug })).status).toBe(200);
    expect((await login(sharedMemberEmail, member2.password, store2.slug)).status).toBe(200);
    expect(
      (
        await postJson(
          "/auth/store/password/reset",
          { token: member2ResetToken, password: "AfterExpelMember222" },
          { "x-store-slug": store2.slug },
        )
      ).status,
    ).toBe(204);
  });
});
