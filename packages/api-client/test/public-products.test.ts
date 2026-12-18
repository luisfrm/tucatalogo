import { describe, expect, it } from "vitest";

import type { PublicProductList, PublicProductStatusResponse } from "@tucatalogo/types";

import { createApiClient, type ApiClient } from "../src/client";
import { getPublicProductsStatus, listPublicProducts } from "../src/domain";

interface Captured {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

function stubApi(body: unknown): { api: ApiClient; calls: Captured[] } {
  const base = createApiClient({ API_INTERNAL_URL: "http://127.0.0.1:9797" });
  const calls: Captured[] = [];

  const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const request = new Request(input, init);
    calls.push({
      url,
      method: request.method,
      headers: new Headers(init?.headers),
      body: init?.body,
    });
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  return { api: { ...base, fetch: fetchStub }, calls };
}

const emptyList: PublicProductList = {
  items: [],
  page: 1,
  pageSize: 24,
  total: 0,
  hasMore: false,
};

describe("api-client — catálogo público", () => {
  it("reenvía maxPrice en el query string del listado público", async () => {
    const { api, calls } = stubApi(emptyList);

    expect(await listPublicProducts(api, "lushop", { maxPrice: 4200 })).toEqual(emptyList);

    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/public/lushop/products?maxPrice=4200",
      method: "GET",
    });
  });

  it("omite maxPrice si es undefined y conserva category, q y page", async () => {
    const { api, calls } = stubApi(emptyList);

    await listPublicProducts(api, "lushop", { category: "ojos", q: "labial", page: 2 });
    await listPublicProducts(api, "lushop", {
      category: "ojos",
      q: "labial",
      maxPrice: 4200,
      page: 2,
    });

    expect(calls[0]?.url).toBe(
      "http://127.0.0.1:9797/public/lushop/products?category=ojos&q=labial&page=2",
    );
    expect(calls[1]?.url).toBe(
      "http://127.0.0.1:9797/public/lushop/products?category=ojos&q=labial&maxPrice=4200&page=2",
    );
  });

  it("validates whatsappUrl on public product cards and rejects missing whatsappUrl", async () => {
    const validList: PublicProductList = {
      ...emptyList,
      total: 2,
      items: [
        {
          id: "p1",
          name: "Sandalia",
          slug: "sandalia",
          priceMinor: 2500,
          currency: "USD",
          categorySlug: null,
          sortOrder: 0,
          image: null,
          whatsappUrl: "https://wa.me/584121234567?text=Hola",
        },
        {
          id: "p2",
          name: "Bota",
          slug: "bota",
          priceMinor: 4200,
          currency: "USD",
          categorySlug: "zapatos",
          sortOrder: 1,
          image: null,
          whatsappUrl: null,
        },
      ],
    };

    const { api: validApi } = stubApi(validList);
    expect(await listPublicProducts(validApi, "lushop")).toEqual(validList);

    const { api: invalidApi } = stubApi({
      ...emptyList,
      total: 1,
      items: [
        {
          id: "p1",
          name: "Sandalia",
          slug: "sandalia",
          priceMinor: 2500,
          currency: "USD",
          categorySlug: null,
          sortOrder: 0,
          image: null,
        },
      ],
    });
    await expect(listPublicProducts(invalidApi, "lushop")).rejects.toThrow();
  });

  it("getPublicProductsStatus sends POST JSON and validates discriminated items with Zod", async () => {
    const payload: PublicProductStatusResponse = {
      items: [
        {
          id: "p1",
          status: "active",
          name: "Sandalia",
          priceMinor: 2500,
          currency: "USD",
          image: null,
        },
        { id: "p2", status: "inactive" },
        { id: "p3", status: "deleted" },
      ],
    };

    const { api, calls } = stubApi(payload);
    const result = await getPublicProductsStatus(api, "lushop", {
      ids: ["p1", "p2", "p3"],
    });

    expect(result).toEqual(payload);
    expect(calls[0]?.url).toBe("http://127.0.0.1:9797/public/lushop/products/status");
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(String(calls[0]?.body))).toEqual({ ids: ["p1", "p2", "p3"] });

    const { api: leakingApi } = stubApi({
      items: [{ id: "p2", status: "inactive", name: "Leaked" }],
    });
    await expect(
      getPublicProductsStatus(leakingApi, "lushop", { ids: ["p2"] }),
    ).rejects.toThrow();
  });
});
