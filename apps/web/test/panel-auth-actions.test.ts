import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = {
  requestId: "req-1",
  api: { id: "api-client" },
  environment: "local",
  appDomain: "tucatalogo.live",
  isProduction: false,
  allowSiteId: true,
  noindex: true,
  secure: false,
};

const mocks = vi.hoisted(() => ({
  loginStore: vi.fn(),
  logoutStore: vi.fn(),
  forgotStorePassword: vi.fn(),
  resetStorePassword: vi.fn(),
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return actual;
});

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    loginStore: mocks.loginStore,
    logoutStore: mocks.logoutStore,
    forgotStorePassword: mocks.forgotStorePassword,
    resetStorePassword: mocks.resetStorePassword,
    readStoreSession: mocks.readStoreSession,
    getPanelStore: mocks.getPanelStore,
  };
});

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: () => runtime,
  resolveStoreRequest: () => ({
    slug: "luna",
    siteId: "luna",
    surface: "panel-admin",
    runtime,
  }),
  resolveStoreQuery: () => ({ slug: "luna", siteId: "luna", runtime }),
  throwApiFailure: vi.fn(),
  fail: vi.fn(),
}));

import { ApiClientError } from "@tucatalogo/api-client";
import { actionRequest } from "@tucatalogo/shared/testing";

import { action as loginAction } from "../app/routes/panel-admin/login";
import { action as logoutAction } from "../app/routes/panel-admin/logout";
import { action as colorModeAction } from "../app/routes/color-mode";
import { action as modeAction } from "../app/routes/panel-admin/mode";
import { action as forgotAction } from "../app/routes/panel-admin/recuperar";
import { action as resetAction } from "../app/routes/panel-admin/reset-password";

function formRequest(url: string, fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return actionRequest(url, { method: "POST", body: form });
}

interface DataView {
  ok?: boolean;
  intent?: string;
  code?: string;
  reason?: string;
  status?: number;
  values?: { email?: string };
  fieldErrors?: Record<string, string>;
}

function actionData(result: unknown): DataView | undefined {
  return (result as { data?: DataView }).data;
}

function actionStatus(result: unknown): number | undefined {
  return (result as { init?: { status?: number } }).init?.status;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.logoutStore.mockResolvedValue({ setCookies: ["store.session_token=; Max-Age=0; Path=/"] });
});

