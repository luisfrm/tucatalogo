import { describe, expect, it } from "vitest";

import type {
  PanelStoreLink,
  PanelStoreLinkList,
  PublicStoreLinkList,
} from "@tucatalogo/types";

import { createApiClient, type ApiClient } from "../src/client";
import {
  createPanelStoreLink,
  deletePanelStoreLink,
  listPanelStoreLinks,
  listPublicStoreLinks,
  reorderPanelStoreLinks,
  updatePanelStoreLink,
} from "../src/domain";

interface Captured {
  url: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
}

function stubApi(specs: { status?: number; body?: unknown }[]): {
  api: ApiClient;
  calls: Captured[];
} {
  const base = createApiClient({ API_INTERNAL_URL: "http://127.0.0.1:9797" });
  const calls: Captured[] = [];
  let index = 0;

  const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const request = new Request(input, init);
    calls.push({
      url,
      method: request.method,
      body: request.method === "GET" || request.method === "DELETE" ? null : await request.json(),
      headers: Object.fromEntries(request.headers.entries()),
    });

    const spec = specs[index] ?? { status: 500 };
    index += 1;
    const hasBody = spec.body !== undefined && spec.status !== 204;
    return new Response(hasBody ? JSON.stringify(spec.body) : null, {
      status: spec.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  return { api: { ...base, fetch: fetchStub }, calls };
}

const link: PanelStoreLink = {
  id: "link-1",
  label: "Catálogo",
  url: "/catalogo",
  sortOrder: 0,
};
const list: PanelStoreLinkList = { items: [link], limit: 10 };
const publicList: PublicStoreLinkList = { items: [link] };

describe("api-client — enlaces de tienda", () => {
  it("expone listado público y de panel", async () => {
    const { api, calls } = stubApi([
      { body: publicList },
      { body: list },
    ]);

    expect(await listPublicStoreLinks(api, "lushop")).toEqual(publicList);
    expect(
      await listPanelStoreLinks(api, { cookie: "store.session_token=x", storeSlug: "lushop" }),
    ).toEqual(list);

    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/public/lushop/links",
      method: "GET",
    });
    expect(calls[1]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/links",
      method: "GET",
      headers: expect.objectContaining({
        cookie: "store.session_token=x",
        "x-store-slug": "lushop",
      }),
    });
  });

  it("crea, actualiza, borra y reordena enlaces de panel", async () => {
    const { api, calls } = stubApi([
      { status: 201, body: link },
      { body: { ...link, label: "Nuevo" } },
      { status: 204 },
      { body: list },
    ]);

    const context = { cookie: "store.session_token=x", storeSlug: "lushop" };
    await createPanelStoreLink(api, context, { label: "Catálogo", url: "/catalogo" });
    await updatePanelStoreLink(api, context, "link-1", { label: "Nuevo" });
    await deletePanelStoreLink(api, context, "link-1");
    await reorderPanelStoreLinks(api, context, { ids: ["link-1"] });

    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/links",
      method: "POST",
      body: { label: "Catálogo", url: "/catalogo" },
    });
    expect(calls[1]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/links/link-1",
      method: "PATCH",
      body: { label: "Nuevo" },
    });
    expect(calls[2]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/links/link-1",
      method: "DELETE",
    });
    expect(calls[3]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/links/reorder",
      method: "PATCH",
      body: { ids: ["link-1"] },
    });
  });
});
