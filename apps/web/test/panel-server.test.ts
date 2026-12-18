import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = {
  requestId: "req-1",
  api: { id: "api-client" } as never,
  environment: "local" as const,
  appDomain: "tucatalogo.live",
  isProduction: false,
  allowSiteId: true,
  noindex: true,
  secure: false,
};

const mocks = vi.hoisted(() => ({
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
  throwApiFailure: vi.fn((_runtime: unknown, _error: unknown, event: string) => {
    throw new Error(`throwApiFailure:${event}`);
  }),
  fail: vi.fn((_requestId: string, status: number, message: string, event: string) => {
    throw new Error(`fail:${status}:${event}:${message}`);
  }),
}));

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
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
  throwApiFailure: mocks.throwApiFailure,
  fail: mocks.fail,
}));

import { ApiClientError } from "@tucatalogo/api-client";

import {
  handlePanelLoaderError,
  loginRedirect,
  panelLoginTarget,
  redirectTo,
  redirectWithCookies,
  requirePanelContext,
  requirePanelPermission,
} from "../app/lib/panel.server";

function thrownRedirect(fn: () => unknown): Response {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(Response);
    return error as Response;
  }
  throw new Error("Se esperaba un redirect");
}

async function thrownAsync(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
  } catch (error) {
    return error;
  }
  throw new Error("Expected function to throw");
}

