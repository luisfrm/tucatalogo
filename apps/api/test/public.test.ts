import { beforeEach, describe, expect, it } from "vitest";

import { testEnv } from "./env";
import {
  createStore,
  panelMultipart,
  panelRequest,
  readJson,
  resetAdminRealm,
  type StoreFixture,
} from "./fixtures";
import { api, getJson, postJson, uniqueSlug } from "./helpers";
import { logoForm, productImageForm } from "./webp";

beforeEach(async () => {
  await resetAdminRealm();
});

async function createCategory(fixture: StoreFixture, name: string, slug: string) {
  const response = await panelRequest(fixture, "POST", "/panel/categories", { name, slug });
  expect(response.status).toBe(201);
  return readJson<{ id: string; slug: string }>(response);
}

async function createProduct(
  fixture: StoreFixture,
  input: Record<string, unknown>,
): Promise<{ id: string; slug: string }> {
  const response = await panelRequest(fixture, "POST", "/panel/products", {
    name: "Producto",
    priceMinor: 1999,
    ...input,
  });
  if (response.status !== 201) throw new Error(await response.text());
  return readJson<{ id: string; slug: string }>(response);
}

describe("GET /public/:slug/store", () => {
  it("devuelve tema, moneda, WhatsApp y logo de la tienda activa", async () => {
    const fixture = await createStore({
      currency: "COP",
      themeId: "velvet-noir",
      whatsappNumber: "584121234567",
    });
    const logo = await panelMultipart(fixture, "/panel/store/logo", logoForm());
    const { logoUrl, faviconUrl, appleTouchIconUrl } = await readJson<{
      logoUrl: string;
      faviconUrl: string;
      appleTouchIconUrl: string | null;
    }>(logo);

    const response = await getJson(`/public/${fixture.slug}/store`);
    expect(response.status).toBe(200);
    const body = await readJson<Record<string, unknown>>(response);
    expect(body).toMatchObject({
      slug: fixture.slug,
      name: "Tienda Ejemplo",
      themeId: "velvet-noir",
      currency: "COP",
      colorModeDefault: "light",
      whatsappNumber: "584121234567",
      address: null,
      phone: null,
      bio: null,
      logoUrl,
      faviconUrl,
      appleTouchIconUrl,
    });
    expect(body).not.toHaveProperty("primaryColor");
  });

  it("404 idéntico para inexistente, suspendida y eliminada", async () => {
    const missing = await getJson("/public/no-existe-esta-tienda/store");
    expect(missing.status).toBe(404);
    const missingBody = await readJson<{ error: { code: string; message: string } }>(missing);

    const suspended = await createStore();
    await panelRequest(suspended, "POST", "/panel/store/suspend", { reason: "Prueba" });
    const suspendedResponse = await getJson(`/public/${suspended.slug}/store`);
    expect(suspendedResponse.status).toBe(404);
    const suspendedBody = await readJson<{ error: { code: string; message: string } }>(
      suspendedResponse,
    );
    expect({ code: suspendedBody.error.code, message: suspendedBody.error.message }).toEqual({
      code: missingBody.error.code,
      message: missingBody.error.message,
    });

    const deleted = await createStore();
    const removal = await panelRequest(deleted, "DELETE", "/panel/store", {
      password: deleted.password,
      confirmSlug: deleted.slug,
    });
    expect(removal.status).toBe(204);
    const deletedResponse = await getJson(`/public/${deleted.slug}/store`);
    expect(deletedResponse.status).toBe(404);
    const deletedBody = await readJson<{ error: { code: string; message: string } }>(deletedResponse);
    expect({ code: deletedBody.error.code, message: deletedBody.error.message }).toEqual({
      code: missingBody.error.code,
      message: missingBody.error.message,
    });
  });

  it("un slug reservado o con formato inválido no revela nada", async () => {
    expect((await getJson("/public/www/store")).status).toBe(404);
    expect((await getJson("/public/-mal-/store")).status).toBe(404);
  });
});

