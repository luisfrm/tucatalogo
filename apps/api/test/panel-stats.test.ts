import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { panelStatsSchema } from "@tucatalogo/types";
import type { PanelStats } from "@tucatalogo/types";

import { testEnv } from "./env";
import {
  STORE_PASSWORD,
  createAdminSession,
  createStore,
  createStoreMember,
  panelRequest,
  readJson,
  resetAdminRealm,
  type StoreFixture,
} from "./fixtures";
import { api } from "./helpers";

/**
 * Reloj fijo (solo `Date`; el test y el handler comparten isolate vía
 * `SELF.fetch`), a un instante de la medianoche UTC: los días esperados y los
 * del handler no pueden divergir aunque la ejecución cruce la medianoche real.
 */
const FIXED_NOW = Date.parse("2026-12-22T23:59:59.900Z");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXED_NOW);
  await resetAdminRealm();
});

afterEach(() => {
  vi.useRealTimers();
});

const DAY_MS = 86_400_000;
const zero = { productViews: 0, addToCart: 0, whatsappOrders: 0 };

/** UTC day `YYYY-MM-DD`, `offset` days before the fixed "today" (2026-12-22). */
function dayAgo(offset: number): string {
  return new Date(FIXED_NOW - offset * DAY_MS).toISOString().slice(0, 10);
}

