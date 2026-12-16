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
  getPanelProduct: vi.fn(),
  listPanelCategories: vi.fn(),
  updatePanelProduct: vi.fn(),
  setPanelProductStatus: vi.fn(),
  deletePanelProduct: vi.fn(),
  deletePanelProductImage: vi.fn(),
  reorderPanelProductImages: vi.fn(),
  updatePanelProductImage: vi.fn(),
  uploadPanelProductImage: vi.fn(),
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    getPanelProduct: mocks.getPanelProduct,
    listPanelCategories: mocks.listPanelCategories,
    updatePanelProduct: mocks.updatePanelProduct,
    setPanelProductStatus: mocks.setPanelProductStatus,
    deletePanelProduct: mocks.deletePanelProduct,
    deletePanelProductImage: mocks.deletePanelProductImage,
    reorderPanelProductImages: mocks.reorderPanelProductImages,
    updatePanelProductImage: mocks.updatePanelProductImage,
    uploadPanelProductImage: mocks.uploadPanelProductImage,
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

import { action } from "../app/routes/panel-admin/product-edit";

const DATA_URL =
  "https://luna.localhost/panel-admin/productos/prod-1.data?tab=imagenes&siteId=luna&_routes=panel-admin%2Fproductos%2F%24id";

function actionRequest(url: string, fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return new Request(url, { method: "POST", body: form });
}

function redirectResult(result: unknown): { status: number; location: string } {
  expect(result).toBeInstanceOf(Response);
  const response = result as Response;
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readStoreSession.mockResolvedValue({ data: { storeId: "store-1" } });
  mocks.getPanelStore.mockResolvedValue({ currency: "USD" });
  mocks.updatePanelProduct.mockResolvedValue({ id: "prod-1", isActive: true });
  mocks.setPanelProductStatus.mockResolvedValue({});
});

describe("action de /panel-admin/productos/:id con Request .data", () => {
  it("update redirige a la ficha canónica con ok=product-updated", async () => {
    const result = redirectResult(
      await action({
        request: actionRequest(DATA_URL, {
          intent: "update",
          name: "Sandalias rojas",
          slug: "sandalias-rojas",
          price: "49,90",
          categoryId: "",
          description: "",
          isActive: "true",
        }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );

    expect(mocks.updatePanelProduct).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "prod-1",
      {
        name: "Sandalias rojas",
        slug: "sandalias-rojas",
        description: null,
        priceMinor: 4990,
        categoryId: null,
      },
    );
    expect(result.status).toBe(303);
    expect(result.location).toBe(
      "/panel-admin/productos/prod-1?tab=imagenes&siteId=luna&ok=product-updated",
    );
    expect(result.location).not.toContain(".data");
    expect(result.location).not.toContain("_routes");
  });

  it("toggle-status redirige a la ficha canónica con ok=product-status", async () => {
    const result = redirectResult(
      await action({
        request: actionRequest(DATA_URL, { intent: "toggle-status", isActive: "false" }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );

    expect(mocks.setPanelProductStatus).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "prod-1",
      { isActive: false },
    );
    expect(result.status).toBe(303);
    expect(result.location).toBe(
      "/panel-admin/productos/prod-1?tab=imagenes&siteId=luna&ok=product-status",
    );
    expect(result.location).not.toContain(".data");
    expect(result.location).not.toContain("_routes");
  });
});
