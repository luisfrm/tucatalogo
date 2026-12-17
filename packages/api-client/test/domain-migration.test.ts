import { describe, expect, it } from "vitest";

import type { PanelStore, PublicStore } from "@tucatalogo/types";

import { createApiClient, type ApiClient } from "../src/client";
import {
  deleteStoreLogo,
  getPanelProduct,
  getPublicStore,
  updatePanelStore,
  uploadPanelProductImage,
  uploadStoreLogo,
} from "../src/domain";

interface Captured {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

function stubApi(responses: Response[]): { api: ApiClient; calls: Captured[] } {
  const base = createApiClient({ API_INTERNAL_URL: "http://127.0.0.1:9797" });
  const calls: Captured[] = [];
  let index = 0;

  const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({
      url,
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: init?.body,
    });
    const response = responses[index];
    index += 1;
    if (!response) throw new Error("Respuesta inesperada");
    return response;
  }) as typeof fetch;

  return { api: { ...base, fetch: fetchStub }, calls };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const publicStore: PublicStore = {
  slug: "lushop",
  name: "Lushop",
  themeId: "rose",
  address: null,
  phone: null,
  bio: null,
  colorModeDefault: "light",
  currency: "USD",
  whatsappNumber: null,
  whatsappMessageTemplate: null,
  logoUrl: null,
  faviconUrl: null,
  appleTouchIconUrl: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const panelStore: PanelStore = {
  id: "store-1",
  slug: "lushop",
  name: "Lushop",
  status: "active",
  suspendedBy: null,
  suspendedReason: null,
  suspendedAt: null,
  themeId: "rose",
  address: null,
  phone: null,
  bio: null,
  colorModeDefault: "light",
  currency: "USD",
  whatsappNumber: null,
  whatsappMessageTemplate: null,
  logoKey: null,
  logoUrl: null,
  faviconKey: null,
  faviconUrl: null,
  appleTouchIconKey: null,
  appleTouchIconUrl: null,
  plan: "free",
  owner: { id: "owner-1", email: "owner@example.test", name: "Owner" },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const image = {
  id: "img-1",
  alt: "Foto",
  width: 1600,
  height: 1600,
  sortOrder: 0,
  fullUrl: "https://bucket.example/full.webp",
  thumbUrl: "https://bucket.example/thumb.webp",
};

describe("dominio migrado al motor createServerApi", () => {
  it("getPublicStore hace GET tipado a la ruta pública y valida la salida con Zod", async () => {
    const { api, calls } = stubApi([jsonResponse(publicStore)]);

    const result = await getPublicStore(api, "lushop");

    expect(result).toEqual(publicStore);
    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/public/lushop/store",
      method: "GET",
    });
    expect(calls[0]?.headers.get("content-type")).toBeNull();
  });

  it("getPublicStore lanza si la salida 2xx no cumple el schema Zod", async () => {
    const { api } = stubApi([jsonResponse({ slug: "lushop" })]);

    await expect(getPublicStore(api, "lushop")).rejects.toThrow();
  });

  it("updatePanelStore envía PATCH JSON con cookie/slug y parsea la salida", async () => {
    const { api, calls } = stubApi([jsonResponse(panelStore)]);

    const result = await updatePanelStore(
      api,
      { cookie: "store.session_token=abc", storeSlug: "lushop", clientIp: "203.0.113.9" },
      { name: "Lushop Nuevo" },
    );

    expect(result).toEqual(panelStore);
    const call = calls[0]!;
    expect(call.url).toBe("http://127.0.0.1:9797/panel/store");
    expect(call.method).toBe("PATCH");
    expect(call.headers.get("cookie")).toBe("store.session_token=abc");
    expect(call.headers.get("x-store-slug")).toBe("lushop");
    expect(call.headers.get("x-client-ip")).toBe("203.0.113.9");
    expect(call.headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(String(call.body))).toEqual({ name: "Lushop Nuevo" });
  });

  it("getPanelProduct codifica el id y valida la salida", async () => {
    const product = {
      id: "prod/1",
      name: "Sandalias",
      slug: "sandalias",
      description: null,
      priceMinor: 1299,
      currency: "USD",
      categoryId: null,
      isActive: true,
      sortOrder: 0,
      images: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const { api, calls } = stubApi([jsonResponse(product)]);

    const result = await getPanelProduct(api, { cookie: "c=1", storeSlug: "lushop" }, "prod/1");

    expect(result.id).toBe("prod/1");
    expect(calls[0]?.url).toBe("http://127.0.0.1:9797/panel/products/prod%2F1");
  });

  it("multipart (FormData) no fuerza JSON ni content-type y valida la salida", async () => {
    const { api, calls } = stubApi([jsonResponse(image, 201)]);
    const form = new FormData();
    form.set("alt", "Foto");
    form.set("full", new File([Uint8Array.from([1, 2, 3])], "full.webp", { type: "image/webp" }));

    const result = await uploadPanelProductImage(
      api,
      { cookie: "c=1", storeSlug: "lushop" },
      "prod-1",
      form,
    );

    expect(result).toEqual(image);
    const call = calls[0]!;
    expect(call.url).toBe("http://127.0.0.1:9797/panel/products/prod-1/images");
    expect(call.method).toBe("POST");
    expect(call.headers.get("content-type")).toBeNull();
    expect(call.body).toBeInstanceOf(FormData);
  });

  it("uploadStoreLogo y deleteStoreLogo cubren y validan el favicon en la salida", async () => {
    const logoPayload = {
      logoKey: "stores/store-1/logo/a.webp",
      logoUrl: "https://bucket.example/stores/store-1/logo/a.webp",
      faviconKey: "stores/store-1/logo/b.png",
      faviconUrl: "https://bucket.example/stores/store-1/logo/b.png",
      appleTouchIconKey: "stores/store-1/logo/c.png",
      appleTouchIconUrl: "https://bucket.example/stores/store-1/logo/c.png",
    };
    const { api, calls } = stubApi([
      jsonResponse(logoPayload, 201),
      jsonResponse(panelStore),
      jsonResponse({ logoKey: "a", logoUrl: "u" }, 201),
    ]);

    const form = new FormData();
    form.set("logo", new File([Uint8Array.from([1])], "logo.webp", { type: "image/webp" }));
    form.set("favicon", new File([Uint8Array.from([2])], "favicon.png", { type: "image/png" }));

    const uploaded = await uploadStoreLogo(api, { cookie: "c=1", storeSlug: "lushop" }, form);
    expect(uploaded).toEqual(logoPayload);
    expect(calls[0]?.url).toBe("http://127.0.0.1:9797/panel/store/logo");

    const deleted = await deleteStoreLogo(api, { cookie: "c=1", storeSlug: "lushop" });
    expect(deleted).toEqual(panelStore);
    expect(calls[1]?.method).toBe("DELETE");

    await expect(
      uploadStoreLogo(api, { cookie: "c=1", storeSlug: "lushop" }, form),
    ).rejects.toThrow();
  });
});
