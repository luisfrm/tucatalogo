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
  createPanelHero: vi.fn(async () => ({})),
  deletePanelHero: vi.fn(async () => undefined),
  listPanelHero: vi.fn(),
  reorderPanelHero: vi.fn(async () => ({})),
  replacePanelHeroImages: vi.fn(async () => ({})),
  updatePanelHero: vi.fn(async () => ({})),
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    createPanelHero: mocks.createPanelHero,
    deletePanelHero: mocks.deletePanelHero,
    listPanelHero: mocks.listPanelHero,
    reorderPanelHero: mocks.reorderPanelHero,
    replacePanelHeroImages: mocks.replacePanelHeroImages,
    updatePanelHero: mocks.updatePanelHero,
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

import { actionRequest } from "@tucatalogo/shared/testing";

import { action } from "../app/routes/panel-admin/hero";

const DATA_URL = "https://luna.localhost/panel-admin/hero?siteId=luna";

function fieldsRequest(fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return actionRequest(DATA_URL, { method: "POST", body: form });
}

function webp(name: string): File {
  return new File([Uint8Array.from([1, 2, 3])], name, { type: "image/webp" });
}

function heroForm(extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.set("desktop", webp("desktop.webp"));
  form.set("mobile", webp("mobile.webp"));
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return form;
}

interface DataView {
  ok?: boolean;
  intent?: string;
  code?: string;
  status?: number;
  reason?: string;
  slideId?: string;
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
  mocks.listPanelHero.mockResolvedValue({
    items: [
      { id: "slide-a", isActive: true },
      { id: "slide-b", isActive: true },
    ],
  });
});

describe("action de /panel-admin/hero con Request .data", () => {
  it("create-hero multipart devuelve ok con code hero-created", async () => {
    const form = heroForm({ intent: "create-hero", title: "Colección", isActive: "true" });
    const result = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: form }),
      params: {},
      context: {},
    } as never);
    expect(mocks.createPanelHero).toHaveBeenCalledTimes(1);
    expect(result).not.toBeInstanceOf(Response);
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "create-hero",
      code: "hero-created",
    });
  });

  it("create-hero valida imágenes y CTA con codes estables", async () => {
    const missing = await action({
      request: fieldsRequest({ intent: "create-hero", title: "Sin imágenes" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(missing)).toBe(400);
    expect(actionData(missing)?.code).toBe("IMAGE_MISSING");

    const ctaForm = heroForm({ intent: "create-hero", ctaLabel: "Ver" });
    const cta = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: ctaForm }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(cta)).toBe(400);
    expect(actionData(cta)?.code).toBe("HERO_CTA_INCOMPLETE");
    expect(actionData(cta)?.fieldErrors?.ctaUrl).toBeTruthy();
  });

  it("update-hero devuelve ok con code hero-updated", async () => {
    const result = await action({
      request: fieldsRequest({
        intent: "update-hero",
        slideId: "slide-a",
        title: "Nuevo",
        isActive: "true",
      }),
      params: {},
      context: {},
    } as never);
    expect(mocks.updatePanelHero).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "slide-a",
      { title: "Nuevo", subtitle: null, ctaLabel: null, ctaUrl: null, isActive: true },
    );
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "update-hero",
      slideId: "slide-a",
      code: "hero-updated",
    });
  });

  it("toggle-hero devuelve ok sin redirect ni ?ok=", async () => {
    const result = await action({
      request: fieldsRequest({ intent: "toggle-hero", slideId: "slide-a", isActive: "false" }),
      params: {},
      context: {},
    } as never);
    expect(actionData(result)).toMatchObject({ ok: true, intent: "toggle-hero", code: "hero-updated" });
  });

  it("delete-hero exige confirmación y devuelve ok con code hero-deleted", async () => {
    const noConfirm = await action({
      request: fieldsRequest({ intent: "delete-hero", slideId: "slide-a" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(noConfirm)).toBe(400);
    expect(actionData(noConfirm)?.code).toBe("CONFIRM_REQUIRED");

    const ok = await action({
      request: fieldsRequest({
        intent: "delete-hero",
        slideId: "slide-a",
        confirm: "eliminar",
      }),
      params: {},
      context: {},
    } as never);
    expect(actionData(ok)).toMatchObject({
      ok: true,
      intent: "delete-hero",
      slideId: "slide-a",
      code: "hero-deleted",
    });
  });

  it("reorder-hero devuelve ok y rechaza extremos", async () => {
    const ok = await action({
      request: fieldsRequest({ intent: "reorder-hero", slideId: "slide-b", direction: "up" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.reorderPanelHero).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      { ids: ["slide-b", "slide-a"] },
    );
    expect(actionData(ok)).toMatchObject({
      ok: true,
      intent: "reorder-hero",
      code: "hero-reordered",
    });

    const edge = await action({
      request: fieldsRequest({ intent: "reorder-hero", slideId: "slide-a", direction: "up" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(edge)).toBe(400);
    expect(actionData(edge)?.code).toBe("REORDER_EXTREME");
  });

  it("replace-hero-images devuelve ok con code hero-images-updated", async () => {
    const form = heroForm({ intent: "replace-hero-images", slideId: "slide-a" });
    const ok = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: form }),
      params: {},
      context: {},
    } as never);
    expect(mocks.replacePanelHeroImages).toHaveBeenCalledTimes(1);
    expect(actionData(ok)).toMatchObject({
      ok: true,
      intent: "replace-hero-images",
      slideId: "slide-a",
      code: "hero-images-updated",
    });

    const missing = await action({
      request: fieldsRequest({ intent: "replace-hero-images", slideId: "slide-a" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(missing)).toBe(400);
    expect(actionData(missing)?.code).toBe("IMAGE_MISSING");
  });
});