const panelStoreFixture = {
  id: "store-1",
  slug: "luna",
  name: "Luna",
  status: "active" as const,
  suspendedBy: null,
  suspendedReason: null,
  suspendedAt: null,
  themeId: "rose",
  address: null,
  phone: null,
  bio: null,
  colorModeDefault: "light" as const,
  currency: "USD" as const,
  whatsappNumber: null,
  whatsappMessageTemplate: null,
  logoKey: null,
  logoUrl: null,
  faviconKey: null,
  faviconUrl: null,
  appleTouchIconKey: null,
  appleTouchIconUrl: null,
  plan: "free",
  owner: { id: "u-1", email: "owner@example.test", name: "Dueña" },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function sessionFor(role?: string) {
  return {
    data: {
      user: { id: "u-1", name: "Usuario", email: "user@example.test" },
      store: { id: "store-1", slug: "luna", name: "Luna", status: "active" },
      ...(role !== undefined ? { role } : {}),
      expiresAt: "2026-12-31T00:00:00.000Z",
    },
    setCookies: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("loginRedirect", () => {
  it("no arrastra .data ni _routes en el redirectTo", () => {
    const request = new Request(
      "https://luna.localhost/panel-admin/productos.data?q=zapatos&page=2&siteId=luna&_routes=panel-admin%2Fproductos",
    );
    const response = thrownRedirect(() => loginRedirect(request, "luna"));
    const location = response.headers.get("location") ?? "";

    expect(location).not.toContain(".data");
    expect(location).not.toContain("_routes");

    const parsed = new URL(location, "https://luna.localhost");
    expect(parsed.pathname).toBe("/panel-admin/login");
    expect(parsed.searchParams.get("redirectTo")).toBe(
      "/panel-admin/productos?q=zapatos&page=2&siteId=luna",
    );
    expect(parsed.searchParams.get("siteId")).toBe("luna");
  });
});

describe("helpers de redirect del panel", () => {
  it("panelLoginTarget rechaza destinos externos y normaliza data requests", () => {
    expect(panelLoginTarget("https://evil.example", "luna")).toBe("/panel-admin?siteId=luna");
    expect(panelLoginTarget("//evil.example", "luna")).toBe("/panel-admin?siteId=luna");
    expect(panelLoginTarget("/panel-admin/productos.data?_routes=x&siteId=luna", "luna")).toBe(
      "/panel-admin/productos?siteId=luna",
    );
  });

  it("redirectTo responde 303 con Location canónico", () => {
    const response = redirectTo("/panel-admin/productos?ok=product-status");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/panel-admin/productos?ok=product-status");
  });

  it("redirectWithCookies conserva las cookies del API", () => {
    const response = redirectWithCookies("/panel-admin/login", ["sid=; Max-Age=0; Path=/"]);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/panel-admin/login");
    expect(response.headers.get("set-cookie")).toContain("sid=");
  });
});

describe("requirePanelContext y permisos por rol", () => {
  it("carga panelStore para owner y editor y expone context.role", async () => {
    for (const role of ["owner", "editor"] as const) {
      vi.clearAllMocks();
      mocks.readStoreSession.mockResolvedValueOnce(sessionFor(role));
      mocks.getPanelStore.mockResolvedValueOnce(panelStoreFixture);

      const context = await requirePanelContext(
        new Request("https://luna.localhost/panel-admin/productos?siteId=luna"),
      );

      expect(mocks.getPanelStore).toHaveBeenCalledTimes(1);
      expect(context.role).toBe(role);
      expect(context.panelStore).toEqual(panelStoreFixture);
      expect(context.store).toMatchObject({ id: "store-1", slug: "luna", name: "Luna" });
    }
  });

  it("para reader expone role=reader, deriva store de session.store y nunca llama getPanelStore", async () => {
    mocks.readStoreSession.mockResolvedValueOnce(sessionFor("reader"));

    const context = await requirePanelContext(
      new Request("https://luna.localhost/panel-admin/productos?siteId=luna"),
    );

    expect(mocks.getPanelStore).not.toHaveBeenCalled();
    expect(context.role).toBe("reader");
    expect(context.panelStore).toBeNull();
    expect(context.store).toEqual({
      id: "store-1",
      slug: "luna",
      name: "Luna",
      status: "active",
      logoUrl: null,
      suspendedBy: null,
      suspendedReason: null,
    });
  });

  it("redirige a login en 401 o 403 STORE_MISMATCH (miembro expulsado) sin exponer datos", async () => {
    for (const error of [
      new ApiClientError(401, "UNAUTHORIZED", "expired"),
      new ApiClientError(403, "FORBIDDEN", "not a member", "STORE_MISMATCH"),
    ]) {
      mocks.readStoreSession.mockRejectedValueOnce(error);
      const thrown = await thrownAsync(() =>
        requirePanelContext(new Request("https://luna.localhost/panel-admin/productos?siteId=luna")),
      );
      expect(thrown).toBeInstanceOf(Response);
      const response = thrown as Response;
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toContain("/panel-admin/login");
      expect(mocks.getPanelStore).not.toHaveBeenCalled();
    }
  });

  it("falla con 500 cuando session.role falta o es inválido (sin fallback silencioso)", async () => {
    for (const badSession of [sessionFor(undefined), sessionFor("superadmin")]) {
      mocks.readStoreSession.mockResolvedValueOnce(badSession);
      const thrown = await thrownAsync(() =>
        requirePanelContext(new Request("https://luna.localhost/panel-admin?siteId=luna")),
      );
      expect(thrown).toBeInstanceOf(Error);
      expect((thrown as Error).message).toContain("fail:500:panel.invalid_session_role");
      expect(mocks.getPanelStore).not.toHaveBeenCalled();
    }
  });

  it("requirePanelPermission lanza 403 ROLE_FORBIDDEN cuando el rol no tiene permiso", () => {
    const context = {
      runtime,
      slug: "luna",
      siteId: "luna",
      session: sessionFor("reader").data as never,
      role: "reader" as const,
      panelStore: null,
      store: {
        id: "store-1",
        slug: "luna",
        name: "Luna",
        status: "active" as const,
        logoUrl: null,
        suspendedBy: null,
        suspendedReason: null,
      },
      cookie: undefined,
    };

    expect(() => requirePanelPermission(context, "products", "read")).not.toThrow();

    try {
      requirePanelPermission(context, "settings", "read");
      throw new Error("Expected 403");
    } catch (thrown) {
      const payload = thrown as { data?: Record<string, unknown>; init?: { status?: number } };
      expect(payload.init?.status).toBe(403);
      expect(payload.data).toMatchObject({
        code: "FORBIDDEN",
        reason: "ROLE_FORBIDDEN",
        requestId: "req-1",
      });
    }
  });

  it("handlePanelLoaderError redirige en 401/STORE_MISMATCH, lanza 403 en ROLE_FORBIDDEN y delega 5xx", async () => {
    const request = new Request("https://luna.localhost/panel-admin/miembros?siteId=luna");
    const context = {
      runtime,
      slug: "luna",
      siteId: "luna",
      session: sessionFor("owner").data as never,
      role: "owner" as const,
      panelStore: panelStoreFixture,
      store: panelStoreFixture,
      cookie: undefined,
    };

    const mismatch = await thrownAsync(async () =>
      handlePanelLoaderError(
        request,
        context,
        new ApiClientError(403, "FORBIDDEN", "expelled", "STORE_MISMATCH"),
        "panel.members_failed",
      ),
    );
    expect(mismatch).toBeInstanceOf(Response);
    expect((mismatch as Response).headers.get("location")).toContain("/panel-admin/login");

    const forbidden = await thrownAsync(async () =>
      handlePanelLoaderError(
        request,
        context,
        new ApiClientError(403, "FORBIDDEN", "no perm", "ROLE_FORBIDDEN"),
        "panel.members_failed",
      ),
    );
    expect((forbidden as { init?: { status?: number } }).init?.status).toBe(403);

    const infra = await thrownAsync(async () =>
      handlePanelLoaderError(
        request,
        context,
        new ApiClientError(503, "SERVICE_UNAVAILABLE", "down"),
        "panel.members_failed",
      ),
    );
    expect((infra as Error).message).toBe("throwApiFailure:panel.members_failed");
  });
});
