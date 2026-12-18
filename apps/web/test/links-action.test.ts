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
  listPanelStoreLinks: vi.fn(),
  createPanelStoreLink: vi.fn(async () => ({})),
  updatePanelStoreLink: vi.fn(async () => ({})),
  deletePanelStoreLink: vi.fn(async () => undefined),
  reorderPanelStoreLinks: vi.fn(async () => ({ items: [], limit: 10 })),
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    listPanelStoreLinks: mocks.listPanelStoreLinks,
    createPanelStoreLink: mocks.createPanelStoreLink,
    updatePanelStoreLink: mocks.updatePanelStoreLink,
    deletePanelStoreLink: mocks.deletePanelStoreLink,
    reorderPanelStoreLinks: mocks.reorderPanelStoreLinks,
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
  throwApiFailure: vi.fn(),
  fail: vi.fn(),
}));

import { ApiClientError } from "@tucatalogo/api-client";
import { actionRequest } from "@tucatalogo/shared/testing";

import { action, loader } from "../app/routes/panel-admin/links";

const DATA_URL = "https://luna.localhost/panel-admin/enlaces?siteId=luna";

function formRequest(fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return actionRequest(DATA_URL, { method: "POST", body: form });
}

interface DataView {
  ok?: boolean;
  intent?: string;
  code?: string;
  status?: number;
  reason?: string;
  linkId?: string;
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
  mocks.readStoreSession.mockResolvedValue({
    data: {
      user: { id: "u-1", name: "Dueña", email: "owner@example.test" },
      store: { id: "store-1", slug: "luna", name: "Luna", status: "active" },
      role: "owner",
      expiresAt: "2026-12-31T00:00:00.000Z",
    },
  });
  mocks.getPanelStore.mockResolvedValue({ currency: "USD" });
});