describe("actions de auth del panel con Request .data", () => {
  it("login válido redirige canónico con cookies y sin .data/_routes", async () => {
    mocks.loginStore.mockResolvedValue({
      data: { user: {}, store: {}, expiresAt: "" },
      setCookies: ["store.session_token=abc; Path=/; HttpOnly"],
    });
    const request = formRequest(
      "https://luna.localhost/panel-admin/login?siteId=luna&redirectTo=%2Fpanel-admin%2Fproductos",
      { email: "owner@example.test", password: "Password123" },
    );
    const response = (await loginAction({ request, params: {}, context: {} } as never)) as Response;

    expect(response).toBeInstanceOf(Response);
    expect(response.status).toBe(303);
    const location = response.headers.get("location") ?? "";
    expect(location).toBe("/panel-admin/productos");
    expect(location).not.toContain(".data");
    expect(location).not.toContain("_routes");
    expect(response.headers.get("set-cookie")).toContain("store.session_token=abc");
  });

  it("login con credenciales inválidas devuelve code/reason sin mensaje crudo", async () => {
    mocks.loginStore.mockRejectedValueOnce(
      new ApiClientError(401, "UNAUTHORIZED", "raw API credential text", "INVALID_CREDENTIALS"),
    );
    const request = formRequest(
      "https://luna.localhost/panel-admin/login?siteId=luna",
      { email: "owner@example.test", password: "mala" },
    );
    const result = await loginAction({ request, params: {}, context: {} } as never);

    expect(actionStatus(result)).toBe(401);
    expect(actionData(result)).toMatchObject({
      ok: false,
      intent: "login",
      code: "UNAUTHORIZED",
      reason: "INVALID_CREDENTIALS",
      values: { email: "owner@example.test" },
    });
    expect(JSON.stringify(actionData(result))).not.toContain("raw API credential text");
  });

  it("login de editor/reader redirige al panel con cookies; expulsado (403 STORE_MISMATCH) falla sin cookies", async () => {
    for (const role of ["editor", "reader"] as const) {
      mocks.loginStore.mockResolvedValueOnce({
        data: {
          user: { id: `u-${role}`, name: role, email: `${role}@example.test` },
          store: { id: "store-1", slug: "luna", name: "Luna", status: "active" },
          role,
          expiresAt: "2026-12-31T00:00:00.000Z",
        },
        setCookies: [`store.session_token=${role}; Path=/; HttpOnly`],
      });
      const request = formRequest(
        "https://luna.localhost/panel-admin/login?siteId=luna",
        { email: `${role}@example.test`, password: "Password123" },
      );
      const response = (await loginAction({ request, params: {}, context: {} } as never)) as Response;
      expect(response).toBeInstanceOf(Response);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/panel-admin?siteId=luna");
      expect(response.headers.get("set-cookie")).toContain(`store.session_token=${role}`);
    }

    mocks.loginStore.mockRejectedValueOnce(
      new ApiClientError(403, "FORBIDDEN", "raw mismatch", "STORE_MISMATCH"),
    );
    const expelled = await loginAction({
      request: formRequest("https://luna.localhost/panel-admin/login?siteId=luna", {
        email: "expelled@example.test",
        password: "Password123",
      }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(expelled)).toBe(403);
    expect(actionData(expelled)).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
      reason: "STORE_MISMATCH",
    });
  });

  it("login con datos inválidos devuelve 400 con fieldErrors", async () => {
    const request = formRequest(
      "https://luna.localhost/panel-admin/login?siteId=luna",
      { email: "no-es-email", password: "" },
    );
    const result = await loginAction({ request, params: {}, context: {} } as never);
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(actionData(result)?.fieldErrors?.email).toBeTruthy();
    expect(mocks.loginStore).not.toHaveBeenCalled();
  });

  it("logout redirige al login canónico conservando Set-Cookie", async () => {
    const request = formRequest(
      "https://luna.localhost/panel-admin/logout?siteId=luna",
      {},
    );
    const response = (await logoutAction({ request, params: {}, context: {} } as never)) as Response;

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/panel-admin/login?siteId=luna");
    expect(response.headers.get("location")).not.toContain(".data");
    expect(response.headers.get("set-cookie")).toContain("store.session_token=");
  });

  it("mode redirige canónico y escribe la cookie del panel", async () => {
    const request = formRequest(
      "https://luna.localhost/panel-admin/mode?siteId=luna",
      { color_mode: "dark", redirectTo: "/panel-admin/productos?siteId=luna" },
    );
    const response = (await modeAction({ request, params: {}, context: {} } as never)) as Response;

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/panel-admin/productos?siteId=luna");
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("panel_color_mode=dark");
    expect(cookie).not.toMatch(/(?:^|,\s*)color_mode=/);
  });

  it("color-mode del storefront escribe solo color_mode y no la cookie del panel", async () => {
    const request = formRequest("https://luna.localhost/color-mode?siteId=luna", {
      color_mode: "dark",
      redirectTo: "/catalogo",
    });
    const response = (await colorModeAction({
      request,
      params: {},
      context: {},
    } as never)) as Response;

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/catalogo");
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("color_mode=dark");
    expect(cookie).not.toContain("panel_color_mode");
  });

  it("reset-password devuelve fieldErrors y redirige canónico al login", async () => {
    const mismatch = await resetAction({
      request: formRequest(
        "https://luna.localhost/panel-admin/reset-password?siteId=luna",
        { token: "tok", password: "Password123", passwordConfirmation: "Otra12345" },
      ),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(mismatch)).toBe(400);
    expect(actionData(mismatch)).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(actionData(mismatch)?.fieldErrors?.passwordConfirmation).toBeTruthy();

    mocks.resetStorePassword.mockRejectedValueOnce(
      new ApiClientError(400, "VALIDATION_ERROR", "raw reset message"),
    );
    const invalid = await resetAction({
      request: formRequest(
        "https://luna.localhost/panel-admin/reset-password?siteId=luna",
        { token: "tok", password: "Password123", passwordConfirmation: "Password123" },
      ),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(invalid)).toBe(400);
    expect(actionData(invalid)).toMatchObject({ ok: false, code: "RESET_LINK_INVALID" });
    expect(JSON.stringify(actionData(invalid))).not.toContain("raw reset message");

    mocks.resetStorePassword.mockResolvedValueOnce(undefined);
    const ok = (await resetAction({
      request: formRequest(
        "https://luna.localhost/panel-admin/reset-password?siteId=luna",
        { token: "tok", password: "Password123", passwordConfirmation: "Password123" },
      ),
      params: {},
      context: {},
    } as never)) as Response;
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe("/panel-admin/login?ok=password-reset&siteId=luna");
    expect(ok.headers.get("location")).not.toContain(".data");
    expect(mocks.resetStorePassword).toHaveBeenLastCalledWith(
      expect.anything(),
      { token: "tok", password: "Password123" },
      expect.objectContaining({ storeSlug: "luna" }),
    );
  });

  it("recuperar devuelve fieldErrors, ok genérico y fallo 503 tipado", async () => {
    const invalid = await forgotAction({
      request: formRequest(
        "https://luna.localhost/panel-admin/recuperar?siteId=luna",
        { email: "mal" },
      ),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(invalid)).toBe(400);
    expect(actionData(invalid)?.code).toBe("VALIDATION_ERROR");
    expect(actionData(invalid)?.fieldErrors?.email).toBeTruthy();

    mocks.forgotStorePassword.mockResolvedValueOnce(undefined);
    const ok = await forgotAction({
      request: formRequest(
        "https://luna.localhost/panel-admin/recuperar?siteId=luna",
        { email: "owner@example.test" },
      ),
      params: {},
      context: {},
    } as never);
    expect(actionData(ok)).toMatchObject({ ok: true, code: "forgot-sent" });
    expect(mocks.forgotStorePassword).toHaveBeenLastCalledWith(
      expect.anything(),
      { email: "owner@example.test" },
      expect.objectContaining({ storeSlug: "luna" }),
    );

    mocks.forgotStorePassword.mockRejectedValueOnce(
      new ApiClientError(503, "SERVICE_UNAVAILABLE", "raw forgot message"),
    );
    const failed = await forgotAction({
      request: formRequest(
        "https://luna.localhost/panel-admin/recuperar?siteId=luna",
        { email: "owner@example.test" },
      ),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(failed)).toBe(503);
    expect(actionData(failed)).toMatchObject({ ok: false, code: "SERVICE_UNAVAILABLE" });
  });
});
