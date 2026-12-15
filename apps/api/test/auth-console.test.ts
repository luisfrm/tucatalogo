import { describe, expect, it } from "vitest";

import { hashIp } from "../src/libs/crypto";
import { findLastEmailTo } from "../src/libs/email";
import { testEnv } from "./env";
import {
  cookiePair,
  extractResetToken,
  getJson,
  hasCookie,
  hasLiveCookie,
  nextTestIp,
  postJson,
  setCookies,
  totp,
  totpSecretFromUri,
  uniqueEmail,
  type ApiErrorBody,
} from "./helpers";

const PASSWORD = "AdminContraseña1";

async function resetConsoleState(): Promise<void> {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM admin_two_factor"),
    testEnv.DB.prepare("DELETE FROM admin_sessions"),
    testEnv.DB.prepare("DELETE FROM admin_accounts"),
    testEnv.DB.prepare("DELETE FROM admin_verifications"),
    testEnv.DB.prepare("DELETE FROM admin_users"),
    testEnv.DB.prepare("DELETE FROM audit_log"),
    testEnv.DB.prepare("DELETE FROM rate_limit_counter"),
  ]);
}

interface InitResult {
  email: string;
  sessionCookie: string;
}

/** Creates the single admin with optional 2FA disabled by default. */
async function initAdmin(email = uniqueEmail("admin")): Promise<InitResult> {
  const response = await postJson("/auth/console/init", {
    name: "Admin",
    email,
    password: PASSWORD,
  });
  expect(response.status).toBe(201);
  expect(hasLiveCookie(response, "console.session_token")).toBe(true);

  const body = (await response.json()) as {
    admin: { id: string; email: string; twoFactorEnabled: boolean };
  };
  expect(body.admin.email).toBe(email);
  expect(body.admin.twoFactorEnabled).toBe(false);

  return {
    email,
    sessionCookie: cookiePair(response, "console.session_token"),
  };
}

interface EnabledTwoFactorResult {
  sessionCookie: string;
  secret: string;
  totpUri: string;
  backupCodes: string[];
}

/** Enables and confirms 2FA from an authenticated console session. */
async function enableAndConfirmTwoFactor(
  sessionCookie: string,
  password = PASSWORD,
): Promise<EnabledTwoFactorResult> {
  const enable = await postJson(
    "/auth/console/2fa/enable",
    { password },
    { cookie: sessionCookie },
  );
  expect(enable.status).toBe(200);
  const setup = (await enable.json()) as {
    totpUri: string;
    secret: string;
    issuer: string;
    account: string;
    backupCodes: string[];
  };

  expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);
  expect(setup.backupCodes).toHaveLength(10);

  const confirm = await postJson(
    "/auth/console/2fa/confirm",
    { code: await totp(setup.secret) },
    { cookie: sessionCookie },
  );
  expect(confirm.status).toBe(204);

  return {
    sessionCookie: cookiePair(confirm, "console.session_token"),
    secret: setup.secret,
    totpUri: setup.totpUri,
    backupCodes: setup.backupCodes,
  };
}

async function loginConsole(email: string, password: string) {
  return postJson("/auth/console/login", { email, password });
}

