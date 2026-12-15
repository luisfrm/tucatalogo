import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updatePanelStore: vi.fn(async () => ({})),
  requirePanelContext: vi.fn(),
  fail: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", () => ({
  updatePanelStore: mocks.updatePanelStore,
  deletePanelStore: vi.fn(),
  deleteStoreLogo: vi.fn(),
  reactivatePanelStore: vi.fn(),
  suspendPanelStore: vi.fn(),
  uploadStoreLogo: vi.fn(),
}));

vi.mock("~/lib/panel.server", () => ({
  requirePanelContext: mocks.requirePanelContext,
  panelActionError: (_error: unknown, message: string) => ({
    status: 400,
    formError: message,
  }),
  redirectTo: (url: string) =>
    new Response(null, { status: 302, headers: { location: url } }),
}));

vi.mock("~/lib/runtime.server", () => ({
  fail: mocks.fail,
}));

import { action } from "../app/routes/panel-admin/settings";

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
  return new Request("https://tienda.localhost/panel-admin/settings", {
    method: "POST",
    body: form,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePanelContext.mockResolvedValue({
    runtime: { requestId: "req-1", api: {} },
    slug: "tienda-qa",
    siteId: null,
    cookie: "session=abc",
    store: {},
  });
});

describe("action de /panel-admin/settings", () => {
  it("guarda sin enviar primaryColor al API y responde ok=store-saved", async () => {
    const response = (await action({
      request: saveRequest(),
      params: {},
      context: {},
    } as never)) as Response;

    expect(mocks.updatePanelStore).toHaveBeenCalledTimes(1);
    const [, apiContext, payload] = mocks.updatePanelStore.mock.calls[0] as unknown[];
    expect(apiContext).toEqual({
      storeSlug: "tienda-qa",
      cookie: "session=abc",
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
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("ok=store-saved");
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

  it("devuelve 400 con error de campo si el teléfono no es válido", async () => {
    const result = (await action({
      request: saveRequest({ phone: "abc" }),
      params: {},
      context: {},
    } as never)) as { init?: { status?: number }; data?: { fieldErrors?: Record<string, string> } };

    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(result.init?.status).toBe(400);
    expect(result.data?.fieldErrors?.phone).toBeTruthy();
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
    const result = (await action({
      request: saveRequest({ bio: "a".repeat(301) }),
      params: {},
      context: {},
    } as never)) as { init?: { status?: number }; data?: { fieldErrors?: Record<string, string> } };

    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(result.init?.status).toBe(400);
    expect(result.data?.fieldErrors?.bio).toBeTruthy();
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
    const request = new Request("https://tienda.localhost/panel-admin/settings", {
      method: "POST",
      body: (() => {
        const form = new FormData();
        form.set("intent", "save-store");
        form.set("name", "A");
        form.set("themeId", "rose");
        form.set("currency", "USD");
        return form;
      })(),
    });
    const result = (await action({
      request,
      params: {},
      context: {},
    } as never)) as { init?: { status?: number } };
    expect(mocks.updatePanelStore).not.toHaveBeenCalled();
    expect(result.init?.status).toBe(400);
  });
});
