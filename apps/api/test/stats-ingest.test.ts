import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { STATS_EVENT_BATCH_MAX } from "@tucatalogo/types";
import type { StatsEvent } from "@tucatalogo/types";

import { testEnv } from "./env";
import { createStore, panelRequest, readJson, resetAdminRealm } from "./fixtures";
import { api, withEnv, type ApiErrorBody } from "./helpers";

/**
 * POST /public/:slug/events (E06, issue #153): ingesta pre-agregada hacia
 * Workers Analytics Engine. El binding real se sustituye por un doble que
 * guarda los data points: los tests no tocan la red.
 */

beforeEach(async () => {
  await resetAdminRealm();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeDataset(): { dataset: AnalyticsEngineDataset; points: AnalyticsEngineDataPoint[] } {
  const points: AnalyticsEngineDataPoint[] = [];
  return {
    points,
    dataset: {
      writeDataPoint(point?: AnalyticsEngineDataPoint) {
        if (point) points.push(point);
      },
    },
  };
}

async function insertProduct(storeId: string, options: { isDeleted?: boolean } = {}): Promise<string> {
  const id = crypto.randomUUID();
  const now = Date.now();
  await testEnv.DB.prepare(
    "INSERT INTO product (id, store_id, category_id, name, slug, description, price_minor, is_active, is_deleted, sort_order, created_at, updated_at) VALUES (?, ?, NULL, 'Producto', ?, NULL, 1000, 1, ?, 0, ?, ?)",
  )
    .bind(id, storeId, `p-${id.slice(0, 8)}`, options.isDeleted ? 1 : 0, now, now)
    .run();
  return id;
}

function sendEvents(slug: string, body: unknown, headers: Record<string, string> = {}) {
  return api(`/public/${slug}/events`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function sortPoints(points: AnalyticsEngineDataPoint[]) {
  return [...points].sort((a, b) => String(a.blobs).localeCompare(String(b.blobs)));
}

describe("POST /public/:slug/events", () => {
  it("pre-agrega por (producto, evento) y escribe un data point por par con storeId del slug", async () => {
    const store = await createStore();
    const first = await insertProduct(store.storeId);
    const second = await insertProduct(store.storeId);
    const { dataset, points } = fakeDataset();

    const events: StatsEvent[] = [
      { type: "product_view", productId: first },
      { type: "product_view", productId: first },
      { type: "product_view", productId: first },
      { type: "add_to_cart", productId: first },
      { type: "product_view", productId: second },
      { type: "whatsapp_order", productId: second },
      { type: "product_view", productId: second },
    ];

    const response = await withEnv({ STATS_EVENTS: dataset }, () =>
      sendEvents(store.slug, { events }),
    );

    expect(response.status).toBe(202);
    expect(await readJson(response)).toEqual({ ok: true });
    expect(sortPoints(points)).toEqual(
      sortPoints([
        { indexes: [store.storeId], blobs: [first, "product_view"], doubles: [3] },
        { indexes: [store.storeId], blobs: [first, "add_to_cart"], doubles: [1] },
        { indexes: [store.storeId], blobs: [second, "product_view"], doubles: [2] },
        { indexes: [store.storeId], blobs: [second, "whatsapp_order"], doubles: [1] },
      ]),
    );
  });

  it("acepta productos inactivos de la tienda (siguen existiendo)", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    await testEnv.DB.prepare("UPDATE product SET is_active = 0 WHERE id = ?").bind(product).run();
    const { dataset, points } = fakeDataset();

    const response = await withEnv({ STATS_EVENTS: dataset }, () =>
      sendEvents(store.slug, { events: [{ type: "add_to_cart", productId: product }] }),
    );

    expect(response.status).toBe(202);
    expect(points).toHaveLength(1);
  });

  it("no guarda datos personales: ni IP, ni cookies, ni user-agent en los data points ni en los logs", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    const { dataset, points } = fakeDataset();
    const logs: string[] = [];
    for (const method of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      });
    }

    const response = await withEnv({ STATS_EVENTS: dataset }, () =>
      sendEvents(
        store.slug,
        { events: [{ type: "product_view", productId: product }] },
        {
          "x-client-ip": "203.0.113.77",
          "user-agent": "AgenteSecreto/9.9",
          cookie: "store.session_token=cookie-secreta",
        },
      ),
    );

    expect(response.status).toBe(202);
    const serialized = JSON.stringify(points) + logs.join("\n");
    for (const secret of ["203.0.113.77", "AgenteSecreto", "cookie-secreta"]) {
      expect(serialized).not.toContain(secret);
    }
    expect(points).toEqual([{ indexes: [store.storeId], blobs: [product, "product_view"], doubles: [1] }]);
  });

  it(`lote de más de ${STATS_EVENT_BATCH_MAX} eventos → 400 VALIDATION_ERROR sin escribir`, async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    const { dataset, points } = fakeDataset();
    const events = Array.from({ length: STATS_EVENT_BATCH_MAX + 1 }, () => ({
      type: "product_view",
      productId: product,
    }));

    const response = await withEnv({ STATS_EVENTS: dataset }, () => sendEvents(store.slug, { events }));

    expect(response.status).toBe(400);
    expect((await readJson<ApiErrorBody>(response)).error.code).toBe("VALIDATION_ERROR");
    expect(points).toEqual([]);
  });

  it("body no JSON, vacío, tipo desconocido o con storeId → 400, nunca 500", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    const { dataset, points } = fakeDataset();

    const bodies: unknown[] = [
      "esto no es json",
      { events: [] },
      { events: [{ type: "compra", productId: product }] },
      { events: [{ type: "product_view", productId: "no-es-un-id" }] },
      { events: [{ type: "product_view", productId: product }], storeId: store.storeId },
      { events: [{ type: "product_view", productId: product, ip: "1.2.3.4" }] },
    ];

    for (const body of bodies) {
      const response = await withEnv({ STATS_EVENTS: dataset }, () => sendEvents(store.slug, body));
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect((await readJson<ApiErrorBody>(response)).error.code).toBe("VALIDATION_ERROR");
    }
    expect(points).toEqual([]);
  });

  it("todo o nada: un producto de otra tienda, inexistente o borrado → 400 sin escribir", async () => {
    const store = await createStore();
    const other = await createStore();
    const own = await insertProduct(store.storeId);
    const foreign = await insertProduct(other.storeId);
    const removed = await insertProduct(store.storeId, { isDeleted: true });
    const { dataset, points } = fakeDataset();

    for (const bad of [foreign, removed, crypto.randomUUID()]) {
      const response = await withEnv({ STATS_EVENTS: dataset }, () =>
        sendEvents(store.slug, {
          events: [
            { type: "product_view", productId: own },
            { type: "add_to_cart", productId: bad },
          ],
        }),
      );
      expect(response.status).toBe(400);
      expect((await readJson<ApiErrorBody>(response)).error.code).toBe("VALIDATION_ERROR");
    }
    expect(points).toEqual([]);
  });

  it("la validación de productos lee D1 en una sola consulta por lote", async () => {
    const store = await createStore();
    const ids = await Promise.all(Array.from({ length: 5 }, () => insertProduct(store.storeId)));
    const { dataset } = fakeDataset();
    const prepare = vi.spyOn(testEnv.DB, "prepare");

    const response = await withEnv({ STATS_EVENTS: dataset }, () =>
      sendEvents(store.slug, {
        events: ids.map((productId) => ({ type: "product_view", productId })),
      }),
    );

    expect(response.status).toBe(202);
    const productQueries = prepare.mock.calls.filter(([query]) => /from\s+"product"/i.test(String(query)));
    expect(productQueries).toHaveLength(1);
  });

  it("tienda suspendida o inexistente → 404 uniforme sin escribir", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    await panelRequest(store, "POST", "/panel/store/suspend", { reason: "Prueba" });
    const { dataset, points } = fakeDataset();
    const body = { events: [{ type: "product_view", productId: product }] };

    const suspended = await withEnv({ STATS_EVENTS: dataset }, () => sendEvents(store.slug, body));
    const missing = await withEnv({ STATS_EVENTS: dataset }, () =>
      sendEvents("no-existe-esta-tienda", body),
    );

    expect(suspended.status).toBe(404);
    expect(missing.status).toBe(404);
    const suspendedBody = await readJson<ApiErrorBody>(suspended);
    const missingBody = await readJson<ApiErrorBody>(missing);
    expect(suspendedBody.error.message).toBe(missingBody.error.message);
    expect(points).toEqual([]);
  });

  it("sin binding de Analytics Engine → 503 + log, sin fallback", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });

    const response = await withEnv({ STATS_EVENTS: undefined }, () =>
      sendEvents(store.slug, { events: [{ type: "product_view", productId: product }] }),
    );

    expect(response.status).toBe(503);
    const body = await readJson<ApiErrorBody>(response);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(errors.join("\n")).toContain("STATS_EVENTS");
    expect(errors.join("\n")).toContain(body.error.requestId);
  });

  it("la ingesta funciona aunque falte la configuración de lectura del cron", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    const { dataset, points } = fakeDataset();

    const response = await withEnv(
      { STATS_EVENTS: dataset, ANALYTICS_READ_TOKEN: undefined, ANALYTICS_ACCOUNT_ID: undefined },
      () => sendEvents(store.slug, { events: [{ type: "whatsapp_order", productId: product }] }),
    );

    expect(response.status).toBe(202);
    expect(points).toHaveLength(1);
  });
});
