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
  updatePanelStore: vi.fn(async () => ({})),
  deletePanelStore: vi.fn(),
  deleteStoreLogo: vi.fn(async () => ({})),
  reactivatePanelStore: vi.fn(async () => ({})),
  suspendPanelStore: vi.fn(async () => ({})),
  uploadStoreLogo: vi.fn(async () => ({ logoKey: "k", logoUrl: "https://cdn/logo.webp" })),
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    updatePanelStore: mocks.updatePanelStore,
    deletePanelStore: mocks.deletePanelStore,
    deleteStoreLogo: mocks.deleteStoreLogo,
    reactivatePanelStore: mocks.reactivatePanelStore,
    suspendPanelStore: mocks.suspendPanelStore,
    uploadStoreLogo: mocks.uploadStoreLogo,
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

import { action } from "../app/routes/panel-admin/settings";

const DATA_URL = "https://luna.localhost/panel-admin/settings?siteId=luna";

function saveRequest(extra: Record<string, string> = {}): Request {
  const form = new FormData();
  form.set("intent", "save-store");
  form.set("name", "Tienda QA");
  form.set("themeId", "rose");
  form.set("colorModeDefault", "dark");
  form.set("currency", "USD");
  form.set("whatsappNumber", "584141234567");
  form.set("whatsappMessageTemplate", "Hola {tienda}, quiero {producto}.");
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return actionRequest(DATA_URL, { method: "POST", body: form });
}

function fieldsRequest(fields: Record<string, string>): Request {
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
  fieldErrors?: Record<string, string>;
  logoUrl?: string;
}

function actionData(result: unknown): DataView | undefined {
  return (result as { data?: DataView }).data;
}

function actionStatus(result: unknown): number | undefined {
  return (result as { init?: { status?: number } }).init?.status;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readStoreSession.mockResolvedValue({ data: { storeId: "store-1" } });
  mocks.getPanelStore.mockResolvedValue({ currency: "USD" });
  mocks.deletePanelStore.mockResolvedValue(undefined);
});

