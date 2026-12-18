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

import { ApiClientError } from "@tucatalogo/api-client";
import { actionRequest } from "@tucatalogo/shared/testing";

import { action } from "../app/routes/panel-admin/product-edit";

const DATA_URL = "https://luna.localhost/panel-admin/productos/prod-1?tab=imagenes&siteId=luna";

function formRequest(url: string, fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return actionRequest(url, { method: "POST", body: form });
}

interface ActionDataView {
  ok?: boolean;
  intent?: string;
  code?: string;
  status?: number;
  reason?: string;
  fieldErrors?: Record<string, string>;
  data?: unknown;
  init?: { status?: number };
}

function actionResult(result: unknown): {
  status?: number;
  location: string | null;
  data: ActionDataView | undefined;
} {
  if (result instanceof Response) {
    return {
      status: result.status,
      location: result.headers.get("location"),
      data: undefined,
    };
  }
  const value = result as { data?: ActionDataView; init?: { status?: number } };
  return {
    status: value.init?.status,
    location: null,
    data: value.data,
  };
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
  mocks.updatePanelProduct.mockResolvedValue({ id: "prod-1", isActive: true });
  mocks.setPanelProductStatus.mockResolvedValue({ id: "prod-1", isActive: false });
  mocks.deletePanelProduct.mockResolvedValue(undefined);
  mocks.uploadPanelProductImage.mockResolvedValue({ id: "img-1" });
  mocks.deletePanelProductImage.mockResolvedValue(undefined);
  mocks.updatePanelProductImage.mockResolvedValue({ id: "img-1" });
  mocks.reorderPanelProductImages.mockResolvedValue({ id: "prod-1", images: [] });
  mocks.getPanelProduct.mockResolvedValue({
    id: "prod-1",
    images: [
      { id: "img-1", alt: "A" },
      { id: "img-2", alt: "B" },
    ],
  });
});