describe("action de /panel-admin/enlaces con Request .data", () => {
  it("create devuelve ok con code link-created sin redirect ni ?ok=", async () => {
    const result = await action({
      request: formRequest({ intent: "create", label: " Catálogo ", url: " /catalogo " }),
      params: {},
      context: {},
    } as never);

    expect(mocks.createPanelStoreLink).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      { label: "Catálogo", url: "/catalogo" },
    );
    expect(result).not.toBeInstanceOf(Response);
    expect(actionData(result)).toMatchObject({ ok: true, intent: "create", code: "link-created" });
  });

  it("rechaza con 400 y fieldErrors esquemas peligrosos sin llamar al API", async () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "mailto:hola@example.com",
      "//evil.com",
      "/\\evil.com",
      "sin-esquema",
    ]) {
      const result = await action({
        request: formRequest({ intent: "create", label: "Malo", url }),
        params: {},
        context: {},
      } as never);
      expect(actionStatus(result), url).toBe(400);
      expect(actionData(result)?.code).toBe("VALIDATION_ERROR");
      expect(actionData(result)?.fieldErrors?.url, url).toBeTruthy();
    }
    expect(mocks.createPanelStoreLink).not.toHaveBeenCalled();
  });

  it("rechaza label vacío o demasiado largo sin llamar al API", async () => {
    const empty = await action({
      request: formRequest({ intent: "create", label: "   ", url: "/catalogo" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(empty)).toBe(400);
    expect(actionData(empty)?.fieldErrors?.label).toBeTruthy();

    const long = await action({
      request: formRequest({ intent: "create", label: "x".repeat(41), url: "/catalogo" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(long)).toBe(400);
    expect(mocks.createPanelStoreLink).not.toHaveBeenCalled();
  });

  it("update devuelve ok con code link-updated y conserva linkId en errores", async () => {
    const result = await action({
      request: formRequest({
        intent: "update",
        linkId: "link-1",
        label: "Nuevo",
        url: "https://example.com",
      }),
      params: {},
      context: {},
    } as never);

    expect(mocks.updatePanelStoreLink).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "link-1",
      { label: "Nuevo", url: "https://example.com" },
    );
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "update",
      linkId: "link-1",
      code: "link-updated",
    });

    const bad = await action({
      request: formRequest({ intent: "update", linkId: "link-1", label: "X", url: "javascript:1" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(bad)).toBe(400);
    expect(actionData(bad)).toMatchObject({
      ok: false,
      intent: "update",
      linkId: "link-1",
      code: "VALIDATION_ERROR",
    });
    expect(actionData(bad)?.fieldErrors?.url).toBeTruthy();
    expect(mocks.updatePanelStoreLink).toHaveBeenCalledTimes(1);
  });

  it("LINK_LIMIT_REACHED devuelve 400 con code estable y reason (nunca 500)", async () => {
    mocks.createPanelStoreLink.mockRejectedValueOnce(
      new ApiClientError(400, "VALIDATION_ERROR", "raw limit message", "LINK_LIMIT_REACHED"),
    );
    const result = await action({
      request: formRequest({ intent: "create", label: "Uno más", url: "/catalogo" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)).toMatchObject({
      ok: false,
      intent: "create",
      code: "VALIDATION_ERROR",
      reason: "LINK_LIMIT_REACHED",
    });
    expect(JSON.stringify(actionData(result))).not.toContain("raw limit message");
  });

  it("delete exige confirmación y devuelve ok con code link-deleted", async () => {
    const noConfirm = await action({
      request: formRequest({ intent: "delete", linkId: "link-1" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(noConfirm)).toBe(400);
    expect(actionData(noConfirm)?.code).toBe("CONFIRM_REQUIRED");
    expect(mocks.deletePanelStoreLink).not.toHaveBeenCalled();

    const result = await action({
      request: formRequest({ intent: "delete", linkId: "link-1", confirm: "eliminar" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.deletePanelStoreLink).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "link-1",
    );
    expect(result).not.toBeInstanceOf(Response);
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "delete",
      linkId: "link-1",
      code: "link-deleted",
    });
  });

  it("reorder devuelve ok con code link-reordered y rechaza los extremos", async () => {
    mocks.listPanelStoreLinks.mockResolvedValue({
      items: [
        { id: "a", label: "A", url: "/a", sortOrder: 0 },
        { id: "b", label: "B", url: "/b", sortOrder: 1 },
        { id: "c", label: "C", url: "/c", sortOrder: 2 },
      ],
      limit: 10,
    });

    const response = await action({
      request: formRequest({ intent: "reorder", linkId: "b", direction: "up" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.reorderPanelStoreLinks).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      { ids: ["b", "a", "c"] },
    );
    expect(actionData(response)).toMatchObject({
      ok: true,
      intent: "reorder",
      code: "link-reordered",
    });

    const edge = await action({
      request: formRequest({ intent: "reorder", linkId: "a", direction: "up" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(edge)).toBe(400);
    expect(actionData(edge)?.code).toBe("REORDER_EXTREME");
  });

  it("devuelve 400 en acciones desconocidas", async () => {
    const result = await action({
      request: formRequest({ intent: "otra" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)?.code).toBe("UNKNOWN_INTENT");
  });

  it("acepta con intent=create la URL generada por cada preset", async () => {
    for (const [label, url] of [
      ["Catálogo", "/catalogo"],
      ["WhatsApp", "https://wa.me/584121234567"],
      ["Instagram", "https://instagram.com/mi.usuario"],
      ["Facebook", "https://facebook.com/mi.usuario"],
      ["TikTok", "https://www.tiktok.com/@mi.usuario"],
    ]) {
      mocks.createPanelStoreLink.mockClear();
      const result = await action({
        request: formRequest({ intent: "create", label, url }),
        params: {},
        context: {},
      } as never);
      expect(actionData(result), label).toMatchObject({
        ok: true,
        intent: "create",
        code: "link-created",
      });
      expect(mocks.createPanelStoreLink).toHaveBeenCalledWith(
        runtime.api,
        { storeSlug: "luna", cookie: undefined, clientIp: undefined },
        { label, url },
      );
    }
  });
});

describe("loader de /panel-admin/enlaces", () => {
  it("expone el whatsappNumber de la tienda para el preset de WhatsApp", async () => {
    mocks.getPanelStore.mockResolvedValueOnce({
      currency: "USD",
      whatsappNumber: "584121234567",
    });
    mocks.listPanelStoreLinks.mockResolvedValueOnce({ items: [], limit: 10 });

    const result = await loader({
      request: new Request(DATA_URL, { method: "GET" }),
      params: {},
      context: {},
    } as never);

    expect(result).toMatchObject({
      siteId: "luna",
      items: [],
      limit: 10,
      whatsappNumber: "584121234567",
    });
  });

  it("devuelve whatsappNumber null cuando la tienda no lo configuró", async () => {
    mocks.getPanelStore.mockResolvedValueOnce({ currency: "USD", whatsappNumber: null });
    mocks.listPanelStoreLinks.mockResolvedValueOnce({ items: [], limit: 10 });

    const result = await loader({
      request: new Request(DATA_URL, { method: "GET" }),
      params: {},
      context: {},
    } as never);

    expect(result).toMatchObject({ whatsappNumber: null });
  });
});