describe("GET /public/:slug/products", () => {
  it("solo lista activos y no borrados, con paginación de 24", async () => {
    const fixture = await createStore();
    const visible = await createProduct(fixture, { name: "Visible", slug: "visible" });
    await createProduct(fixture, { name: "Oculto", slug: "oculto", isActive: false });
    const removed = await createProduct(fixture, { name: "Borrado", slug: "borrado" });
    expect((await panelRequest(fixture, "DELETE", `/panel/products/${removed.id}`)).status).toBe(
      204,
    );

    const response = await getJson(`/public/${fixture.slug}/products`);
    expect(response.status).toBe(200);
    const body = await readJson<{
      items: { id: string; slug: string; currency: string }[];
      page: number;
      pageSize: number;
      total: number;
      hasMore: boolean;
    }>(response);

    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(24);
    expect(body.total).toBe(1);
    expect(body.hasMore).toBe(false);
    expect(body.items.map((item) => item.slug)).toEqual([visible.slug]);
    expect(body.items[0]).toMatchObject({ currency: "USD" });
  });

  it("filtra por slug de categoría y busca por nombre", async () => {
    const fixture = await createStore();
    const shoes = await createCategory(fixture, "Zapatos", "zapatos");
    await createCategory(fixture, "Maquillaje", "maquillaje");

    await createProduct(fixture, {
      name: "Sandalia roja",
      slug: "sandalia-roja",
      categoryId: shoes.id,
    });
    await createProduct(fixture, { name: "Labial rojo", slug: "labial-rojo" });
    await createProduct(fixture, { name: "Sandalia azul", slug: "sandalia-azul", isActive: false });

    const byCategory = await getJson(`/public/${fixture.slug}/products?category=zapatos`);
    const categoryBody = await readJson<{ items: { slug: string; categorySlug: string | null }[] }>(
      byCategory,
    );
    expect(categoryBody.items.map((item) => item.slug)).toEqual(["sandalia-roja"]);
    expect(categoryBody.items[0]?.categorySlug).toBe("zapatos");

    const bySearch = await getJson(`/public/${fixture.slug}/products?q=SANDALIA`);
    const searchBody = await readJson<{ total: number; items: { slug: string }[] }>(bySearch);
    expect(searchBody.total).toBe(1);
    expect(searchBody.items[0]?.slug).toBe("sandalia-roja");

    const unknownCategory = await getJson(`/public/${fixture.slug}/products?category=nope`);
    expect(unknownCategory.status).toBe(404);
    expect(await readJson(unknownCategory)).toMatchObject({
      error: { code: "NOT_FOUND", reason: "CATEGORY_NOT_FOUND" },
    });

    const badPage = await getJson(`/public/${fixture.slug}/products?page=abc`);
    expect(badPage.status).toBe(400);
  });

  it("devuelve la imagen principal con URLs de MEDIA_BASE_URL", async () => {
    const fixture = await createStore();
    const product = await createProduct(fixture, { name: "Con foto", slug: "con-foto" });

    const upload = await panelMultipart(
      fixture,
      `/panel/products/${product.id}/images`,
      productImageForm({ alt: "Sandalia" }),
    );
    expect(upload.status).toBe(201);
    const image = await readJson<{ fullUrl: string; thumbUrl: string }>(upload);

    const list = await getJson(`/public/${fixture.slug}/products`);
    const body = await readJson<{
      items: { image: { fullUrl: string; thumbUrl: string; alt: string } | null }[];
    }>(list);

    expect(body.items[0]?.image).toMatchObject({
      fullUrl: image.fullUrl,
      thumbUrl: image.thumbUrl,
      alt: "Sandalia",
    });
    expect(image.fullUrl.startsWith("http://127.0.0.1:9797/media/stores/")).toBe(true);
    expect(image.fullUrl.endsWith("-full.webp")).toBe(true);
    expect(image.thumbUrl.endsWith("-thumb.webp")).toBe(true);
  });

  it("construye whatsappUrl en cada card según whatsappNumber y plantilla, o null sin número", async () => {
    const withWhatsapp = await createStore({ whatsappNumber: "584121234567" });
    await createProduct(withWhatsapp, {
      name: "Sandalia roja",
      slug: "sandalia-roja",
      priceMinor: 2500,
    });

    const withTemplateList = await getJson(`/public/${withWhatsapp.slug}/products`);
    expect(withTemplateList.status).toBe(200);
    const withTemplateBody = await readJson<{
      items: { slug: string; whatsappUrl: string | null }[];
    }>(withTemplateList);
    const detailRes = await getJson(`/public/${withWhatsapp.slug}/products/sandalia-roja`);
    const detailBody = await readJson<{ whatsappUrl: string | null }>(detailRes);
    expect(withTemplateBody.items[0]?.whatsappUrl).toBe(detailBody.whatsappUrl);
    expect(withTemplateBody.items[0]?.whatsappUrl).toContain("https://wa.me/584121234567?text=");
    expect(decodeURIComponent(withTemplateBody.items[0]!.whatsappUrl!)).toContain("Sandalia roja");

    const clearTemplate = await panelRequest(withWhatsapp, "PATCH", "/panel/store", {
      whatsappMessageTemplate: null,
    });
    expect(clearTemplate.status).toBe(200);

    const noTemplateList = await getJson(`/public/${withWhatsapp.slug}/products`);
    const noTemplateBody = await readJson<{
      items: { whatsappUrl: string | null }[];
    }>(noTemplateList);
    expect(noTemplateBody.items[0]?.whatsappUrl).toBe("https://wa.me/584121234567");

    const withoutWhatsapp = await createStore();
    await createProduct(withoutWhatsapp, { name: "Sin WhatsApp", slug: "sin-whatsapp" });
    const withoutList = await getJson(`/public/${withoutWhatsapp.slug}/products`);
    expect(withoutList.status).toBe(200);
    const withoutBody = await readJson<{ items: { whatsappUrl: string | null }[] }>(withoutList);
    expect(withoutBody.items[0]?.whatsappUrl).toBeNull();
  });
});

