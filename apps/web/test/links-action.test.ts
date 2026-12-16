import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listPanelStoreLinks: vi.fn(),
  createPanelStoreLink: vi.fn(async () => ({})),
  updatePanelStoreLink: vi.fn(async () => ({})),
  deletePanelStoreLink: vi.fn(async () => undefined),
  reorderPanelStoreLinks: vi.fn(async () => ({ items: [], limit: 10 })),
  requirePanelContext: vi.fn(),
  panelActionError: vi.fn((error: unknown, message: string) => ({
    status: 400,
    formError: error instanceof Error ? error.message : message,
    fieldErrors: {},
  })),
  throwApiFailure: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", () => ({
  listPanelStoreLinks: mocks.listPanelStoreLinks,
  createPanelStoreLink: mocks.createPanelStoreLink,
  updatePanelStoreLink: mocks.updatePanelStoreLink,
  deletePanelStoreLink: mocks.deletePanelStoreLink,
  reorderPanelStoreLinks: mocks.reorderPanelStoreLinks,
}));

vi.mock("~/lib/panel.server", () => ({
  requirePanelContext: mocks.requirePanelContext,
  panelActionError: mocks.panelActionError,
  redirectTo: (url: string) => new Response(null, { status: 303, headers: { location: url } }),
}));

vi.mock("~/lib/runtime.server", () => ({
  throwApiFailure: mocks.throwApiFailure,
}));

import { action } from "../app/routes/panel-admin/links";

function formRequest(fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return new Request("https://luna.localhost/panel-admin/enlaces", {
    method: "POST",
    body: form,
  });
}

const context = {
  runtime: { requestId: "req-1", api: {} },
  slug: "luna",
  siteId: null,
  cookie: "session=abc",
  store: {},
};

const apiContext = {
  storeSlug: "luna",
  cookie: "session=abc",
  clientIp: undefined,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePanelContext.mockResolvedValue(context);
});