describe("POST /auth/console/init", () => {
  it("informa si el alta está disponible y es one-time", async () => {
    await resetConsoleState();
    const before = await getJson("/auth/console/init-status");
    expect(await before.json()).toEqual({ available: true });

    await initAdmin();

    const after = await getJson("/auth/console/init-status");
    expect(await after.json()).toEqual({ available: false });

    const second = await postJson("/auth/console/init", {
      name: "Otro",
      email: uniqueEmail("otro"),
      password: PASSWORD,
    });
    expect(second.status).toBe(410);
    expect((await second.json()) as ApiErrorBody).toMatchObject({
      error: { code: "GONE", reason: "INIT_CONSUMED" },
    });
  });

  it("limita el alta por IP (5/h) y no crea admins al agotarse", async () => {
    await resetConsoleState();
    const ip = nextTestIp();
    const bucket = `consoleInitByIp:${await hashIp(
      testEnv.BETTER_AUTH_SECRET_CONSOLE!,
      ip,
    )}`;
    const now = Date.now();
    await testEnv.DB.prepare(
      "INSERT INTO rate_limit_counter (bucket, count, window_started_at, expires_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(bucket, 5, now, now + 60_000, now)
      .run();

    const blocked = await postJson(
      "/auth/console/init",
      { name: "Admin", email: uniqueEmail("admin"), password: PASSWORD },
      { "x-client-ip": ip },
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();

    const total = await testEnv.DB.prepare("SELECT COUNT(*) AS total FROM admin_users").first<{
      total: number;
    }>();
    expect(total?.total).toBe(0);
  });

  it("crea el admin con 2FA desactivado por defecto, abre sesión y audita sin PII", async () => {
    await resetConsoleState();
    const { email, sessionCookie } = await initAdmin();

    const admin = await testEnv.DB.prepare(
      "SELECT two_factor_enabled, email_verified FROM admin_users WHERE email = ?",
    )
      .bind(email)
      .first<{ two_factor_enabled: number; email_verified: number }>();
    expect(admin).toMatchObject({ two_factor_enabled: 0, email_verified: 1 });

    expect((await getJson("/console/stores", { cookie: sessionCookie })).status).toBe(200);

    const session = await getJson("/auth/console/session", { cookie: sessionCookie });
    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({
      admin: { email, twoFactorEnabled: false },
    });

    const audit = await testEnv.DB.prepare(
      "SELECT actor_type, action, metadata FROM audit_log WHERE action = 'admin.init'",
    ).first<{ actor_type: string; action: string; metadata: string | null }>();
    expect(audit).toMatchObject({ actor_type: "admin", action: "admin.init" });
    expect(audit?.metadata ?? "").not.toContain(email);
  });
});

describe("2FA opcional del console desde configuración", () => {
  it("exige sesión para habilitar, confirmar o desactivar 2FA", async () => {
    await resetConsoleState();
    await initAdmin();

    expect((await postJson("/auth/console/2fa/enable", { password: PASSWORD })).status).toBe(401);
    expect((await postJson("/auth/console/2fa/confirm", { code: "123456" })).status).toBe(401);
    expect((await postJson("/auth/console/2fa/disable", { password: PASSWORD })).status).toBe(401);
  });

  it("genera secreto Base32 estándar de 32 caracteres y URI compatible con Microsoft Authenticator", async () => {
    await resetConsoleState();
    const { email, sessionCookie } = await initAdmin();

    const wrongPass = await postJson(
      "/auth/console/2fa/enable",
      { password: "MalaContraseña1" },
      { cookie: sessionCookie },
    );
    expect(wrongPass.status).toBe(401);
    expect((await wrongPass.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "INVALID_PASSWORD" },
    });

    const enable = await postJson(
      "/auth/console/2fa/enable",
      { password: PASSWORD },
      { cookie: sessionCookie },
    );
    expect(enable.status).toBe(200);
    const body = (await enable.json()) as {
      totpUri: string;
      secret: string;
      issuer: string;
      account: string;
      backupCodes: string[];
    };

    expect(body.issuer).toBe("TuCatalogo");
    expect(body.account).toBe(email);
    expect(body.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(totpSecretFromUri(body.totpUri)).toBe(body.secret);
    expect(body.totpUri).toBe(
      `otpauth://totp/TuCatalogo:${encodeURIComponent(email)}?secret=${body.secret}&issuer=TuCatalogo&algorithm=SHA1&digits=6&period=30`,
    );
    expect(body.totpUri).not.toContain("+");
    expect(body.backupCodes).toHaveLength(10);

    // Before confirmation, 2FA is still disabled and login does not require it.
    const adminRow = await testEnv.DB.prepare(
      "SELECT two_factor_enabled FROM admin_users WHERE email = ?",
    )
      .bind(email)
      .first<{ two_factor_enabled: number }>();
    expect(adminRow?.two_factor_enabled).toBe(0);

    const tfRow = await testEnv.DB.prepare("SELECT verified FROM admin_two_factor").first<{
      verified: number;
    }>();
    expect(tfRow?.verified).toBe(0);
  });

  it("no activa 2FA si el código de confirmación es incorrecto, y lo activa al verificar", async () => {
    await resetConsoleState();
    const { email, sessionCookie } = await initAdmin();

    // Confirm without calling enable first → 400 TWO_FACTOR_SETUP_REQUIRED.
    const noSetup = await postJson(
      "/auth/console/2fa/confirm",
      { code: "123456" },
      { cookie: sessionCookie },
    );
    expect(noSetup.status).toBe(400);
    expect((await noSetup.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "TWO_FACTOR_SETUP_REQUIRED" },
    });

    const enable = await postJson(
      "/auth/console/2fa/enable",
      { password: PASSWORD },
      { cookie: sessionCookie },
    );
    const { secret } = (await enable.json()) as { secret: string };

    const wrongConfirm = await postJson(
      "/auth/console/2fa/confirm",
      { code: "000000" },
      { cookie: sessionCookie },
    );
    expect(wrongConfirm.status).toBe(401);
    expect((await wrongConfirm.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "TWO_FACTOR_INVALID" },
    });

    // Still disabled after failed confirmation.
    const beforeConfirm = await getJson("/auth/console/session", { cookie: sessionCookie });
    expect(await beforeConfirm.json()).toMatchObject({
      admin: { email, twoFactorEnabled: false },
    });

    const confirm = await postJson(
      "/auth/console/2fa/confirm",
      { code: await totp(secret) },
      { cookie: sessionCookie },
    );
    expect(confirm.status).toBe(204);
    const rotatedCookie = cookiePair(confirm, "console.session_token");

    const afterConfirm = await getJson("/auth/console/session", { cookie: rotatedCookie });
    expect(afterConfirm.status).toBe(200);
    expect(await afterConfirm.json()).toMatchObject({
      admin: { email, twoFactorEnabled: true },
    });

    // Cannot re-enable when already active.
    const reEnable = await postJson(
      "/auth/console/2fa/enable",
      { password: PASSWORD },
      { cookie: rotatedCookie },
    );
    expect(reEnable.status).toBe(409);
    expect((await reEnable.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "TWO_FACTOR_ALREADY_ENABLED" },
    });

    const audit = await testEnv.DB.prepare(
      "SELECT action FROM audit_log WHERE action = 'admin.2fa_enabled'",
    ).first<{ action: string }>();
    expect(audit?.action).toBe("admin.2fa_enabled");
  });

  it("permite desactivar 2FA con contraseña y volver a entrar solo con contraseña", async () => {
    await resetConsoleState();
    const { email, sessionCookie } = await initAdmin();
    const enabled = await enableAndConfirmTwoFactor(sessionCookie);

    const wrongDisable = await postJson(
      "/auth/console/2fa/disable",
      { password: "MalaContraseña1" },
      { cookie: enabled.sessionCookie },
    );
    expect(wrongDisable.status).toBe(401);
    expect((await wrongDisable.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "INVALID_PASSWORD" },
    });

    const disabled = await postJson(
      "/auth/console/2fa/disable",
      { password: PASSWORD },
      { cookie: enabled.sessionCookie },
    );
    expect(disabled.status).toBe(204);
    const rotatedCookie = cookiePair(disabled, "console.session_token");

    const session = await getJson("/auth/console/session", { cookie: rotatedCookie });
    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({
      admin: { email, twoFactorEnabled: false },
    });

    const tfCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM admin_two_factor",
    ).first<{ total: number }>();
    expect(tfCount?.total).toBe(0);

    // Subsequent login works without 2FA.
    const login = await loginConsole(email, PASSWORD);
    expect(login.status).toBe(200);
    expect(hasLiveCookie(login, "console.session_token")).toBe(true);
    expect(await login.json()).toMatchObject({
      twoFactorRequired: false,
      admin: { email, twoFactorEnabled: false },
    });

    const audit = await testEnv.DB.prepare(
      "SELECT action FROM audit_log WHERE action = 'admin.2fa_disabled'",
    ).first<{ action: string }>();
    expect(audit?.action).toBe("admin.2fa_disabled");
  });

  it("M1: cuando el 2FA está activo exige código tras la contraseña y acepta backup codes una vez", async () => {
    await resetConsoleState();
    const { email, sessionCookie } = await initAdmin();
    const { backupCodes } = await enableAndConfirmTwoFactor(sessionCookie);

    const challenge = await loginConsole(email, PASSWORD);
    expect(challenge.status).toBe(200);
    expect(await challenge.json()).toEqual({ admin: null, twoFactorRequired: true });
    expect(hasLiveCookie(challenge, "console.session_token")).toBe(false);

    const challengeCookie = cookiePair(challenge, "console.two_factor");
    const backupCode = backupCodes[0]!;

    const verified = await postJson(
      "/auth/console/2fa/verify",
      { code: backupCode, type: "backup" },
      { cookie: challengeCookie },
    );
    expect(verified.status).toBe(204);
    const verifiedSession = cookiePair(verified, "console.session_token");
    expect((await getJson("/console/stores", { cookie: verifiedSession })).status).toBe(200);

    // Backup code cannot be reused.
    const reuseChallenge = await loginConsole(email, PASSWORD);
    const reuseCookie = cookiePair(reuseChallenge, "console.two_factor");
    const reuse = await postJson(
      "/auth/console/2fa/verify",
      { code: backupCode, type: "backup" },
      { cookie: reuseCookie },
    );
    expect(reuse.status).toBe(401);
  });

  it("rechaza una sesión si two_factor_enabled y admin_two_factor.verified no coinciden", async () => {
    await resetConsoleState();
    const { sessionCookie } = await initAdmin();
    const { sessionCookie: activeCookie } = await enableAndConfirmTwoFactor(sessionCookie);

    await testEnv.DB.prepare("UPDATE admin_two_factor SET verified = 0").run();
    const blocked = await getJson("/console/stores", { cookie: activeCookie });
    expect(blocked.status).toBe(403);
    expect((await blocked.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "TWO_FACTOR_REQUIRED" },
    });

    await testEnv.DB.prepare("UPDATE admin_two_factor SET verified = 1").run();
    expect((await getJson("/console/stores", { cookie: activeCookie })).status).toBe(200);
  });
});