async function insertProduct(
  storeId: string,
  name: string,
  options: { isDeleted?: boolean; isActive?: boolean } = {},
): Promise<string> {
  const id = crypto.randomUUID();
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id.slice(0, 6)}`;
  const now = Date.now();
  await testEnv.DB.prepare(
    "INSERT INTO product (id, store_id, category_id, name, slug, description, price_minor, is_active, is_deleted, sort_order, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, NULL, 1000, ?, ?, 0, ?, ?)",
  )
    .bind(id, storeId, name, slug, options.isActive === false ? 0 : 1, options.isDeleted ? 1 : 0, now, now)
    .run();
  return id;
}

async function insertImage(productId: string, r2Key: string, sortOrder: number): Promise<void> {
  await testEnv.DB.prepare(
    "INSERT INTO product_image (id, product_id, r2_key, alt, width, height, sort_order, created_at) VALUES (?, ?, ?, 'alt', 1600, 1600, ?, ?)",
  )
    .bind(crypto.randomUUID(), productId, r2Key, sortOrder, Date.now())
    .run();
}

async function insertStats(
  storeId: string,
  productId: string,
  date: string,
  counts: [number, number, number],
): Promise<void> {
  const now = Date.now();
  await testEnv.DB.prepare(
    "INSERT INTO product_stats_daily (id, store_id, product_id, date, product_views, add_to_cart, whatsapp_orders, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(crypto.randomUUID(), storeId, productId, date, counts[0], counts[1], counts[2], now, now)
    .run();
}

async function countStats(storeId: string): Promise<number> {
  const row = await testEnv.DB.prepare(
    "SELECT COUNT(*) AS total FROM product_stats_daily WHERE store_id = ?",
  )
    .bind(storeId)
    .first<{ total: number }>();
  return Number(row?.total);
}

async function getStats(fixture: StoreFixture, period: string): Promise<PanelStats> {
  const response = await panelRequest(fixture, "GET", `/panel/stats?period=${period}`);
  expect(response.status).toBe(200);
  const body = await readJson<PanelStats>(response);
  expect(panelStatsSchema.safeParse(body).success).toBe(true);
  return body;
}

describe("GET /panel/stats", () => {
  it("tienda sin filas: 200 con totales 0, daily completo con ceros y top vacío", async () => {
    const owner = await createStore();

    for (const [period, length] of [
      ["7d", 7],
      ["30d", 30],
    ] as const) {
      const stats = await getStats(owner, period);
      expect(stats.period).toBe(period);
      expect(stats.to).toBe("2026-12-22");
      expect(stats.to).toBe(dayAgo(0));
      expect(stats.from).toBe(dayAgo(length - 1));
      expect(stats.totals).toEqual(zero);
      expect(stats.previousTotals).toEqual(zero);
      expect(stats.daily).toHaveLength(length);
      expect(stats.daily.map((day) => day.date)).toEqual(
        Array.from({ length }, (_, index) => dayAgo(length - 1 - index)),
      );
      expect(stats.daily.every((day) => day.productViews === 0 && day.addToCart === 0 && day.whatsappOrders === 0)).toBe(
        true,
      );
      expect(stats.topProducts).toEqual([]);
    }
  });

  it("agrega totales, periodo anterior, serie diaria y top 5 ordenado por vistas", async () => {
    const owner = await createStore();
    const storeId = owner.storeId;

    const sandalia = await insertProduct(storeId, "Sandalia");
    const bota = await insertProduct(storeId, "Bota");
    const labial = await insertProduct(storeId, "Labial", { isActive: false });
    const base = await insertProduct(storeId, "Base");
    const rimel = await insertProduct(storeId, "Rimel");
    const sombra = await insertProduct(storeId, "Sombra");
    const borrado = await insertProduct(storeId, "Borrado", { isDeleted: true });
    await insertImage(sandalia, `stores/${storeId}/products/${sandalia}/second`, 1);
    await insertImage(sandalia, `stores/${storeId}/products/${sandalia}/first`, 0);

    // Periodo actual (7d = hoy y 6 días atrás).
    await insertStats(storeId, sandalia, dayAgo(0), [10, 3, 1]);
    await insertStats(storeId, sandalia, dayAgo(6), [5, 1, 0]);
    await insertStats(storeId, bota, dayAgo(2), [8, 2, 2]);
    await insertStats(storeId, labial, dayAgo(2), [8, 1, 0]);
    await insertStats(storeId, base, dayAgo(3), [4, 0, 0]);
    await insertStats(storeId, rimel, dayAgo(3), [3, 0, 0]);
    await insertStats(storeId, sombra, dayAgo(4), [1, 0, 0]);
    await insertStats(storeId, borrado, dayAgo(1), [50, 0, 0]);
    // Periodo anterior (7 a 13 días atrás) y fuera de ambos.
    await insertStats(storeId, sandalia, dayAgo(7), [2, 1, 1]);
    await insertStats(storeId, bota, dayAgo(13), [1, 0, 0]);
    await insertStats(storeId, bota, dayAgo(14), [100, 100, 100]);

    const stats = await getStats(owner, "7d");

    expect(stats.totals).toEqual({ productViews: 89, addToCart: 7, whatsappOrders: 3 });
    expect(stats.previousTotals).toEqual({ productViews: 3, addToCart: 1, whatsappOrders: 1 });
    expect(stats.daily).toHaveLength(7);
    const byDate = new Map(stats.daily.map((day) => [day.date, day]));
    expect(byDate.get(dayAgo(0))).toEqual({ date: dayAgo(0), productViews: 10, addToCart: 3, whatsappOrders: 1 });
    expect(byDate.get(dayAgo(1))).toEqual({ date: dayAgo(1), productViews: 50, addToCart: 0, whatsappOrders: 0 });
    expect(byDate.get(dayAgo(2))).toEqual({ date: dayAgo(2), productViews: 16, addToCart: 3, whatsappOrders: 2 });
    expect(byDate.get(dayAgo(5))).toEqual({ date: dayAgo(5), ...zero });
    expect(byDate.get(dayAgo(6))).toEqual({ date: dayAgo(6), productViews: 5, addToCart: 1, whatsappOrders: 0 });

    // Top 5: sin el producto borrado; empate de vistas (bota/labial) por añadidos al carrito.
    expect(stats.topProducts.map((product) => product.productId)).toEqual([sandalia, bota, labial, base, rimel]);
    expect(stats.topProducts[0]).toMatchObject({
      name: "Sandalia",
      productViews: 15,
      addToCart: 4,
      whatsappOrders: 1,
    });
    expect(stats.topProducts[0]?.thumbUrl).toBe(
      `http://127.0.0.1:9797/media/stores/${storeId}/products/${sandalia}/first-thumb.webp`,
    );
    expect(stats.topProducts[1]?.thumbUrl).toBeNull();

    const thirty = await getStats(owner, "30d");
    expect(thirty.daily).toHaveLength(30);
    expect(thirty.totals).toEqual({ productViews: 192, addToCart: 108, whatsappOrders: 104 });
  });

  it("aislamiento: no mezcla filas de otra tienda en totales, daily ni top", async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    const productA = await insertProduct(storeA.storeId, "Propio");
    const productB = await insertProduct(storeB.storeId, "Ajeno");
    await insertStats(storeA.storeId, productA, dayAgo(1), [2, 1, 0]);
    await insertStats(storeB.storeId, productB, dayAgo(1), [40, 20, 10]);
    await insertStats(storeB.storeId, productB, dayAgo(8), [40, 20, 10]);

    const statsA = await getStats(storeA, "7d");
    expect(statsA.totals).toEqual({ productViews: 2, addToCart: 1, whatsappOrders: 0 });
    expect(statsA.previousTotals).toEqual(zero);
    expect(statsA.daily.find((day) => day.date === dayAgo(1))).toEqual({
      date: dayAgo(1),
      productViews: 2,
      addToCart: 1,
      whatsappOrders: 0,
    });
    expect(statsA.topProducts.map((product) => product.productId)).toEqual([productA]);

    const statsB = await getStats(storeB, "7d");
    expect(statsB.totals).toEqual({ productViews: 40, addToCart: 20, whatsappOrders: 10 });
    expect(statsB.topProducts.map((product) => product.productId)).toEqual([productB]);

    // Una query con storeId no cambia la tienda: se rechaza como entrada inválida.
    const injected = await panelRequest(storeA, "GET", `/panel/stats?period=7d&storeId=${storeB.storeId}`);
    expect(injected.status).toBe(400);
  });

  it("period ausente o inválido → 400 VALIDATION_ERROR (nunca 500)", async () => {
    const owner = await createStore();
    for (const query of ["", "?period=", "?period=3d", "?period=7D", "?period=7"]) {
      const response = await panelRequest(owner, "GET", `/panel/stats${query}`);
      expect(response.status, query).toBe(400);
      const body = await readJson<{ error: { code: string; requestId: string } }>(response);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.requestId).toEqual(expect.any(String));
    }
  });

  it("owner, editor y reader leen (dashboard:read); sesión de otra tienda → 403 STORE_MISMATCH", async () => {
    const owner = await createStore();
    const editor = await createStoreMember(owner, "editor");
    const reader = await createStoreMember(owner, "reader");
    const other = await createStore();

    for (const member of [owner, editor, reader]) {
      const response = await panelRequest(member, "GET", "/panel/stats?period=7d");
      expect(response.status).toBe(200);
    }

    const crossed = await api("/panel/stats?period=7d", {
      headers: { cookie: other.cookie, "x-store-slug": owner.slug },
    });
    expect(crossed.status).toBe(403);
    expect(await readJson(crossed)).toMatchObject({ error: { code: "FORBIDDEN", reason: "STORE_MISMATCH" } });
  });

  it("borrar la tienda (hard delete) elimina sus agregados y conserva los de otra tienda", async () => {
    const owner = await createStore();
    const other = await createStore();
    const product = await insertProduct(owner.storeId, "Sandalia");
    const otherProduct = await insertProduct(other.storeId, "Bota");
    await insertStats(owner.storeId, product, dayAgo(1), [3, 2, 1]);
    await insertStats(other.storeId, otherProduct, dayAgo(1), [1, 0, 0]);

    const deleted = await panelRequest(owner, "DELETE", "/panel/store", {
      password: STORE_PASSWORD,
      confirmSlug: owner.slug,
    });
    expect(deleted.status).toBe(204);
    expect(await countStats(owner.storeId)).toBe(0);
    expect(await countStats(other.storeId)).toBe(1);
  });

  it("reino console o sin sesión → 401", async () => {
    const owner = await createStore();
    const admin = await createAdminSession();

    const asAdmin = await api("/panel/stats?period=7d", {
      headers: { cookie: admin.cookie, "x-store-slug": owner.slug },
    });
    expect(asAdmin.status).toBe(401);

    const anonymous = await api("/panel/stats?period=7d", { headers: { "x-store-slug": owner.slug } });
    expect(anonymous.status).toBe(401);
  });
});