interface PublicProductsBody {
  items: { slug: string; priceMinor: number }[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

async function seedLushop() {
  const fixture = await createStore({ slug: uniqueSlug("lushop"), currency: "USD" });
  const labs = await createCategory(fixture, "Labios", "labios");
  const rostro = await createCategory(fixture, "Rostro", "rostro");
  const ojos = await createCategory(fixture, "Ojos", "ojos");
  const mejillas = await createCategory(fixture, "Mejillas", "mejillas");
  const brochas = await createCategory(fixture, "Brochas", "brochas");

  const rows = [
    { name: "Máscara Alargadora Cacao", slug: "mascara-alargadora-cacao", priceMinor: 3500, categoryId: ojos.id },
    { name: "Labial Velvet Terracota", slug: "labial-velvet-terracota", priceMinor: 3800, categoryId: labs.id },
    { name: "Rubor en Crema Pétalo", slug: "rubor-crema-petalo", priceMinor: 4200, categoryId: mejillas.id },
    { name: "Base Sérum Luminosa FPS 25", slug: "base-serum-luminosa", priceMinor: 6400, categoryId: rostro.id },
    { name: "Set 3 Brochas Esenciales", slug: "set-3-brochas", priceMinor: 6800, categoryId: brochas.id },
    { name: "Paleta Sombras Espresso & Oro", slug: "paleta-sombras-espresso", priceMinor: 7900, categoryId: ojos.id },
  ];
  for (const row of rows) {
    await createProduct(fixture, row);
  }
  return fixture;
}

describe("GET /public/:slug/products?maxPrice=", () => {
  it("filtra por precio máximo inclusivo y respeta total, page y hasMore", async () => {
    const fixture = await seedLushop();

    const response = await getJson(`/public/${fixture.slug}/products?maxPrice=4200`);
    expect(response.status).toBe(200);
    const body = await readJson<PublicProductsBody>(response);

    expect(body.items.map((item) => item.slug)).toEqual([
      "mascara-alargadora-cacao",
      "labial-velvet-terracota",
      "rubor-crema-petalo",
    ]);
    expect(body.items.map((item) => item.priceMinor)).toEqual([3500, 3800, 4200]);
    expect(body).toMatchObject({ total: 3, page: 1, pageSize: 24, hasMore: false });
  });

  it("acepta maxPrice=0: vacío si no hay productos a 0 e incluye los de precio 0", async () => {
    const fixture = await seedLushop();

    const empty = await getJson(`/public/${fixture.slug}/products?maxPrice=0`);
    expect(empty.status).toBe(200);
    expect(await readJson<PublicProductsBody>(empty)).toMatchObject({ total: 0, items: [] });

    await createProduct(fixture, {
      name: "Muestra Gratis",
      slug: "muestra-gratis",
      priceMinor: 0,
    });
    const free = await getJson(`/public/${fixture.slug}/products?maxPrice=0`);
    const body = await readJson<PublicProductsBody>(free);
    expect(body.total).toBe(1);
    expect(body.items.map((item) => item.slug)).toEqual(["muestra-gratis"]);
  });

  it("combina maxPrice con category y q usando AND", async () => {
    const fixture = await seedLushop();

    const byCategory = await getJson(
      `/public/${fixture.slug}/products?category=ojos&maxPrice=4200`,
    );
    const categoryBody = await readJson<PublicProductsBody>(byCategory);
    expect(categoryBody.items.map((item) => item.slug)).toEqual(["mascara-alargadora-cacao"]);
    expect(categoryBody.total).toBe(1);

    const bySearch = await getJson(`/public/${fixture.slug}/products?q=labial&maxPrice=4200`);
    const searchBody = await readJson<PublicProductsBody>(bySearch);
    expect(searchBody.items.map((item) => item.slug)).toEqual(["labial-velvet-terracota"]);
    expect(searchBody.total).toBe(1);

    const noMatch = await getJson(`/public/${fixture.slug}/products?q=base&maxPrice=4200`);
    expect(noMatch.status).toBe(200);
    expect(await readJson<PublicProductsBody>(noMatch)).toMatchObject({ total: 0, items: [] });
  });

  it("aplica el filtro antes de paginar (30 en rango + 5 fuera)", async () => {
    const fixture = await createStore();
    for (let index = 0; index < 30; index += 1) {
      await createProduct(fixture, {
        name: `En rango ${index}`,
        slug: `en-rango-${index}`,
        priceMinor: 1000 + index,
      });
    }
    for (let index = 0; index < 5; index += 1) {
      await createProduct(fixture, {
        name: `Fuera ${index}`,
        slug: `fuera-${index}`,
        priceMinor: 5000 + index,
      });
    }

    const first = await getJson(`/public/${fixture.slug}/products?maxPrice=4200&page=1`);
    expect(first.status).toBe(200);
    const firstBody = await readJson<PublicProductsBody>(first);
    expect(firstBody.total).toBe(30);
    expect(firstBody.items).toHaveLength(24);
    expect(firstBody.hasMore).toBe(true);

    const second = await getJson(`/public/${fixture.slug}/products?maxPrice=4200&page=2`);
    const secondBody = await readJson<PublicProductsBody>(second);
    expect(secondBody.total).toBe(30);
    expect(secondBody.items).toHaveLength(6);
    expect(secondBody.hasMore).toBe(false);
    expect(
      [...firstBody.items, ...secondBody.items].every((item) => item.priceMinor <= 4200),
    ).toBe(true);
  });

  it("excluye inactivos/borrados, aísla por tienda y suspendida sigue en 404", async () => {
    const storeA = await createStore({ slug: uniqueSlug("tienda-max-a") });
    const storeB = await createStore({ slug: uniqueSlug("tienda-max-b") });
    await createProduct(storeA, { name: "Visible A", slug: "visible-a", priceMinor: 1000 });
    await createProduct(storeA, {
      name: "Oculto A",
      slug: "oculto-a",
      priceMinor: 1000,
      isActive: false,
    });
    const removed = await createProduct(storeA, {
      name: "Borrado A",
      slug: "borrado-a",
      priceMinor: 1000,
    });
    await panelRequest(storeA, "DELETE", `/panel/products/${removed.id}`);
    await createProduct(storeB, { name: "Visible B", slug: "visible-b", priceMinor: 1000 });

    const listA = await readJson<PublicProductsBody>(
      await getJson(`/public/${storeA.slug}/products?maxPrice=2000`),
    );
    expect(listA.items.map((item) => item.slug)).toEqual(["visible-a"]);
    expect(listA.total).toBe(1);

    const listB = await readJson<PublicProductsBody>(
      await getJson(`/public/${storeB.slug}/products?maxPrice=2000`),
    );
    expect(listB.items.map((item) => item.slug)).toEqual(["visible-b"]);
    expect(listB.total).toBe(1);

    await panelRequest(storeB, "POST", "/panel/store/suspend", { reason: "Prueba" });
    const suspended = await getJson(`/public/${storeB.slug}/products?maxPrice=2000`);
    expect(suspended.status).toBe(404);
  });

  it("rechaza maxPrice inválido con 400 VALIDATION_ERROR y details", async () => {
    const fixture = await seedLushop();

    for (const value of ["-1", "abc", "12.5", "100000001"]) {
      const response = await getJson(
        `/public/${fixture.slug}/products?maxPrice=${encodeURIComponent(value)}`,
      );
      expect(response.status, `maxPrice=${value}`).toBe(400);
      const body = await readJson<{
        error: {
          code: string;
          message: string;
          details: { path: string; message: string }[];
          requestId: string;
        };
      }>(response);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.message).toBeTruthy();
      expect(body.error.requestId).toBeTruthy();
      expect(body.error.details.some((detail) => detail.path === "maxPrice")).toBe(true);
    }
  });

  it("trata maxPrice vacío como ausente y mantiene el 404 de categoría inexistente", async () => {
    const fixture = await seedLushop();

    const all = await readJson<PublicProductsBody>(
      await getJson(`/public/${fixture.slug}/products`),
    );
    const empty = await getJson(`/public/${fixture.slug}/products?maxPrice=`);
    expect(empty.status).toBe(200);
    expect(await readJson<PublicProductsBody>(empty)).toMatchObject({
      total: all.total,
      items: all.items,
    });

    const unknownCategory = await getJson(
      `/public/${fixture.slug}/products?category=nope&maxPrice=4200`,
    );
    expect(unknownCategory.status).toBe(404);
    expect(await readJson(unknownCategory)).toMatchObject({
      error: { code: "NOT_FOUND", reason: "CATEGORY_NOT_FOUND" },
    });
  });
});

describe("GET /public/:slug/products/:productSlug", () => {
  it("devuelve la ficha con imágenes, categoría y enlace de WhatsApp", async () => {
    const fixture = await createStore({ whatsappNumber: "584121234567" });
    const category = await createCategory(fixture, "Zapatos", "zapatos");
    const product = await createProduct(fixture, {
      name: "Sandalia roja",
      slug: "sandalia-roja",
      description: "Sandalias cómodas",
      priceMinor: 2500,
      categoryId: category.id,
    });
    await panelMultipart(fixture, `/panel/products/${product.id}/images`, productImageForm());

    const response = await getJson(`/public/${fixture.slug}/products/sandalia-roja`);
    expect(response.status).toBe(200);
    const body = await readJson<{
      name: string;
      currency: string;
      description: string;
      category: { slug: string };
      images: { fullUrl: string; thumbUrl: string }[];
      whatsappUrl: string | null;
    }>(response);

    expect(body).toMatchObject({
      name: "Sandalia roja",
      currency: "USD",
      description: "Sandalias cómodas",
      category: { slug: "zapatos" },
    });
    expect(body.images).toHaveLength(1);
    expect(body.whatsappUrl).toContain("https://wa.me/584121234567?text=");
    expect(decodeURIComponent(body.whatsappUrl!)).toContain("Sandalia roja");
  });

  it("404 si el producto no existe, está oculto o fue borrado", async () => {
    const fixture = await createStore();
    expect((await getJson(`/public/${fixture.slug}/products/nada`)).status).toBe(404);

    const hidden = await createProduct(fixture, { name: "Oculto", slug: "oculto", isActive: false });
    expect((await getJson(`/public/${fixture.slug}/products/${hidden.slug}`)).status).toBe(404);

    const removed = await createProduct(fixture, { name: "Borrado", slug: "borrado" });
    await panelRequest(fixture, "DELETE", `/panel/products/${removed.id}`);
    expect((await getJson(`/public/${fixture.slug}/products/${removed.slug}`)).status).toBe(404);
  });

  it("no filtra el WhatsApp de otra tienda ni acepta el producto de otra tienda", async () => {
    const storeA = await createStore({
      whatsappNumber: "584121234567",
      email: "a@example.com",
      slug: "tienda-a",
    });
    const storeB = await createStore({ slug: "tienda-b" });
    await createProduct(storeA, { name: "Solo A", slug: "solo-a" });
    await createProduct(storeB, { name: "Solo B", slug: "solo-b" });

    expect((await getJson(`/public/${storeB.slug}/products/solo-a`)).status).toBe(404);

    const detail = await getJson(`/public/${storeA.slug}/products/solo-a`);
    expect(await readJson(detail)).toMatchObject({ whatsappUrl: expect.stringContaining("584121234567") });
    expect(await readJson(await getJson(`/public/${storeB.slug}/products/solo-b`))).toMatchObject({
      whatsappUrl: null,
    });
  });
});

describe("GET /public/:slug/sitemap", () => {
  it("lista solo categorías y productos vivos, con updatedAt", async () => {
    const fixture = await createStore();
    const category = await createCategory(fixture, "Zapatos", "zapatos");
    await createProduct(fixture, { name: "Visible", slug: "visible", categoryId: category.id });
    const removed = await createProduct(fixture, { name: "Borrado", slug: "borrado" });
    await panelRequest(fixture, "DELETE", `/panel/products/${removed.id}`);

    const response = await getJson(`/public/${fixture.slug}/sitemap`);
    expect(response.status).toBe(200);
    const body = await readJson<{
      categories: { slug: string; updatedAt: string }[];
      products: { slug: string; updatedAt: string }[];
    }>(response);

    expect(body.categories.map((entry) => entry.slug)).toEqual(["zapatos"]);
    expect(body.products.map((entry) => entry.slug)).toEqual(["visible"]);
    expect(Number.isNaN(Date.parse(body.products[0]!.updatedAt))).toBe(false);
  });

  it("404 si la tienda está suspendida", async () => {
    const fixture = await createStore();
    await panelRequest(fixture, "POST", "/panel/store/suspend", {});
    expect((await getJson(`/public/${fixture.slug}/sitemap`)).status).toBe(404);
    expect((await getJson(`/public/${fixture.slug}/hero`)).status).toBe(404);
    expect((await getJson(`/public/${fixture.slug}/products`)).status).toBe(404);
  });
});

describe("R2 local", () => {
  it("las keys de media viven bajo stores/<storeId>/", async () => {
    const fixture = await createStore();
    const product = await createProduct(fixture, { name: "Con foto", slug: "con-foto" });
    const upload = await panelMultipart(
      fixture,
      `/panel/products/${product.id}/images`,
      productImageForm(),
    );
    const image = await readJson<{ fullUrl: string }>(upload);
    const key = image.fullUrl.replace("http://127.0.0.1:9797/media/", "");

    expect(key.startsWith(`stores/${fixture.storeId}/products/${product.id}/`)).toBe(true);
    expect(await testEnv.MEDIA_BUCKET.get(key)).toBeTruthy();
  });
});

describe("POST /public/:slug/products/status", () => {
  it("devuelve estado active con datos frescos, inactive y deleted sin filtrar campos ocultos", async () => {
    const fixture = await createStore({ currency: "USD" });
    const withImage = await createProduct(fixture, {
      name: "Sandalia inicial",
      slug: "sandalia-inicial",
      priceMinor: 2500,
    });
    const upload = await panelMultipart(
      fixture,
      `/panel/products/${withImage.id}/images`,
      productImageForm({ alt: "Sandalia" }),
    );
    expect(upload.status).toBe(201);
    const uploadedImage = await readJson<{
      id: string;
      alt: string;
      width: number;
      height: number;
      sortOrder: number;
      fullUrl: string;
      thumbUrl: string;
    }>(upload);

    const updated = await panelRequest(fixture, "PATCH", `/panel/products/${withImage.id}`, {
      name: "Sandalia actualizada",
      priceMinor: 3100,
    });
    expect(updated.status).toBe(200);

    const withoutImage = await createProduct(fixture, {
      name: "Sin foto",
      slug: "sin-foto",
      priceMinor: 1500,
    });
    const inactive = await createProduct(fixture, {
      name: "Oculto",
      slug: "oculto",
      priceMinor: 9900,
      isActive: false,
    });
    const deleted = await createProduct(fixture, {
      name: "Borrado",
      slug: "borrado",
      priceMinor: 8800,
    });
    expect((await panelRequest(fixture, "DELETE", `/panel/products/${deleted.id}`)).status).toBe(
      204,
    );

    const response = await postJson(`/public/${fixture.slug}/products/status`, {
      ids: [withImage.id, withoutImage.id, inactive.id, deleted.id],
    });
    expect(response.status).toBe(200);
    const body = await readJson<{ items: Array<Record<string, unknown>> }>(response);

    expect(body.items).toEqual([
      {
        id: withImage.id,
        status: "active",
        name: "Sandalia actualizada",
        priceMinor: 3100,
        currency: "USD",
        image: uploadedImage,
      },
      {
        id: withoutImage.id,
        status: "active",
        name: "Sin foto",
        priceMinor: 1500,
        currency: "USD",
        image: null,
      },
      {
        id: inactive.id,
        status: "inactive",
      },
      {
        id: deleted.id,
        status: "deleted",
      },
    ]);
    expect(Object.keys(body.items[2]!).sort()).toEqual(["id", "status"]);
    expect(Object.keys(body.items[3]!).sort()).toEqual(["id", "status"]);
  });

  it("deduplica ids repetidos conservando el orden de primera aparición", async () => {
    const fixture = await createStore();
    const active = await createProduct(fixture, { name: "Activo", slug: "activo" });
    const inactive = await createProduct(fixture, {
      name: "Inactivo",
      slug: "inactivo",
      isActive: false,
    });

    const response = await postJson(`/public/${fixture.slug}/products/status`, {
      ids: [active.id, inactive.id, active.id, inactive.id],
    });
    expect(response.status).toBe(200);
    const body = await readJson<{ items: Array<{ id: string; status: string }> }>(response);
    expect(body.items.map((item) => ({ id: item.id, status: item.status }))).toEqual([
      { id: active.id, status: "active" },
      { id: inactive.id, status: "inactive" },
    ]);
  });

  it("acepta el tope de 100 ids y rechaza excedente, vacíos o payloads inválidos con 400", async () => {
    const fixture = await createStore();
    const active = await createProduct(fixture, { name: "Activo", slug: "activo", priceMinor: 1200 });

    const maxIds = [active.id, ...Array.from({ length: 99 }, (_, index) => `missing-${index}`)];
    const okMax = await postJson(`/public/${fixture.slug}/products/status`, { ids: maxIds });
    expect(okMax.status).toBe(200);
    const okBody = await readJson<{ items: Array<{ id: string; status: string }> }>(okMax);
    expect(okBody.items).toHaveLength(100);
    expect(okBody.items[0]).toMatchObject({ id: active.id, status: "active", priceMinor: 1200 });
    expect(okBody.items[99]).toEqual({ id: "missing-98", status: "deleted" });

    const invalidPayloads: unknown[] = [
      { ids: Array.from({ length: 101 }, (_, index) => `id-${index}`) },
      { ids: [] },
      { ids: [""] },
      { ids: ["   "] },
      { ids: [active.id], storeId: fixture.storeId },
      {},
    ];
    for (const payload of invalidPayloads) {
      const bad = await postJson(`/public/${fixture.slug}/products/status`, payload);
      expect(bad.status).toBe(400);
      const errBody = await readJson<{
        error: { code: string; details?: unknown[]; requestId: string };
      }>(bad);
      expect(errBody.error.code).toBe("VALIDATION_ERROR");
      expect(errBody.error.requestId).toBeTruthy();
    }

    const malformedJson = await api(`/public/${fixture.slug}/products/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    expect(malformedJson.status).toBe(400);
    expect(await readJson(malformedJson)).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });
  });

  it("aisla por tienda: ids inexistentes o de otra tienda responden deleted sin revelar pertenencia", async () => {
    const storeA = await createStore({ slug: uniqueSlug("cart-a") });
    const storeB = await createStore({ slug: uniqueSlug("cart-b") });

    const activeA = await createProduct(storeA, { name: "Producto A", slug: "producto-a" });
    const activeB = await createProduct(storeB, { name: "Secreto B", slug: "secreto-b" });
    const inactiveB = await createProduct(storeB, {
      name: "Oculto B",
      slug: "oculto-b",
      isActive: false,
    });

    const response = await postJson(`/public/${storeA.slug}/products/status`, {
      ids: [activeA.id, activeB.id, inactiveB.id, "id-que-no-existe"],
    });
    expect(response.status).toBe(200);
    const body = await readJson<{ items: Array<Record<string, unknown>> }>(response);

    expect(body.items).toEqual([
      {
        id: activeA.id,
        status: "active",
        name: "Producto A",
        priceMinor: 1999,
        currency: "USD",
        image: null,
      },
      { id: activeB.id, status: "deleted" },
      { id: inactiveB.id, status: "deleted" },
      { id: "id-que-no-existe", status: "deleted" },
    ]);
    expect(JSON.stringify(body)).not.toContain("Secreto B");
    expect(JSON.stringify(body)).not.toContain("Oculto B");
  });

  it("404 idéntico para tienda inexistente, suspendida, eliminada o slug reservado/inválido y 500 si D1 está corrupta", async () => {
    const missing = await postJson("/public/no-existe-esta-tienda/products/status", {
      ids: ["p1"],
    });
    expect(missing.status).toBe(404);
    const missingBody = await readJson<{ error: { code: string; message: string } }>(missing);

    const suspended = await createStore();
    const suspendedProduct = await createProduct(suspended, { name: "Item", slug: "item" });
    await panelRequest(suspended, "POST", "/panel/store/suspend", { reason: "Prueba" });
    const suspendedRes = await postJson(`/public/${suspended.slug}/products/status`, {
      ids: [suspendedProduct.id],
    });
    expect(suspendedRes.status).toBe(404);
    const suspendedBody = await readJson<{ error: { code: string; message: string } }>(
      suspendedRes,
    );
    expect({ code: suspendedBody.error.code, message: suspendedBody.error.message }).toEqual({
      code: missingBody.error.code,
      message: missingBody.error.message,
    });

    const deleted = await createStore();
    await panelRequest(deleted, "DELETE", "/panel/store", {
      password: deleted.password,
      confirmSlug: deleted.slug,
    });
    const deletedRes = await postJson(`/public/${deleted.slug}/products/status`, {
      ids: ["p1"],
    });
    expect(deletedRes.status).toBe(404);
    const deletedBody = await readJson<{ error: { code: string; message: string } }>(deletedRes);
    expect({ code: deletedBody.error.code, message: deletedBody.error.message }).toEqual({
      code: missingBody.error.code,
      message: missingBody.error.message,
    });

    expect((await postJson("/public/www/products/status", { ids: ["p1"] })).status).toBe(404);
    expect((await postJson("/public/-mal-/products/status", { ids: ["p1"] })).status).toBe(404);

    const corrupted = await createStore();
    await testEnv.DB.prepare("UPDATE store SET theme_id = 'no-existe' WHERE id = ?")
      .bind(corrupted.storeId)
      .run();
    const corruptedRes = await postJson(`/public/${corrupted.slug}/products/status`, {
      ids: ["p1"],
    });
    expect(corruptedRes.status).toBe(500);
    expect(await readJson(corruptedRes)).toMatchObject({ error: { code: "INTERNAL" } });
  });
});