describe("login de console", () => {
  it("rechaza credenciales incorrectas con el mismo mensaje", async () => {
    await resetConsoleState();
    const { email } = await initAdmin();

    const wrong = await loginConsole(email, "OtraContraseña9");
    expect(wrong.status).toBe(401);
    expect((await wrong.json()) as ApiErrorBody).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
    });
    expect(hasCookie(wrong, "console.session_token")).toBe(false);

    const unknown = await loginConsole(uniqueEmail("nadie"), PASSWORD);
    expect(unknown.status).toBe(401);
    expect((await unknown.json()) as ApiErrorBody).toMatchObject({
      error: { reason: "INVALID_CREDENTIALS" },
    });
  });

  it("permite login directo sin 2FA y limpia cualquier enrolamiento pendiente sin verificar", async () => {
    await resetConsoleState();
    const { email, sessionCookie } = await initAdmin();

    // Start 2FA enable without confirming.
    const enable = await postJson(
      "/auth/console/2fa/enable",
      { password: PASSWORD },
      { cookie: sessionCookie },
    );
    expect(enable.status).toBe(200);

    const response = await loginConsole(email, PASSWORD);
    expect(response.status).toBe(200);
    expect(hasLiveCookie(response, "console.session_token")).toBe(true);
    expect(await response.json()).toMatchObject({
      twoFactorRequired: false,
      admin: { email, twoFactorEnabled: false },
    });

    const tfCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM admin_two_factor",
    ).first<{ total: number }>();
    expect(tfCount?.total).toBe(0);
  });

  it("limita los intentos de login por IP y email", async () => {
    await resetConsoleState();
    const { email } = await initAdmin();
    const ip = nextTestIp();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await postJson(
        "/auth/console/login",
        { email, password: "MalaContraseña1" },
        { "x-client-ip": ip },
      );
      expect(response.status).toBe(401);
    }

    const blocked = await postJson(
      "/auth/console/login",
      { email, password: "MalaContraseña1" },
      { "x-client-ip": ip },
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("no acepta la cookie de tienda en el reino console", async () => {
    await resetConsoleState();
    const response = await getJson("/auth/console/session", {
      cookie: "store.session_token=falso",
    });
    expect(response.status).toBe(401);
  });

  it("cierra sesión e invalida la fila en D1", async () => {
    await resetConsoleState();
    const { sessionCookie } = await initAdmin();

    const logout = await postJson("/auth/console/logout", {}, { cookie: sessionCookie });
    expect(logout.status).toBe(204);
    expect(setCookies(logout).length).toBeGreaterThan(0);

    expect((await getJson("/auth/console/session", { cookie: sessionCookie })).status).toBe(401);

    const sessions = await testEnv.DB.prepare("SELECT COUNT(*) AS total FROM admin_sessions").first<{
      total: number;
    }>();
    expect(sessions?.total).toBe(0);
  });
});

