import { describe, expect, it } from "vitest";

import {
  ERROR_CODES,
  PUBLIC_PRODUCT_STATUS_MAX_IDS,
  apiErrorEnvelopeSchema,
  consoleStoreDetailSchema,
  currencySchema,
  httpStatusForErrorCode,
  panelStoreLinkListSchema,
  panelStoreLinkSchema,
  panelStoreLogoResponseSchema,
  panelStoreSchema,
  panelStoreUpdateSchema,
  publicProductCardSchema,
  publicProductStatusInputSchema,
  publicProductStatusItemSchema,
  publicProductStatusResponseSchema,
  publicProductsQuerySchema,
  publicStoreLinkListSchema,
  publicStoreLinkSchema,
  publicStoreSchema,
  signupSchema,
  storeLinkCreateSchema,
  storeLinkReorderSchema,
  storeLinkUpdateSchema,
  storeSlugSchema,
} from "../src/index";

describe("error envelope", () => {
  it("expone el status del contrato", () => {
    expect(httpStatusForErrorCode("VALIDATION_ERROR")).toBe(400);
    expect(ERROR_CODES.SERVICE_UNAVAILABLE).toBe(503);
  });

  it("acepta un envelope válido y rechaza un código desconocido", () => {
    const valid = {
      error: {
        code: "CONFLICT",
        message: "El slug ya está en uso.",
        requestId: "req_1",
      },
    };

    expect(apiErrorEnvelopeSchema.safeParse(valid).success).toBe(true);
    expect(
      apiErrorEnvelopeSchema.safeParse({
        error: { ...valid.error, code: "NOPE" },
      }).success,
    ).toBe(false);
  });
});

