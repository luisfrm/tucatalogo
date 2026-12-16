import { ApiClientError } from "@tucatalogo/api-client";
import { actionRequest } from "@tucatalogo/shared/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMocks = vi.hoisted(() => ({
  initConsole: vi.fn(),
  loginConsole: vi.fn(),
  enableConsoleTwoFactor: vi.fn(),
  confirmConsoleTwoFactor: vi.fn(),
  disableConsoleTwoFactor: vi.fn(),
  verifyConsoleTwoFactor: vi.fn(),
  readConsoleSession: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, ...apiMocks };
});

vi.mock("../app/lib/api.server", () => ({
  getApi: () => ({}),
  apiContext: (request: Request) => ({
    cookie: request.headers.get("cookie") ?? undefined,
  }),
}));

import { action as initAction } from "../app/routes/init";
import { action as loginAction } from "../app/routes/login";
import { action as settingsAction } from "../app/routes/settings";
import { loader as storesLoader } from "../app/routes/stores-list";
import { action as twoFactorAction } from "../app/routes/two-factor";

type Action = (args: { request: Request }) => Promise<unknown>;

interface Unwrapped {
  status: number;
  headers: Headers;
  data: unknown;
  response: Response | null;
}

function post(entries: Record<string, string>, path = "/"): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(entries)) form.set(key, value);
  return actionRequest(`http://console.test${path}`, { method: "POST", body: form });
}

async function runAction(action: unknown, request: Request): Promise<Unwrapped> {
  return unwrap(await (action as Action)({ request }));
}

async function runLoader(loader: unknown, request: Request): Promise<Unwrapped> {
  try {
    return unwrap(await (loader as Action)({ request }));
  } catch (error) {
    if (error instanceof Response) return unwrap(error);
    throw error;
  }
}

function unwrap(result: unknown): Unwrapped {
  if (result instanceof Response) {
    return { status: result.status, headers: result.headers, data: null, response: result };
  }

  const candidate = result as { data?: unknown; init?: ResponseInit };
  return {
    status: candidate.init?.status ?? 200,
    headers: new Headers(candidate.init?.headers),
    data: candidate.data ?? null,
    response: null,
  };
}

const INIT_FORM = {
  name: "Admin QA",
  email: "admin@example.test",
  password: "ClaveLarga2026!",
  confirmPassword: "ClaveLarga2026!",
};

const LOGIN_FORM = {
  email: "admin@example.test",
  password: "ClaveLarga2026!",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("/init (optional 2FA)", () => {
  it("crea el admin y abre sesión directamente redirigiendo a /", async () => {
    apiMocks.initConsole.mockResolvedValue({
      data: {
        admin: {
          id: "admin-1",
          name: "Admin QA",
          email: "admin@example.test",
          twoFactorEnabled: false,
        },
      },
      setCookies: ["console.session_token=session; Path=/; HttpOnly; SameSite=Lax"],
    });

    const result = await runAction(initAction, post(INIT_FORM, "/init"));

    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("/");
    expect(
      result.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith("console.session_token=")),
    ).toBe(true);
  });
});

describe("/login", () => {
  it("sin 2FA activo abre sesión directamente hacia /", async () => {
    apiMocks.loginConsole.mockResolvedValue({
      admin: {
        id: "admin-1",
        name: "Admin QA",
        email: "admin@example.test",
        twoFactorEnabled: false,
      },
      twoFactorRequired: false,
      setCookies: ["console.session_token=session; Path=/; HttpOnly; SameSite=Lax"],
    });

    const result = await runAction(loginAction, post(LOGIN_FORM, "/login"));

    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("/");
    expect(
      result.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith("console.session_token=")),
    ).toBe(true);
  });

  it("con 2FA activo solo reenvía el challenge, nunca la sesión", async () => {
    apiMocks.loginConsole.mockResolvedValue({
      admin: null,
      twoFactorRequired: true,
      setCookies: [
        "console.two_factor=challenge; Path=/; HttpOnly; SameSite=Lax",
        "console.session_token=NO_DEBE_SALIR; Path=/; HttpOnly",
      ],
    });

    const result = await runAction(loginAction, post(LOGIN_FORM, "/login"));

    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("/2fa");
    const cookies = result.headers.getSetCookie();
    expect(cookies.some((cookie) => cookie.startsWith("console.two_factor="))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith("console.session_token="))).toBe(false);
  });
});

describe("/2fa", () => {
  it("verifica el código y relaya la cookie de sesión", async () => {
    apiMocks.verifyConsoleTwoFactor.mockResolvedValue({
      setCookies: ["console.session_token=session; Path=/; HttpOnly; SameSite=Lax"],
    });

    const result = await runAction(
      twoFactorAction,
      post({ type: "totp", code: "123456" }, "/2fa"),
    );

    expect(apiMocks.verifyConsoleTwoFactor).toHaveBeenCalledWith(
      expect.anything(),
      { code: "123456", type: "totp" },
      expect.anything(),
    );
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("/");
    expect(
      result.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith("console.session_token=")),
    ).toBe(true);
  });

  it("sin cookie de sesión no se puede abrir el listado de tiendas", async () => {
    apiMocks.readConsoleSession.mockRejectedValue(
      new ApiClientError(401, "UNAUTHORIZED", "Inicia sesión para continuar."),
    );

    const request = new Request("http://console.test/");
    const response = await runLoader(storesLoader, request);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login");
  });
});

describe("/configuracion (2FA opcional)", () => {
  beforeEach(() => {
    apiMocks.readConsoleSession.mockResolvedValue({
      data: {
        admin: {
          id: "admin-1",
          name: "Admin QA",
          email: "admin@example.test",
          twoFactorEnabled: false,
        },
        expiresAt: new Date().toISOString(),
      },
      setCookies: [],
    });
  });

  it("inicia configuración devolviendo secreto y URI sin emitir cookies", async () => {
    const setup = {
      totpUri:
        "otpauth://totp/TuCatalogo:admin%40example.test?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=TuCatalogo&algorithm=SHA1&digits=6&period=30",
      secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
      issuer: "TuCatalogo",
      account: "admin@example.test",
      backupCodes: ["code-1", "code-2"],
    };
    apiMocks.enableConsoleTwoFactor.mockResolvedValue(setup);

    const result = await runAction(
      settingsAction,
      post({ intent: "enable", password: LOGIN_FORM.password }, "/configuracion"),
    );

    expect(result.status).toBe(200);
    expect(result.headers.getSetCookie()).toEqual([]);
    expect(result.data).toMatchObject({ ok: true, intent: "enable", setup });
  });

  it("confirma código TOTP, relaya sesión rotada y redirige", async () => {
    apiMocks.confirmConsoleTwoFactor.mockResolvedValue({
      setCookies: ["console.session_token=rotated; Path=/; HttpOnly; SameSite=Lax"],
    });

    const result = await runAction(
      settingsAction,
      post({ intent: "confirm", code: "123456" }, "/configuracion"),
    );

    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("/configuracion?estado=2fa-activado");
    expect(result.headers.getSetCookie()[0]).toContain("rotated");
  });

  it("desactiva 2FA con contraseña y relaya sesión rotada", async () => {
    apiMocks.disableConsoleTwoFactor.mockResolvedValue({
      setCookies: ["console.session_token=rotated-off; Path=/; HttpOnly; SameSite=Lax"],
    });

    const result = await runAction(
      settingsAction,
      post({ intent: "disable", password: LOGIN_FORM.password }, "/configuracion"),
    );

    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("/configuracion?estado=2fa-desactivado");
    expect(result.headers.getSetCookie()[0]).toContain("rotated-off");
  });
});
