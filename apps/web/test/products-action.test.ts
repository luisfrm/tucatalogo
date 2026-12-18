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
  listPanelProducts: vi.fn(),
  listPanelCategories: vi.fn(),
  setPanelProductStatus: vi.fn(),
  deletePanelProduct: vi.fn(),
  reorderPanelProducts: vi.fn(),
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    listPanelProducts: mocks.listPanelProducts,
    listPanelCategories: mocks.listPanelCategories,
    setPanelProductStatus: mocks.setPanelProductStatus,
    deletePanelProduct: mocks.deletePanelProduct,
    reorderPanelProducts: mocks.reorderPanelProducts,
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

import { action } from "../app/routes/panel-admin/products";

const DATA_URL = "https://luna.localhost/panel-admin/productos?q=zapatos&page=2&siteId=luna";

function formRequest(url: string, fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return actionRequest(url, { method: "POST", body: form });
}

function redirectResult(result: unknown): { status: number; location: string } {
  expect(result).toBeInstanceOf(Response);
  const response = result as Response;
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
  };
}

function actionData(result: unknown): Record<string, unknown> | undefined {
  return (result as { data?: Record<string, unknown> }).data;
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
  mocks.setPanelProductStatus.mockResolvedValue({});
  mocks.deletePanelProduct.mockResolvedValue(undefined);
  mocks.reorderPanelProducts.mockResolvedValue({});
  mocks.listPanelProducts.mockResolvedValue({
    items: [
      { id: "prod-a", name: "A", slug: "a", isActive: false, priceMinor: 100, currency: "USD", categoryId: null, images: [] },
      { id: "prod-b", name: "B", slug: "b", isActive: false, priceMinor: 100, currency: "USD", categoryId: null, images: [] },
    ],
    page: 1,
    pageSize: 20,
    total: 2,
    hasMore: false,
  });
  mocks.listPanelCategories.mockResolvedValue({ items: [] });
});

describe("action de /panel-admin/productos con Request .data", () => {
  it("toggle devuelve ok con code product-status sin redirect ni ?ok=", async () => {
    const result = await action({
      request: formRequest(DATA_URL, { intent: "toggle", productId: "prod-a", isActive: "true" }),
      params: {},
      context: {},
    } as never);

    expect(mocks.setPanelProductStatus).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "prod-a",
      { isActive: true },
    );
    expect(result).not.toBeInstanceOf(Response);
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "toggle",
      code: "product-status",
    });
  });

  it("delete redirige a la lista canónica sin .data ni _routes", async () => {
    const result = redirectResult(
      await action({
        request: formRequest(DATA_URL, {
          intent: "delete",
          productId: "prod-a",
          confirm: "eliminar",
        }),
        params: {},
        context: {},
      } as never),
    );

    expect(mocks.deletePanelProduct).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "prod-a",
    );
    expect(result.status).toBe(303);
    expect(result.location).toBe("/panel-admin/productos?ok=product-deleted&siteId=luna");
    expect(result.location).not.toContain(".data");
    expect(result.location).not.toContain("_routes");
  });

  it("reorder devuelve ok con code product-reordered sin redirect ni ?ok=", async () => {
    const result = await action({
      request: formRequest(DATA_URL, {
        intent: "reorder",
        productId: "prod-b",
        direction: "up",
      }),
      params: {},
      context: {},
    } as never);

    expect(mocks.reorderPanelProducts).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      { ids: ["prod-b", "prod-a"] },
    );
    expect(result).not.toBeInstanceOf(Response);
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "reorder",
      code: "product-reordered",
    });
  });
});