describe("store schemas", () => {
  it("solo acepta las monedas del MVP", () => {
    expect(currencySchema.safeParse("COP").success).toBe(true);
    expect(currencySchema.safeParse("GBP").success).toBe(false);
  });

  it("valida el formato del slug", () => {
    expect(storeSlugSchema.safeParse("mi-tienda").success).toBe(true);
    expect(storeSlugSchema.safeParse("-mi-tienda").success).toBe(false);
    expect(storeSlugSchema.safeParse("MiTienda").success).toBe(false);
  });

  it("los contratos de tienda exponen contacto/bio y no primaryColor", () => {
    const base = {
      slug: "mi-tienda",
      name: "Mi Tienda",
      themeId: "rose",
      address: null,
      phone: null,
      bio: null,
    };
    const publicResult = publicStoreSchema.parse({
      ...base,
      colorModeDefault: "light",
      currency: "USD",
      whatsappNumber: null,
      whatsappMessageTemplate: null,
      logoUrl: null,
      faviconUrl: null,
      appleTouchIconUrl: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
      primaryColor: "#112233",
    });
    expect(publicResult).not.toHaveProperty("primaryColor");
    expect(publicResult).toMatchObject({
      address: null,
      phone: null,
      bio: null,
      faviconUrl: null,
      appleTouchIconUrl: null,
    });

    const panelResult = panelStoreSchema.parse({
      ...base,
      id: "store-1",
      status: "active",
      suspendedBy: null,
      suspendedReason: null,
      suspendedAt: null,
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
      owner: { id: "owner-1", email: "owner@example.test", name: "Dueña" },
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      primaryColor: "#112233",
    });
    expect(panelResult).not.toHaveProperty("primaryColor");
    expect(panelResult).toMatchObject({
      faviconKey: null,
      faviconUrl: null,
      appleTouchIconKey: null,
      appleTouchIconUrl: null,
    });

    const logoResponse = panelStoreLogoResponseSchema.parse({
      logoKey: "stores/store-1/logo/a.webp",
      logoUrl: "https://bucket.example/stores/store-1/logo/a.webp",
      faviconKey: "stores/store-1/logo/b-favicon-32.png",
      faviconUrl: "https://bucket.example/stores/store-1/logo/b-favicon-32.png",
      appleTouchIconKey: "stores/store-1/logo/c-apple-touch-180.png",
      appleTouchIconUrl: "https://bucket.example/stores/store-1/logo/c-apple-touch-180.png",
    });
    expect(logoResponse.faviconKey).toBe("stores/store-1/logo/b-favicon-32.png");
    expect(
      panelStoreLogoResponseSchema.safeParse({
        logoKey: "k",
        logoUrl: "u",
      }).success,
    ).toBe(false);

    const consoleResult = consoleStoreDetailSchema.parse({
      id: "store-1",
      slug: "mi-tienda",
      name: "Mi Tienda",
      status: "active",
      suspendedBy: null,
      suspendedAt: null,
      ownerEmail: "owner@example.test",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      suspendedReason: null,
      themeId: "rose",
      colorModeDefault: "light",
      currency: "USD",
      plan: "free",
      whatsappNumber: null,
      owner: { id: "owner-1", email: "owner@example.test", name: "Dueña" },
      productCount: 0,
      categoryCount: 0,
      slideCount: 0,
      imageCount: 0,
      primaryColor: "#112233",
    });
    expect(consoleResult).not.toHaveProperty("primaryColor");
  });

  it("panelStoreUpdateSchema acepta contacto/bio y rechaza primaryColor y campos desconocidos", () => {
    const valid = panelStoreUpdateSchema.safeParse({
      address: "Av. Álvaro Obregón 185, Col. Roma Norte, CDMX",
      phone: "+52 55 4820 9130",
      bio: "Maquillaje y accesorios para tu día a día.",
    });
    expect(valid.success).toBe(true);

    expect(panelStoreUpdateSchema.safeParse({ address: "" }).success).toBe(true);
    expect(panelStoreUpdateSchema.safeParse({ phone: "" }).success).toBe(true);
    expect(panelStoreUpdateSchema.safeParse({ bio: "" }).success).toBe(true);

    const rejectedColor = panelStoreUpdateSchema.safeParse({ primaryColor: "#112233" });
    expect(rejectedColor.success).toBe(false);

    const rejectedUnknown = panelStoreUpdateSchema.safeParse({ otro: "x" });
    expect(rejectedUnknown.success).toBe(false);

    expect(panelStoreUpdateSchema.safeParse({ address: "a".repeat(161) }).success).toBe(false);
    expect(panelStoreUpdateSchema.safeParse({ bio: "a".repeat(301) }).success).toBe(false);
    expect(panelStoreUpdateSchema.safeParse({ phone: "1".repeat(31) }).success).toBe(false);
    expect(panelStoreUpdateSchema.safeParse({ phone: "abc" }).success).toBe(false);
    expect(panelStoreUpdateSchema.safeParse({ phone: "12345" }).success).toBe(false);
    expect(panelStoreUpdateSchema.safeParse({ phone: "+52 55 4820 9130" }).success).toBe(true);
  });

  it("signupSchema ya no acepta primaryColor", () => {
    const payload = {
      name: "Dueña Ejemplo",
      email: "owner@example.test",
      password: "Contraseña123",
      storeName: "Tienda Ejemplo",
      slug: "mi-tienda",
      currency: "USD",
      themeId: "rose",
      code: "123456",
    };
    expect(signupSchema.safeParse(payload).success).toBe(true);
    expect(signupSchema.safeParse({ ...payload, primaryColor: "#112233" }).success).toBe(false);
  });
});

