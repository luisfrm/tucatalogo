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
  createPanelCategory: vi.fn(async () => ({})),
  deletePanelCategory: vi.fn(async () => undefined),
  listPanelCategories: vi.fn(),
  reorderPanelCategories: vi.fn(async () => undefined),
  updatePanelCategory: vi.fn(async () => ({})),
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    createPanelCategory: mocks.createPanelCategory,
    deletePanelCategory: mocks.deletePanelCategory,
    listPanelCategories: mocks.listPanelCategories,
    reorderPanelCategories: mocks.reorderPanelCategories,
    updatePanelCategory: mocks.updatePanelCategory,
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

import { shouldResetNewCategoryForm } from "../app/lib/panel-feedback";
import { action } from "../app/routes/panel-admin/categories";

const DATA_URL = "https://luna.localhost/panel-admin/categorias?siteId=luna";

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
  categoryId?: string;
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
  mocks.listPanelCategories.mockResolvedValue({
    items: [
      { id: "cat-a", name: "A", slug: "a", productCount: 0 },
      { id: "cat-b", name: "B", slug: "b", productCount: 0 },
    ],
  });
});

describe("action de /panel-admin/categorias con Request .data", () => {
  it("create devuelve ok con code category-created", async () => {
    const result = await action({
      request: formRequest({ intent: "create", name: "Sandalias", slug: "sandalias" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.createPanelCategory).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      { name: "Sandalias", slug: "sandalias" },
    );
    expect(result).not.toBeInstanceOf(Response);
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "create",
      code: "category-created",
    });
  });

  it("create inválido devuelve 400 con code y fieldErrors", async () => {
    const result = await action({
      request: formRequest({ intent: "create", name: "", slug: "mal slug" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(actionData(result)?.fieldErrors?.name).toBeTruthy();
    expect(actionData(result)?.fieldErrors?.slug).toBeTruthy();
    expect(mocks.createPanelCategory).not.toHaveBeenCalled();
  });

  it("update devuelve ok con code category-updated conservando categoryId", async () => {
    const result = await action({
      request: formRequest({
        intent: "update",
        categoryId: "cat-a",
        name: "Nueva",
        slug: "nueva",
      }),
      params: {},
      context: {},
    } as never);
    expect(mocks.updatePanelCategory).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      "cat-a",
      { name: "Nueva", slug: "nueva" },
    );
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "update",
      categoryId: "cat-a",
      code: "category-updated",
    });
  });

  it("delete exige confirmación y devuelve ok con code category-deleted", async () => {
    const noConfirm = await action({
      request: formRequest({ intent: "delete", categoryId: "cat-a" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(noConfirm)).toBe(400);
    expect(actionData(noConfirm)?.code).toBe("CONFIRM_REQUIRED");

    const ok = await action({
      request: formRequest({ intent: "delete", categoryId: "cat-a", confirm: "eliminar" }),
      params: {},
      context: {},
    } as never);
    expect(actionData(ok)).toMatchObject({
      ok: true,
      intent: "delete",
      categoryId: "cat-a",
      code: "category-deleted",
    });
  });

  it("reorder devuelve ok y rechaza extremos", async () => {
    const ok = await action({
      request: formRequest({ intent: "reorder", categoryId: "cat-b", direction: "up" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.reorderPanelCategories).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      { ids: ["cat-b", "cat-a"] },
    );
    expect(actionData(ok)).toMatchObject({
      ok: true,
      intent: "reorder",
      code: "category-reordered",
    });

    const edge = await action({
      request: formRequest({ intent: "reorder", categoryId: "cat-a", direction: "up" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(edge)).toBe(400);
    expect(actionData(edge)?.code).toBe("REORDER_EXTREME");
  });

  it("error del API devuelve code/reason estables (sin mensaje crudo)", async () => {
    mocks.createPanelCategory.mockRejectedValueOnce(
      new ApiClientError(409, "CONFLICT", "raw API text", "CATEGORY_SLUG_TAKEN"),
    );
    const result = await action({
      request: formRequest({ intent: "create", name: "Sandalias", slug: "sandalias" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(result)).toBe(409);
    expect(actionData(result)).toMatchObject({
      ok: false,
      code: "CONFLICT",
      reason: "CATEGORY_SLUG_TAKEN",
      status: 409,
    });
    expect(JSON.stringify(actionData(result))).not.toContain("raw API text");
  });

  it("solo el create exitoso activa el reset del formulario; update y fallos no", async () => {
    const created = await action({
      request: formRequest({ intent: "create", name: "Sandalias", slug: "sandalias" }),
      params: {},
      context: {},
    } as never);
    expect(shouldResetNewCategoryForm(actionData(created) as never)).toBe(true);

    const updated = await action({
      request: formRequest({
        intent: "update",
        categoryId: "cat-a",
        name: "Nueva",
        slug: "nueva",
      }),
      params: {},
      context: {},
    } as never);
    expect(shouldResetNewCategoryForm(actionData(updated) as never)).toBe(false);

    mocks.createPanelCategory.mockRejectedValueOnce(
      new ApiClientError(409, "CONFLICT", "raw API text", "CATEGORY_SLUG_TAKEN"),
    );
    const failed = await action({
      request: formRequest({ intent: "create", name: "Sandalias", slug: "sandalias" }),
      params: {},
      context: {},
    } as never);
    expect(shouldResetNewCategoryForm(actionData(failed) as never)).toBe(false);
  });

  it("intent desconocido devuelve UNKNOWN_INTENT", async () => {
    const result = await action({
      request: formRequest({ intent: "otra" }),
      params: {},
      context: {},
    } as never);
    expect(actionData(result)?.code).toBe("UNKNOWN_INTENT");
  });
});