describe("action de /panel-admin/enlaces", () => {
  it("crea un enlace válido y redirige con flash", async () => {
    const response = (await action({
      request: formRequest({ intent: "create", label: " Catálogo ", url: " /catalogo " }),
      params: {},
      context: {},
    } as never)) as Response;

    expect(mocks.createPanelStoreLink).toHaveBeenCalledWith(context.runtime.api, apiContext, {
      label: "Catálogo",
      url: "/catalogo",
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("ok=link-created");
  });

  it("rechaza con 400 y sin llamar al API esquemas peligrosos", async () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "mailto:hola@example.com",
      "//evil.com",
      "sin-esquema",
    ]) {
      const result = (await action({
        request: formRequest({ intent: "create", label: "Malo", url }),
        params: {},
        context: {},
      } as never)) as { init?: { status?: number }; data?: { fieldErrors?: Record<string, string> } };
      expect(result.init?.status, url).toBe(400);
      expect(result.data?.fieldErrors?.url, url).toBeTruthy();
    }
    expect(mocks.createPanelStoreLink).not.toHaveBeenCalled();
  });

  it("rechaza label vacío o demasiado largo sin llamar al API", async () => {
    const empty = (await action({
      request: formRequest({ intent: "create", label: "   ", url: "/catalogo" }),
      params: {},
      context: {},
    } as never)) as { init?: { status?: number }; data?: { fieldErrors?: Record<string, string> } };
    expect(empty.init?.status).toBe(400);
    expect(empty.data?.fieldErrors?.label).toBeTruthy();

    const long = (await action({
      request: formRequest({ intent: "create", label: "x".repeat(41), url: "/catalogo" }),
      params: {},
      context: {},
    } as never)) as { init?: { status?: number } };
    expect(long.init?.status).toBe(400);
    expect(mocks.createPanelStoreLink).not.toHaveBeenCalled();
  });

  it("actualiza label y url validando el schema", async () => {
    const response = (await action({
      request: formRequest({
        intent: "update",
        linkId: "link-1",
        label: "Nuevo",
        url: "https://example.com",
      }),
      params: {},
      context: {},
    } as never)) as Response;

    expect(mocks.updatePanelStoreLink).toHaveBeenCalledWith(
      context.runtime.api,
      apiContext,
      "link-1",
      { label: "Nuevo", url: "https://example.com" },
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("ok=link-updated");

    const bad = (await action({
      request: formRequest({ intent: "update", linkId: "link-1", label: "X", url: "javascript:1" }),
      params: {},
      context: {},
    } as never)) as {
      init?: { status?: number };
      data?: { intent?: string; linkId?: string; fieldErrors?: Record<string, string> };
    };
    expect(bad.init?.status).toBe(400);
    expect(bad.data?.intent).toBe("update");
    expect(bad.data?.linkId).toBe("link-1");
    expect(bad.data?.fieldErrors?.url).toContain("El enlace debe empezar");
    expect(mocks.updatePanelStoreLink).toHaveBeenCalledTimes(1);
  });

  it("devuelve 400 (nunca 500) cuando el API responde LINK_LIMIT_REACHED al crear", async () => {
    mocks.createPanelStoreLink.mockRejectedValueOnce(
      Object.assign(new Error("No puedes tener más de 10 enlaces."), {
        status: 400,
        code: "VALIDATION_ERROR",
        reason: "LINK_LIMIT_REACHED",
      }),
    );

    const result = (await action({
      request: formRequest({ intent: "create", label: "Uno más", url: "/catalogo" }),
      params: {},
      context: {},
    } as never)) as {
      init?: { status?: number };
      data?: { intent?: string; formError?: string; fieldErrors?: Record<string, string> };
    };

    expect(result.init?.status).toBe(400);
    expect(result.data?.intent).toBe("create");
    expect(result.data?.formError).toContain("10 enlaces");
  });

  it("elimina solo con confirmación explícita", async () => {
    const noConfirm = (await action({
      request: formRequest({ intent: "delete", linkId: "link-1" }),
      params: {},
      context: {},
    } as never)) as { init?: { status?: number } };
    expect(noConfirm.init?.status).toBe(400);
    expect(mocks.deletePanelStoreLink).not.toHaveBeenCalled();

    const response = (await action({
      request: formRequest({ intent: "delete", linkId: "link-1", confirm: "eliminar" }),
      params: {},
      context: {},
    } as never)) as Response;
    expect(mocks.deletePanelStoreLink).toHaveBeenCalledWith(
      context.runtime.api,
      apiContext,
      "link-1",
    );
    expect(response.headers.get("location")).toContain("ok=link-deleted");
  });

  it("reordena subiendo/bajando un enlace y rechaza los extremos", async () => {
    mocks.listPanelStoreLinks.mockResolvedValue({
      items: [
        { id: "a", label: "A", url: "/a", sortOrder: 0 },
        { id: "b", label: "B", url: "/b", sortOrder: 1 },
        { id: "c", label: "C", url: "/c", sortOrder: 2 },
      ],
      limit: 10,
    });

    const response = (await action({
      request: formRequest({ intent: "reorder", linkId: "b", direction: "up" }),
      params: {},
      context: {},
    } as never)) as Response;
    expect(mocks.reorderPanelStoreLinks).toHaveBeenCalledWith(
      context.runtime.api,
      apiContext,
      { ids: ["b", "a", "c"] },
    );
    expect(response.headers.get("location")).toContain("ok=link-reordered");

    const edge = (await action({
      request: formRequest({ intent: "reorder", linkId: "a", direction: "up" }),
      params: {},
      context: {},
    } as never)) as { init?: { status?: number } };
    expect(edge.init?.status).toBe(400);
  });

  it("devuelve 400 en acciones desconocidas", async () => {
    const result = (await action({
      request: formRequest({ intent: "otra" }),
      params: {},
      context: {},
    } as never)) as { init?: { status?: number } };
    expect(result.init?.status).toBe(400);
  });
});
