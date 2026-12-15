import { describe, expect, it } from "vitest";

import type { PublicProductList } from "@tucatalogo/types";

import { createApiClient, type ApiClient } from "../src/client";
import { listPublicProducts } from "../src/domain";

interface Captured {
  url: string;
  method: string;
}

function stubApi(body: PublicProductList): { api: ApiClient; calls: Captured[] } {
  const base = createApiClient({ API_INTERNAL_URL: "http://127.0.0.1:9797" });
  const calls: Captured[] = [];

  const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const request = new Request(input, init);
    calls.push({ url, method: request.method });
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
});
