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
  uploadStoreLogo: vi.fn(async () => ({
    logoKey: "k",
    logoUrl: "https://cdn/logo.webp",
    faviconKey: "f",
    faviconUrl: "https://cdn/favicon-32.png",
    appleTouchIconKey: "t",
    appleTouchIconUrl: "https://cdn/apple-touch-icon-180.png",
  })),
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
  faviconUrl?: string;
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

  it("acepta el teléfono y WhatsApp compuestos por el selector de país", async () => {
    await action({
      request: saveRequest({ phone: "+34 612345678", whatsappNumber: "584141234567" }),
      params: {},
      context: {},
    } as never);

    const [, , payload] = mocks.updatePanelStore.mock.calls[0] as unknown[];
    expect(payload).toMatchObject({
      phone: "+34 612345678",
      whatsappNumber: "584141234567",
    });
  });

  it("vaciar teléfono y WhatsApp guarda null", async () => {
    const result = await action({
      request: saveRequest({ phone: "   ", whatsappNumber: "" }),
      params: {},
      context: {},
    } as never);

    expect(actionData(result)).toMatchObject({ ok: true, code: "store-saved" });
    const [, , payload] = mocks.updatePanelStore.mock.calls[0] as unknown[];
    expect(payload).toMatchObject({ phone: null, whatsappNumber: null });
  });

  it("devuelve 400 con code y fieldErrors si el teléfono no es válido", async () => {
    const result = await action({ request: saveRequest({ phone: "abc" }), params: {}, context: {} } as never);

    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(actionData(result)?.fieldErrors?.phone).toBeTruthy();

    const tooLong = await action({
      request: saveRequest({ phone: `+52 ${"1".repeat(30)}` }),
      params: {},
      context: {},
    } as never);
    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(actionStatus(tooLong)).toBe(400);
    expect(actionData(tooLong)?.fieldErrors?.phone).toBeTruthy();
  });

  it("rechaza con 400 el código de país suelto cuando falta el número local", async () => {
    const result = await action({
      request: saveRequest({ phone: "+58", whatsappNumber: "58" }),
      params: {},
      context: {},
    } as never);

    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(actionData(result)?.fieldErrors?.phone).toBeTruthy();
    expect(actionData(result)?.fieldErrors?.whatsappNumber).toBeTruthy();
  });

  it("rechaza con 400 un WhatsApp compuesto con menos de 8 o más de 15 dígitos", async () => {
    for (const bad of ["5812345", "5812345678901234"]) {
      const result = await action({
        request: saveRequest({ whatsappNumber: bad }),
        params: {},
        context: {},
      } as never);
      expect(mocks.updatePanelStore).not.toHaveBeenCalled();
      expect(actionStatus(result)).toBe(400);
      expect(actionData(result)).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
      expect(actionData(result)?.fieldErrors?.whatsappNumber).toBeTruthy();
    }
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

  it("sube el logo + favicon (multipart) y devuelve code logo-updated; rechaza favicon inválido sin llamar al API", async () => {
    const form = new FormData();
    form.set("intent", "upload-logo");
    form.set("logo", new File([Uint8Array.from([1, 2, 3])], "logo.webp", { type: "image/webp" }));
    form.set(
      "favicon",
      new File([Uint8Array.from([4, 5, 6])], "favicon-32.png", { type: "image/png" }),
    );
    form.set(
      "appleTouchIcon",
      new File([Uint8Array.from([7, 8, 9])], "apple-touch-icon-180.png", { type: "image/png" }),
    );
    const uploaded = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: form }),
      params: {},
      context: {},
    } as never);
    expect(mocks.uploadStoreLogo).toHaveBeenCalledTimes(1);
    const sentForm = (mocks.uploadStoreLogo.mock.calls[0] as unknown[])[2] as FormData;
    expect(sentForm.get("logo")).toBeInstanceOf(File);
    expect(sentForm.get("favicon")).toBeInstanceOf(File);
    expect(sentForm.get("appleTouchIcon")).toBeInstanceOf(File);
    expect(actionData(uploaded)).toMatchObject({
      ok: true,
      intent: "upload-logo",
      code: "logo-updated",
      logoUrl: "https://cdn/logo.webp",
      faviconUrl: "https://cdn/favicon-32.png",
    });

    const missing = await action({
      request: fieldsRequest({ intent: "upload-logo" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(missing)).toBe(400);
    expect(actionData(missing)).toMatchObject({ ok: false, code: "IMAGE_MISSING" });

    mocks.uploadStoreLogo.mockClear();

    const missingFavicon = new FormData();
    missingFavicon.set("intent", "upload-logo");
    missingFavicon.set(
      "logo",
      new File([Uint8Array.from([1, 2, 3])], "logo.webp", { type: "image/webp" }),
    );
    const missingFaviconRes = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: missingFavicon }),
      params: {},
      context: {},
    } as never);
    expect(mocks.uploadStoreLogo).not.toHaveBeenCalled();
    expect(actionStatus(missingFaviconRes)).toBe(400);
    expect(actionData(missingFaviconRes)).toMatchObject({
      ok: false,
      code: "VALIDATION_ERROR",
    });
    expect(actionData(missingFaviconRes)?.fieldErrors?.favicon).toBeTruthy();

    const wrongFaviconType = new FormData();
    wrongFaviconType.set("intent", "upload-logo");
    wrongFaviconType.set(
      "logo",
      new File([Uint8Array.from([1, 2, 3])], "logo.webp", { type: "image/webp" }),
    );
    wrongFaviconType.set(
      "favicon",
      new File([Uint8Array.from([1, 2, 3])], "favicon.webp", { type: "image/webp" }),
    );
    const wrongFaviconRes = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: wrongFaviconType }),
      params: {},
      context: {},
    } as never);
    expect(mocks.uploadStoreLogo).not.toHaveBeenCalled();
    expect(actionStatus(wrongFaviconRes)).toBe(400);
    expect(actionData(wrongFaviconRes)?.fieldErrors?.favicon).toContain("PNG");

    const hugeFavicon = new FormData();
    hugeFavicon.set("intent", "upload-logo");
    hugeFavicon.set(
      "logo",
      new File([Uint8Array.from([1, 2, 3])], "logo.webp", { type: "image/webp" }),
    );
    hugeFavicon.set(
      "favicon",
      new File([new Uint8Array(64 * 1024 + 1)], "favicon.png", { type: "image/png" }),
    );
    const hugeFaviconRes = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: hugeFavicon }),
      params: {},
      context: {},
    } as never);
    expect(mocks.uploadStoreLogo).not.toHaveBeenCalled();
    expect(actionStatus(hugeFaviconRes)).toBe(400);
    expect(actionData(hugeFaviconRes)?.fieldErrors?.favicon).toBeTruthy();

    const badTouchIcon = new FormData();
    badTouchIcon.set("intent", "upload-logo");
    badTouchIcon.set(
      "logo",
      new File([Uint8Array.from([1, 2, 3])], "logo.webp", { type: "image/webp" }),
    );
    badTouchIcon.set(
      "favicon",
      new File([Uint8Array.from([4, 5, 6])], "favicon.png", { type: "image/png" }),
    );
    badTouchIcon.set(
      "appleTouchIcon",
      new File([Uint8Array.from([1, 2, 3])], "touch.webp", { type: "image/webp" }),
    );
    const badTouchRes = await action({
      request: actionRequest(DATA_URL, { method: "POST", body: badTouchIcon }),
      params: {},
      context: {},
    } as never);
    expect(mocks.uploadStoreLogo).not.toHaveBeenCalled();
    expect(actionStatus(badTouchRes)).toBe(400);
    expect(actionData(badTouchRes)?.fieldErrors?.appleTouchIcon).toBeTruthy();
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