describe("public products query schema", () => {
  it("acepta maxPrice entero en unidad mínima dentro de 0..100_000_000", () => {
    expect(publicProductsQuerySchema.parse({ maxPrice: "4200" })).toMatchObject({
      maxPrice: 4200,
      page: 1,
    });
    expect(publicProductsQuerySchema.parse({ maxPrice: "0" }).maxPrice).toBe(0);
    expect(publicProductsQuerySchema.parse({ maxPrice: "100000000" }).maxPrice).toBe(100_000_000);
    expect(publicProductsQuerySchema.parse({}).maxPrice).toBeUndefined();
  });

  it("trata maxPrice vacío como ausente y no lo expone", () => {
    const parsed = publicProductsQuerySchema.parse({ maxPrice: "" });
    expect(parsed.maxPrice).toBeUndefined();
    expect(publicProductsQuerySchema.parse({ maxPrice: "  " }).maxPrice).toBeUndefined();
  });

  it("rechaza maxPrice inválido: -1, abc, 12.5 y fuera de rango", () => {
    for (const value of ["-1", "abc", "12.5", "100000001"]) {
      const result = publicProductsQuerySchema.safeParse({ maxPrice: value });
      expect(result.success, `maxPrice=${value}`).toBe(false);
    }
  });

  it("combina maxPrice con category, q y page", () => {
    expect(
      publicProductsQuerySchema.parse({
        category: "ojos",
        q: "labial",
        maxPrice: "4200",
        page: "2",
      }),
    ).toEqual({ category: "ojos", q: "labial", maxPrice: 4200, page: 2 });
  });
});

describe("store link schemas", () => {
  it("valida URLs http/https absolutas o rutas internas y rechaza esquemas peligrosos", () => {
    const base = { label: "Catálogo" };
    for (const url of [
      "https://wa.me/584121234567",
      "http://example.com/path",
      "/catalogo",
      "/",
    ]) {
      expect(storeLinkCreateSchema.safeParse({ ...base, url }).success).toBe(true);
    }

    for (const url of [
      "javascript:alert(1)",
      "data:text/html,hola",
      "mailto:hola@example.test",
      "//evil.com",
      "/\\evil.com",
      "catalogo",
      "ftp://example.com",
      "",
      `https://example.com/${"a".repeat(500)}`,
    ]) {
      expect(storeLinkCreateSchema.safeParse({ ...base, url }).success).toBe(false);
    }

    expect(storeLinkCreateSchema.safeParse({ label: "", url: "/catalogo" }).success).toBe(false);
    expect(
      storeLinkCreateSchema.safeParse({ label: "a".repeat(41), url: "/catalogo" }).success,
    ).toBe(false);
    expect(
      storeLinkCreateSchema.safeParse({ label: "Orden", url: "/catalogo", sortOrder: 10001 })
        .success,
    ).toBe(false);
    expect(
      storeLinkCreateSchema.safeParse({ label: "Orden", url: "/catalogo", sortOrder: 0 }).success,
    ).toBe(true);
  });

  it("update exige al menos un campo y reorder acepta ids", () => {
    expect(storeLinkUpdateSchema.safeParse({}).success).toBe(false);
    expect(storeLinkUpdateSchema.safeParse({ label: "Nuevo" }).success).toBe(true);
    expect(storeLinkUpdateSchema.safeParse({ url: "/catalogo" }).success).toBe(true);
    expect(storeLinkUpdateSchema.safeParse({ url: "javascript:alert(1)" }).success).toBe(false);

    expect(storeLinkReorderSchema.safeParse({ ids: ["a", "b"] }).success).toBe(true);
    expect(storeLinkReorderSchema.safeParse({ ids: [] }).success).toBe(false);
  });

  it("los contratos de respuesta exponen solo los campos acordados", () => {
    const link = { id: "link-1", label: "Catálogo", url: "/catalogo", sortOrder: 0 };
    expect(panelStoreLinkSchema.parse(link)).toEqual(link);
    expect(panelStoreLinkListSchema.parse({ items: [link], limit: 10 })).toEqual({
      items: [link],
      limit: 10,
    });
    expect(publicStoreLinkSchema.parse(link)).toEqual(link);
    expect(publicStoreLinkListSchema.parse({ items: [link] })).toEqual({ items: [link] });
  });
});