describe("action de /panel-admin/productos/:id con Request .data", () => {
  it("update devuelve ok con code product-updated (sin redirect ni ?ok=)", async () => {
    const result = actionResult(
      await action({
        request: formRequest(DATA_URL, {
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
    expect(result.location).toBeNull();
    expect(result.data).toMatchObject({
      ok: true,
      intent: "product-edit",
      code: "product-updated",
    });
  });

  it("update inválido devuelve {ok:false, code, fieldErrors} con 400", async () => {
    const result = actionResult(
      await action({
        request: formRequest(DATA_URL, {
          intent: "update",
          name: "",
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

    expect(mocks.updatePanelProduct).not.toHaveBeenCalled();
    expect(mocks.updatePanelProduct).not.toHaveBeenCalled();
    expect(result.status).toBe(400);
    expect(result.data).toMatchObject({
      ok: false,
      intent: "product-edit",
      code: "VALIDATION_ERROR",
    });
    expect(result.data?.fieldErrors?.name).toBeTruthy();
  });

  it("toggle-status devuelve ok con code product-status", async () => {
    const result = actionResult(
      await action({
        request: formRequest(DATA_URL, { intent: "toggle-status", isActive: "false" }),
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
    expect(result.location).toBeNull();
    expect(result.data).toMatchObject({ ok: true, intent: "toggle-status", code: "product-status" });
  });

  it("error del API devuelve fallo tipado con code/fieldErrors (4xx)", async () => {
    mocks.setPanelProductStatus.mockRejectedValueOnce(
      new ApiClientError(403, "FORBIDDEN", "No permitido", "STORE_SUSPENDED_BY_ADMIN"),
    );
    const result = actionResult(
      await action({
        request: formRequest(DATA_URL, { intent: "toggle-status", isActive: "false" }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );
    expect(result.status).toBe(403);
    expect(result.data).toMatchObject({
      ok: false,
      intent: "toggle-status",
      code: "FORBIDDEN",
      reason: "STORE_SUSPENDED_BY_ADMIN",
    });
    expect(result.data?.fieldErrors).toEqual({});
  });

  it("delete-product redirige a la lista canónica sin .data ni _routes", async () => {
    const result = actionResult(
      await action({
        request: formRequest(DATA_URL, { intent: "delete-product", confirm: "eliminar" }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );

    expect(mocks.deletePanelProduct).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "prod-1",
    );
    expect(result.status).toBe(303);
    expect(result.location).toBe("/panel-admin/productos?ok=product-deleted&siteId=luna");
    expect(result.location).not.toContain(".data");
    expect(result.location).not.toContain("_routes");
  });

  it("upload-image devuelve ok con code image-uploaded y valida el archivo", async () => {
    const form = new FormData();
    form.set("intent", "upload-image");
    form.set("alt", "Foto");
    form.set("full", new File([Uint8Array.from([1, 2, 3])], "full.webp", { type: "image/webp" }));
    form.set("thumb", new File([Uint8Array.from([4, 5])], "thumb.webp", { type: "image/webp" }));
    const result = actionResult(
      await action({
        request: actionRequest(DATA_URL, { method: "POST", body: form }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );
    expect(mocks.uploadPanelProductImage).toHaveBeenCalledTimes(1);
    expect(result.data).toMatchObject({ ok: true, intent: "upload-image", code: "image-uploaded" });

    const missing = actionResult(
      await action({
        request: formRequest(DATA_URL, { intent: "upload-image", alt: "Foto" }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );
    expect(missing.status).toBe(400);
    expect(missing.data).toMatchObject({ ok: false, code: "IMAGE_MISSING" });
  });

  it("upload-image reenvía al API el alt calculado que manda el panel", async () => {
    const form = new FormData();
    form.set("intent", "upload-image");
    form.set("alt", "Pantalón animal print 3");
    form.set("width", "1600");
    form.set("height", "1200");
    form.set("full", new File([Uint8Array.from([1, 2, 3])], "full.webp", { type: "image/webp" }));
    form.set("thumb", new File([Uint8Array.from([4, 5])], "thumb.webp", { type: "image/webp" }));
    await action({
      request: actionRequest(DATA_URL, { method: "POST", body: form }),
      params: { id: "prod-1" },
      context: {},
    } as never);

    const [, , productId, upload] = mocks.uploadPanelProductImage.mock.calls[0] as [
      unknown,
      unknown,
      string,
      FormData,
    ];
    expect(productId).toBe("prod-1");
    expect(upload.get("alt")).toBe("Pantalón animal print 3");
    expect(upload.get("width")).toBe("1600");
    expect(upload.get("height")).toBe("1200");
  });

  it("upload-image con alt vacío falla en 400 (contrato intacto), nunca 500 ni llama al API", async () => {
    const form = new FormData();
    form.set("intent", "upload-image");
    form.set("alt", "");
    form.set("full", new File([Uint8Array.from([1, 2, 3])], "full.webp", { type: "image/webp" }));
    form.set("thumb", new File([Uint8Array.from([4, 5])], "thumb.webp", { type: "image/webp" }));
    const result = actionResult(
      await action({
        request: actionRequest(DATA_URL, { method: "POST", body: form }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );
    expect(mocks.uploadPanelProductImage).not.toHaveBeenCalled();
    expect(result.status).toBe(400);
    expect(result.data).toMatchObject({ ok: false, intent: "upload-image", code: "VALIDATION_ERROR" });
  });

  it("update-image ya no existe en la web: responde UNKNOWN_INTENT sin llamar al API", async () => {
    const result = actionResult(
      await action({
        request: formRequest(DATA_URL, {
          intent: "update-image",
          imageId: "img-1",
          alt: "Nuevo texto",
        }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );
    expect(mocks.updatePanelProductImage).not.toHaveBeenCalled();
    expect(result.status).toBe(400);
    expect(result.data).toMatchObject({ ok: false, code: "UNKNOWN_INTENT" });
  });

  it("delete-image sin confirm no borra (CONFIRM_REQUIRED)", async () => {
    const result = actionResult(
      await action({
        request: formRequest(DATA_URL, { intent: "delete-image", imageId: "img-1" }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );
    expect(mocks.deletePanelProductImage).not.toHaveBeenCalled();
    expect(result.status).toBe(400);
    expect(result.data).toMatchObject({ ok: false, code: "CONFIRM_REQUIRED" });
  });

  it("delete-image y reorder-images devuelven ok sin redirect", async () => {
    const deleted = actionResult(
      await action({
        request: formRequest(DATA_URL, {
          intent: "delete-image",
          imageId: "img-1",
          confirm: "eliminar",
        }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );
    expect(mocks.deletePanelProductImage).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "prod-1",
      "img-1",
    );
    expect(deleted.data).toMatchObject({ ok: true, intent: "delete-image", code: "image-deleted" });

    const reordered = actionResult(
      await action({
        request: formRequest(DATA_URL, {
          intent: "reorder-images",
          imageId: "img-2",
          direction: "up",
        }),
        params: { id: "prod-1" },
        context: {},
      } as never),
    );
    expect(mocks.reorderPanelProductImages).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "prod-1",
      { ids: ["img-2", "img-1"] },
    );
    expect(reordered.data).toMatchObject({
      ok: true,
      intent: "reorder-images",
      code: "images-reordered",
    });
  });
});
