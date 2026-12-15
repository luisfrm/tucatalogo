import { describe, expect, it } from "vitest";

import type {
  ConsoleInitInput,
  ConsoleInitResponse,
  ConsoleLoginResponse,
  TwoFactorEnableResponse,
} from "@tucatalogo/types";

import { createApiClient, type ApiClient } from "../src/client";
import {
  ApiClientError,
  confirmConsoleTwoFactor,
  disableConsoleTwoFactor,
  enableConsoleTwoFactor,
  initConsole,
  loginConsole,
  verifyConsoleTwoFactor,
} from "../src/domain";

const CONTEXT = { cookie: "console.two_factor=challenge" };
const SESSION_CONTEXT = { cookie: "console.session_token=session-1" };

interface Captured {
  url: string;
  method: string;
  body: unknown;
}

interface StubSpec {
  status?: number;
  body?: unknown;
  setCookie?: string[];
}

function stubApi(specs: StubSpec[]): { api: ApiClient; calls: Captured[] } {
  const base = createApiClient({ API_INTERNAL_URL: "http://127.0.0.1:9797" });
  const calls: Captured[] = [];
  let index = 0;

  const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body,
    });

    const spec = specs[index] ?? { status: 500 };
    index += 1;

    const headers = new Headers({ "content-type": "application/json" });
    for (const cookie of spec.setCookie ?? []) headers.append("set-cookie", cookie);

    const hasBody = spec.body !== undefined && spec.status !== 204;
    return new Response(hasBody ? JSON.stringify(spec.body) : null, {
      status: spec.status ?? 200,
      headers,
    });
  }) as typeof fetch;

  return { api: { ...base, fetch: fetchStub }, calls };
}

describe("console auth (optional 2FA)", () => {
  it("initConsole devuelve el admin y las cookies de sesión", async () => {
    const response: ConsoleInitResponse = {
      admin: {
        id: "admin-1",
        name: "Admin",
        email: "admin@example.com",
        twoFactorEnabled: false,
      },
    };
    const { api, calls } = stubApi([
      {
        status: 201,
        body: response,
        setCookie: ["console.session_token=session-value; Path=/; HttpOnly; SameSite=Lax"],
      },
    ]);

    const input: ConsoleInitInput = {
      name: "Admin",
      email: "admin@example.com",
      password: "Contraseña123",
    };
    const result = await initConsole(api, input);

    expect(result.data).toEqual(response);
    expect(result.setCookies[0]).toContain("console.session_token=session-value");
    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/auth/console/init",
      method: "POST",
      body: input,
    });
  });

  it("loginConsole sin 2FA devuelve la sesión directamente", async () => {
    const response: ConsoleLoginResponse = {
      admin: {
        id: "admin-1",
        name: "Admin",
        email: "admin@example.com",
        twoFactorEnabled: false,
      },
      twoFactorRequired: false,
    };
    const { api, calls } = stubApi([
      {
        body: response,
        setCookie: ["console.session_token=session-value; Path=/; HttpOnly; SameSite=Lax"],
      },
    ]);

    const result = await loginConsole(api, {
      email: "admin@example.com",
      password: "Contraseña123",
    });

    expect(result).toMatchObject({
      admin: response.admin,
      twoFactorRequired: false,
    });
    expect(result.setCookies[0]).toContain("console.session_token=session-value");
    expect(calls[0]?.url).toBe("http://127.0.0.1:9797/auth/console/login");
  });

  it("loginConsole con 2FA activo reenvía solo la cookie del challenge", async () => {
    const response: ConsoleLoginResponse = {
      admin: null,
      twoFactorRequired: true,
    };
    const { api } = stubApi([
      {
        body: response,
        setCookie: ["console.two_factor=challenge-value; Path=/; HttpOnly; SameSite=Lax"],
      },
    ]);

    const result = await loginConsole(api, {
      email: "admin@example.com",
      password: "Contraseña123",
    });

    expect(result).toMatchObject({
      admin: null,
      twoFactorRequired: true,
    });
    expect(result.setCookies).toHaveLength(1);
    expect(result.setCookies[0]).toContain("console.two_factor=challenge-value");
  });

  it("enableConsoleTwoFactor envía contraseña y devuelve QR URI, secreto Base32 y backup codes", async () => {
    const response: TwoFactorEnableResponse = {
      totpUri:
        "otpauth://totp/TuCatalogo:admin%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=TuCatalogo&algorithm=SHA1&digits=6&period=30",
      secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
      issuer: "TuCatalogo",
      account: "admin@example.com",
      backupCodes: ["code-1", "code-2"],
    };
    const { api, calls } = stubApi([{ body: response }]);

    const result = await enableConsoleTwoFactor(
      api,
      { password: "Contraseña123" },
      SESSION_CONTEXT,
    );

    expect(result).toEqual(response);
    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/auth/console/2fa/enable",
      method: "POST",
      body: { password: "Contraseña123" },
    });
  });

  it("confirmConsoleTwoFactor y disableConsoleTwoFactor propagan cookies rotadas", async () => {
    const { api, calls } = stubApi([
      { status: 204, setCookie: ["console.session_token=rotated-1; Path=/; HttpOnly"] },
      { status: 204, setCookie: ["console.session_token=rotated-2; Path=/; HttpOnly"] },
    ]);

    const confirmed = await confirmConsoleTwoFactor(api, { code: "123456" }, SESSION_CONTEXT);
    expect(confirmed.setCookies[0]).toContain("rotated-1");
    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/auth/console/2fa/confirm",
      body: { code: "123456" },
    });

    const disabled = await disableConsoleTwoFactor(
      api,
      { password: "Contraseña123" },
      SESSION_CONTEXT,
    );
    expect(disabled.setCookies[0]).toContain("rotated-2");
    expect(calls[1]).toMatchObject({
      url: "http://127.0.0.1:9797/auth/console/2fa/disable",
      body: { password: "Contraseña123" },
    });
  });

  it("verifyConsoleTwoFactor verifica TOTP o backup code y devuelve la cookie de sesión", async () => {
    const { api, calls } = stubApi([
      {
        status: 204,
        setCookie: ["console.session_token=session-value; Path=/; HttpOnly; SameSite=Lax"],
      },
      { status: 204 },
    ]);

    const result = await verifyConsoleTwoFactor(
      api,
      { code: "123456", type: "totp" },
      CONTEXT,
    );

    expect(result.setCookies[0]).toContain("console.session_token=session-value");
    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/auth/console/2fa/verify",
      method: "POST",
      body: { code: "123456", type: "totp" },
    });

    await verifyConsoleTwoFactor(api, { code: "backup-code", type: "backup" }, CONTEXT);
    expect(calls[1]?.body).toEqual({ code: "backup-code", type: "backup" });
  });

  it("propaga el envelope de error con reason", async () => {
    const { api } = stubApi([
      {
        status: 401,
        body: {
          error: {
            code: "UNAUTHORIZED",
            message: "El código no es válido.",
            reason: "TWO_FACTOR_INVALID",
            requestId: "req-1",
          },
        },
      },
    ]);

    const error = await verifyConsoleTwoFactor(
      api,
      { code: "000000", type: "totp" },
      CONTEXT,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
      reason: "TWO_FACTOR_INVALID",
      requestId: "req-1",
    });
  });
});