describe("public product card and status contracts", () => {
  it("publicProductCardSchema includes nullable whatsappUrl", () => {
    const baseCard = {
      id: "prod-1",
      name: "Sandalia",
      slug: "sandalia",
      priceMinor: 2500,
      currency: "USD",
      categorySlug: "zapatos",
      sortOrder: 0,
      image: null,
    };

    expect(
      publicProductCardSchema.parse({
        ...baseCard,
        whatsappUrl: "https://wa.me/584121234567?text=Hola",
      }),
    ).toMatchObject({ whatsappUrl: "https://wa.me/584121234567?text=Hola" });

    expect(
      publicProductCardSchema.parse({
        ...baseCard,
        whatsappUrl: null,
      }),
    ).toMatchObject({ whatsappUrl: null });

    expect(publicProductCardSchema.safeParse(baseCard).success).toBe(false);
    expect(publicProductCardSchema.safeParse({ ...baseCard, whatsappUrl: 123 }).success).toBe(false);
  });

  it("publicProductStatusInputSchema validates non-empty ids up to PUBLIC_PRODUCT_STATUS_MAX_IDS", () => {
    expect(PUBLIC_PRODUCT_STATUS_MAX_IDS).toBe(100);

    expect(publicProductStatusInputSchema.parse({ ids: [" prod-1 ", "prod-2"] })).toEqual({
      ids: ["prod-1", "prod-2"],
    });
    expect(
      publicProductStatusInputSchema.safeParse({
        ids: Array.from({ length: 100 }, (_, index) => `id-${index}`),
      }).success,
    ).toBe(true);

    expect(publicProductStatusInputSchema.safeParse({}).success).toBe(false);
    expect(publicProductStatusInputSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(publicProductStatusInputSchema.safeParse({ ids: [""] }).success).toBe(false);
    expect(publicProductStatusInputSchema.safeParse({ ids: ["   "] }).success).toBe(false);
    expect(publicProductStatusInputSchema.safeParse({ ids: ["x".repeat(65)] }).success).toBe(false);
    expect(
      publicProductStatusInputSchema.safeParse({
        ids: Array.from({ length: 101 }, (_, index) => `id-${index}`),
      }).success,
    ).toBe(false);
    expect(
      publicProductStatusInputSchema.safeParse({ ids: ["prod-1"], storeId: "evil" }).success,
    ).toBe(false);
  });

  it("publicProductStatusItemSchema and response enforce discriminated status payloads", () => {
    const activeNoImage = {
      id: "p1",
      status: "active" as const,
      name: "Sandalia",
      priceMinor: 2500,
      currency: "USD" as const,
      image: null,
    };
    const activeWithImage = {
      id: "p4",
      status: "active" as const,
      name: "Bota",
      priceMinor: 5000,
      currency: "COP" as const,
      image: {
        id: "img-1",
        alt: "Bota",
        width: 1200,
        height: 1500,
        sortOrder: 0,
        fullUrl: "https://bucket.example/full.webp",
        thumbUrl: "https://bucket.example/thumb.webp",
      },
    };
    const inactive = { id: "p2", status: "inactive" as const };
    const deleted = { id: "p3", status: "deleted" as const };

    expect(publicProductStatusItemSchema.parse(activeNoImage)).toEqual(activeNoImage);
    expect(publicProductStatusItemSchema.parse(activeWithImage)).toEqual(activeWithImage);
    expect(publicProductStatusItemSchema.parse(inactive)).toEqual(inactive);
    expect(publicProductStatusItemSchema.parse(deleted)).toEqual(deleted);
    expect(
      publicProductStatusResponseSchema.parse({
        items: [activeNoImage, activeWithImage, inactive, deleted],
      }),
    ).toEqual({
      items: [activeNoImage, activeWithImage, inactive, deleted],
    });

    expect(
      publicProductStatusItemSchema.safeParse({ id: "p1", status: "active" }).success,
    ).toBe(false);
    expect(
      publicProductStatusItemSchema.safeParse({ ...activeNoImage, storeId: "s1" }).success,
    ).toBe(false);
    expect(
      publicProductStatusItemSchema.safeParse({ ...activeNoImage, description: "priv" }).success,
    ).toBe(false);
    expect(
      publicProductStatusItemSchema.safeParse({ id: "p2", status: "inactive", name: "X" }).success,
    ).toBe(false);
    expect(
      publicProductStatusItemSchema.safeParse({
        id: "p3",
        status: "deleted",
        priceMinor: 100,
      }).success,
    ).toBe(false);
  });
});