describe("auditoría de login del console (B5)", () => {
  it("registra admin.login y admin.login_failed con ip_hash y sin credenciales", async () => {
    await resetConsoleState();
    const { email, sessionCookie } = await initAdmin();
    const { secret } = await enableAndConfirmTwoFactor(sessionCookie);

    const failed = await postJson(
      "/auth/console/login",
      { email, password: "MalaContraseña2" },
      { "x-client-ip": "203.0.113.77" },
    );
    expect(failed.status).toBe(401);

    const failedRow = await testEnv.DB.prepare(
      "SELECT actor_type, actor_id, action, metadata, ip_hash FROM audit_log WHERE action = 'admin.login_failed'",
    ).first<{
      actor_type: string;
      actor_id: string | null;
      metadata: string | null;
      ip_hash: string | null;
    }>();
    expect(failedRow).toBeTruthy();
    expect(failedRow?.actor_type).toBe("admin");
    expect(failedRow?.ip_hash).toBeTruthy();
    expect(failedRow?.metadata).toContain('"stage":"password"');
    expect(failedRow?.metadata ?? "").not.toContain(email);
    expect(failedRow?.metadata ?? "").not.toContain("MalaContraseña2");

    const challenge = await loginConsole(email, PASSWORD);
    const challengeCookie = cookiePair(challenge, "console.two_factor");
    const verified = await postJson(
      "/auth/console/2fa/verify",
      { code: await totp(secret) },
      { cookie: challengeCookie },
    );
    expect(verified.status).toBe(204);

    const loginRow = await testEnv.DB.prepare(
      "SELECT actor_id, action, metadata, ip_hash FROM audit_log WHERE action = 'admin.login'",
    ).first<{ actor_id: string | null; metadata: string | null; ip_hash: string | null }>();
    expect(loginRow).toBeTruthy();
    expect(loginRow?.actor_id).toBeTruthy();
    expect(loginRow?.ip_hash).toBeTruthy();
    expect(loginRow?.metadata).toContain('"stage":"2fa"');
    expect(loginRow?.metadata ?? "").not.toContain(email);
  });
});