describe("action de /panel-admin/settings con Request .data", () => {
  it("guarda sin enviar primaryColor y devuelve ok con code store-saved", async () => {
    const result = await action({ request: saveRequest(), params: {}, context: {} } as never);

    expect(mocks.updatePanelStore).toHaveBeenCalledTimes(1);
    const [, apiContext, payload] = mocks.updatePanelStore.mock.calls[0] as unknown[];
    expect(apiContext).toEqual({
      storeSlug: "luna",
      cookie: undefined,
      clientIp: undefined,
    });
    expect(payload).toEqual({
      name: "Tienda QA",
      themeId: "rose",
      colorModeDefault: "dark",
      currency: "USD",
      address: null,
      phone: null,
      bio: null,
      whatsappNumber: "584141234567",
      whatsappMessageTemplate: "Hola {tienda}, quiero {producto}.",
    });
    expect(payload).not.toHaveProperty("primaryColor");
    expect(result).not.toBeInstanceOf(Response);
    expect(actionData(result)).toMatchObject({ ok: true, intent: "save-store", code: "store-saved" });
  });

  it("envía dirección y teléfono al API y vaciarlos guarda null", async () => {
    await action({
      request: saveRequest({
        address: "Av. Álvaro Obregón 185, Col. Roma Norte, CDMX",
        phone: "+52 55 4820 9130",
      }),
      params: {},
      context: {},
    } as never);

    const [, , payload] = mocks.updatePanelStore.mock.calls[0] as unknown[];
    expect(payload).toMatchObject({
      address: "Av. Álvaro Obregón 185, Col. Roma Norte, CDMX",
      phone: "+52 55 4820 9130",
    });

    await action({
      request: saveRequest({ address: "   ", phone: "" }),
      params: {},
      context: {},
    } as never);

    const [, , cleared] = mocks.updatePanelStore.mock.calls[1] as unknown[];
    expect(cleared).toMatchObject({ address: null, phone: null });
  });

  it("devuelve 400 con code y fieldErrors si el teléfono no es válido", async () => {
    const result = await action({ request: saveRequest({ phone: "abc" }), params: {}, context: {} } as never);

    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(actionData(result)?.fieldErrors?.phone).toBeTruthy();
  });

  it("guarda la bio y vaciarla guarda null", async () => {
    await action({
      request: saveRequest({ bio: "  Zapatos hechos a mano en Bogotá.  " }),
      params: {},
      context: {},
    } as never);
    const [, , payload] = mocks.updatePanelStore.mock.calls[0] as unknown[];
    expect(payload).toMatchObject({ bio: "Zapatos hechos a mano en Bogotá." });

    await action({
      request: saveRequest({ bio: "   " }),
      params: {},
      context: {},
    } as never);
    const [, , cleared] = mocks.updatePanelStore.mock.calls[1] as unknown[];
    expect(cleared).toMatchObject({ bio: null });
  });

  it("rechaza con 400 una bio de más de 300 caracteres sin llamar al API", async () => {
    const result = await action({
      request: saveRequest({ bio: "a".repeat(301) }),
      params: {},
      context: {},
    } as never);

    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)?.fieldErrors?.bio).toBeTruthy();
  });

  it("ignora un primaryColor inyectado en el formulario", async () => {
    await action({
      request: saveRequest({ primaryColor: "#C09299" }),
      params: {},
      context: {},
    } as never);

    const [, , payload] = mocks.updatePanelStore.mock.calls[0] as unknown[];
    expect(payload).not.toHaveProperty("primaryColor");
  });

  it("devuelve 400 si la validación falla sin llamar al API", async () => {
    const request = fieldsRequest({
      intent: "save-store",
      name: "A",
      themeId: "rose",
      currency: "USD",
    });
    const result = await action({ request, params: {}, context: {} } as never);
    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)?.code).toBe("VALIDATION_ERROR");
  });

  it("traduce 5xx del API a fallo de infraestructura con code y log", async () => {
    mocks.updatePanelStore.mockRejectedValueOnce(new ApiClientError(503, "SERVICE_UNAVAILABLE", "raw message"));
    const result = await action({ request: saveRequest(), params: {}, context: {} } as never);
    expect(actionStatus(result)).toBe(503);
    expect(actionData(result)).toMatchObject({
      ok: false,
      code: "SERVICE_UNAVAILABLE",
      status: 503,
    });
  });

  it("suspende y reactiva devolviendo ok (sin redirect ni ?ok=)", async () => {
    const suspended = await action({
      request: fieldsRequest({ intent: "suspend", reason: "Vacaciones", confirm: "suspender" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.suspendPanelStore).toHaveBeenCalledWith(
      runtime.api,
      { storeSlug: "luna", cookie: undefined, clientIp: undefined },
      { reason: "Vacaciones" },
    );
    expect(actionData(suspended)).toMatchObject({ ok: true, intent: "suspend", code: "store-suspended" });

    const reactivated = await action({
      request: fieldsRequest({ intent: "reactivate" }),
      params: {},
      context: {},
    } as never);
    expect(actionData(reactivated)).toMatchObject({
      ok: true,
      intent: "reactivate",
      code: "store-reactivated",
    });
  });

  it("sube el logo (multipart) y devuelve code logo-updated; falta archivo → IMAGE_MISSING", async () => {
    const form = new FormData();
    form.set("intent", "upload-logo");
    form.set("logo", new File([Uint8Array.from([1, 2, 3])], "logo.webp", { type: "image/webp" }));
    const uploaded = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: form }),
      params: {},
      context: {},
    } as never);
    expect(actionData(uploaded)).toMatchObject({
      ok: true,
      intent: "upload-logo",
      code: "logo-updated",
      logoUrl: "https://cdn/logo.webp",
    });

    const missing = await action({
      request: fieldsRequest({ intent: "upload-logo" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(missing)).toBe(400);
    expect(actionData(missing)).toMatchObject({ ok: false, code: "IMAGE_MISSING" });
  });

  it("borra el logo con confirmación y devuelve code logo-deleted", async () => {
    const missing = await action({
      request: fieldsRequest({ intent: "delete-logo" }),
      params: {},
      context: {},
    } as never);
    expect(actionData(missing)?.code).toBe("CONFIRM_REQUIRED");

    const ok = await action({
      request: fieldsRequest({ intent: "delete-logo", confirm: "eliminar" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.deleteStoreLogo).toHaveBeenCalledTimes(1);
    expect(actionData(ok)).toMatchObject({ ok: true, code: "logo-deleted" });
  });

  it("delete-store redirige a /panel-admin/eliminada y mapea reason a fieldErrors sin mensaje crudo", async () => {
    mocks.deletePanelStore.mockRejectedValueOnce(
      new ApiClientError(403, "FORBIDDEN", "raw API text", "INVALID_PASSWORD"),
    );
    const failed = await action({
      request: fieldsRequest({
        intent: "delete-store",
        password: "mal",
        confirmSlug: "luna",
        confirm: "eliminar",
      }),
      params: {},
      context: {},
    } as never);
    expect(actionData(failed)).toMatchObject({ ok: false, code: "FORBIDDEN", reason: "INVALID_PASSWORD" });
    expect(actionData(failed)?.fieldErrors?.password).toBe("La contraseña no es correcta.");
    expect(JSON.stringify(actionData(failed))).not.toContain("raw API text");

    mocks.deletePanelStore.mockResolvedValueOnce(undefined);
    const redirect = (await action({
      request: fieldsRequest({
        intent: "delete-store",
        password: "buena",
        confirmSlug: "luna",
        confirm: "eliminar",
      }),
      params: {},
      context: {},
    } as never)) as Response;
    expect(redirect).toBeInstanceOf(Response);
    expect(redirect.status).toBe(303);
    expect(redirect.headers.get("location")).toBe("/panel-admin/eliminada?siteId=luna");
  });
});
