import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPublicSitemap: vi.fn(),
  resolveStoreQuery: vi.fn(),
  throwApiFailure: vi.fn(),
}));

vi.mock("@tucatalogo/api-client", () => ({
  getPublicSitemap: mocks.getPublicSitemap,
}));

vi.mock("~/lib/runtime.server", () => ({
  resolveStoreQuery: mocks.resolveStoreQuery,
  throwApiFailure: mocks.throwApiFailure,
}));

import { loader } from "../app/routes/sitemap";

describe("sitemap por tienda", () => {
  it("incluye la home `/` junto a catálogo, categorías y productos", async () => {
    mocks.resolveStoreQuery.mockReturnValue({
      slug: "luna",
      siteId: null,
      runtime: {
        environment: "production",
        appDomain: "tucatalogo.live",
        isProduction: true,
        requestId: "req-1",
        api: {},
      },
    });
    mocks.getPublicSitemap.mockResolvedValue({
      categories: [{ slug: "sandalias", updatedAt: "2026-01-01T00:00:00.000Z" }],
      products: [{ slug: "bota", updatedAt: "2026-01-01T00:00:00.000Z" }],
    });

    const response = (await loader({
      request: new Request("https://luna.tucatalogo.live/sitemap.xml"),
      params: {},
      context: {},
    } as never)) as Response;
    expect(response.status).toBe(200);
    const xml = await response.text();

    expect(xml).toContain("<loc>https://luna.tucatalogo.live/</loc>");
    expect(xml).toContain("<loc>https://luna.tucatalogo.live/catalogo</loc>");
    expect(xml).toContain("<loc>https://luna.tucatalogo.live/catalogo?category=sandalias</loc>");
    expect(xml).toContain("<loc>https://luna.tucatalogo.live/producto/bota</loc>");
    expect(xml).not.toContain("/productos");
  });
});