describe("recuperación de contraseña del console", () => {
  it("responde igual exista o no el email", async () => {
    await resetConsoleState();
    const { email } = await initAdmin();

    const known = await postJson("/auth/console/password/forgot", { email });
    expect(known.status).toBe(202);
    const unknown = await postJson("/auth/console/password/forgot", {
      email: uniqueEmail("nadie"),
    });
    expect(unknown.status).toBe(202);
    expect(await unknown.json()).toEqual({ ok: true });

    const message = findLastEmailTo(email);
    expect(message?.text).toContain("http://localhost:5175/reset-password?token=");
  });

  it("cambia la contraseña sin saltar el 2FA cuando está activo", async () => {
    await resetConsoleState();
    const { email, sessionCookie } = await initAdmin();
    const { sessionCookie: activeCookie, secret } = await enableAndConfirmTwoFactor(sessionCookie);

    expect((await postJson("/auth/console/password/forgot", { email })).status).toBe(202);
    const token = extractResetToken(findLastEmailTo(email)!.text);

    const reset = await postJson("/auth/console/password/reset", {
      token,
      password: "NuevaAdminPass2",
    });
    expect(reset.status).toBe(204);

    // Previous sessions are revoked.
    expect((await getJson("/auth/console/session", { cookie: activeCookie })).status).toBe(401);

    // New password still requires 2FA challenge.
    const challenge = await loginConsole(email, "NuevaAdminPass2");
    expect(challenge.status).toBe(200);
    expect((await challenge.json()) as { twoFactorRequired: boolean }).toMatchObject({
      twoFactorRequired: true,
    });
    expect(hasLiveCookie(challenge, "console.session_token")).toBe(false);

    const challengeCookie = cookiePair(challenge, "console.two_factor");
    const verified = await postJson(
      "/auth/console/2fa/verify",
      { code: await totp(secret) },
      { cookie: challengeCookie },
    );
    expect(verified.status).toBe(204);
    expect(
      (await getJson("/console/stores", { cookie: cookiePair(verified, "console.session_token") }))
        .status,
    ).toBe(200);

    expect((await loginConsole(email, PASSWORD)).status).toBe(401);
  });

  it("rechaza un token de reset inválido y limita los intentos por IP (B4)", async () => {
    await resetConsoleState();
    await initAdmin();
    const ip = nextTestIp();

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await postJson(
        "/auth/console/password/reset",
        { token: `inventado-${attempt}`, password: "OtraClave123" },
        { "x-client-ip": ip },
      );
      expect(response.status).toBe(400);
      expect((await response.json()) as ApiErrorBody).toMatchObject({
        error: { code: "VALIDATION_ERROR" },
      });
    }

    const blocked = await postJson(
      "/auth/console/password/reset",
      { token: "inventado-final", password: "OtraClave123" },
      { "x-client-ip": ip },
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });
});
