import {
  createExecutionContext,
  createScheduledController,
  waitOnExecutionContext,
} from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDb } from "@tucatalogo/db";

import worker from "../src/index";
import { aggregateStats } from "../src/services/stats-aggregate";
import { testEnv, type TestEnv } from "./env";
import { createStore, resetAdminRealm } from "./fixtures";

/**
 * Cron horario de estadísticas (E06, issue #153): consulta la SQL API de
 * Analytics Engine y sobrescribe los dos últimos días UTC en
 * `product_stats_daily`. El `fetch` a la SQL API se simula: sin red.
 */

const NOW = new Date("2026-12-22T10:00:00.000Z");
const TODAY = "2026-12-22";
const YESTERDAY = "2026-12-21";
const ACCOUNT_ID = "0123456789abcdef0123456789abcdef";
const TOKEN = "token-de-lectura-super-secreto";
const DATASET = "tucatalogo_stats_test";

interface AeRow {
  storeId: string;
  productId: string;
  eventType: string;
  day: string;
  total: number | string;
}

function config(overrides: Partial<TestEnv> = {}): TestEnv {
  return {
    ...testEnv,
    ANALYTICS_ACCOUNT_ID: ACCOUNT_ID,
    ANALYTICS_DATASET: DATASET,
    ANALYTICS_READ_TOKEN: TOKEN,
    ...overrides,
  } as TestEnv;
}

function sqlApi(response: { status?: number; body: unknown }) {
  const calls: { url: string; method: string; authorization: string | null; body: string }[] = [];
  const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.push({
      url: request.url,
      method: request.method,
      authorization: request.headers.get("authorization"),
      body: await request.text(),
    });
    return new Response(
      typeof response.body === "string" ? response.body : JSON.stringify(response.body),
      { status: response.status ?? 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;
  return { fetchStub, calls };
}

function aeBody(rows: AeRow[]) {
  return {
    meta: [
      { name: "storeId", type: "String" },
      { name: "productId", type: "String" },
      { name: "eventType", type: "String" },
      { name: "day", type: "String" },
      { name: "total", type: "Float64" },
    ],
    data: rows,
    rows: rows.length,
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

async function insertStats(
  storeId: string,
  productId: string,
  date: string,
  counts: [number, number, number],
): Promise<void> {
  await testEnv.DB.prepare(
    "INSERT INTO product_stats_daily (id, store_id, product_id, date, product_views, add_to_cart, whatsapp_orders, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(crypto.randomUUID(), storeId, productId, date, counts[0], counts[1], counts[2], 1, 1)
    .run();
}

async function statsOf(storeId: string) {
  const { results } = await testEnv.DB.prepare(
    "SELECT product_id AS productId, date, product_views AS productViews, add_to_cart AS addToCart, whatsapp_orders AS whatsappOrders FROM product_stats_daily WHERE store_id = ? ORDER BY product_id, date",
  )
    .bind(storeId)
    .all<{ productId: string; date: string; productViews: number; addToCart: number; whatsappOrders: number }>();
  return results;
}

function run(env: TestEnv, fetchStub: typeof fetch, now: Date = NOW) {
  return aggregateStats(env, createDb(env.DB), { fetch: fetchStub, now, requestId: "cron-test" });
}

function captureErrors(): string[] {
  const errors: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errors.push(args.map(String).join(" "));
  });
  return errors;
}

beforeEach(async () => {
  await resetAdminRealm();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("cron de estadísticas: consulta a la SQL API", () => {
  it("hace UNA consulta POST con Bearer, agregando con _sample_interval por tienda, producto, evento y día UTC", async () => {
    const { fetchStub, calls } = sqlApi({ body: aeBody([]) });

    await run(config(), fetchStub);

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/analytics_engine/sql`,
    );
    expect(call?.method).toBe("POST");
    expect(call?.authorization).toBe(`Bearer ${TOKEN}`);
    const query = call?.body ?? "";
    expect(query).toContain(`FROM ${DATASET}`);
    expect(query).toContain("SUM(_sample_interval * double1)");
    // Ventana [ayer 00:00, mañana 00:00) en UTC explícito, también al formatear el día.
    expect(query).toContain(`timestamp >= toDateTime('${YESTERDAY} 00:00:00', 'Etc/UTC')`);
    expect(query).toContain(`timestamp < toDateTime('2026-12-23 00:00:00', 'Etc/UTC')`);
    expect(query).toContain("formatDateTime(timestamp, '%Y-%m-%d', 'Etc/UTC')");
    expect(query).toMatch(/GROUP BY storeId, productId, eventType, day/);
    expect(query).toContain("FORMAT JSON");
  });
});

describe("cron de estadísticas: escritura en D1", () => {
  it("sobrescribe los dos últimos días por (tienda, producto, día) con los tres conteos", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    // Valor previo mayor: el cron fija el valor de AE, no suma.
    await insertStats(store.storeId, product, TODAY, [99, 99, 99]);

    const { fetchStub } = sqlApi({
      body: aeBody([
        { storeId: store.storeId, productId: product, eventType: "product_view", day: TODAY, total: 5 },
        { storeId: store.storeId, productId: product, eventType: "add_to_cart", day: TODAY, total: "2" },
        { storeId: store.storeId, productId: product, eventType: "whatsapp_order", day: YESTERDAY, total: 1 },
      ]),
    });

    await run(config(), fetchStub);

    expect(await statsOf(store.storeId)).toEqual([
      { productId: product, date: YESTERDAY, productViews: 0, addToCart: 0, whatsappOrders: 1 },
      { productId: product, date: TODAY, productViews: 5, addToCart: 2, whatsappOrders: 0 },
    ]);
  });

  it("es idempotente: dos ejecuciones seguidas dejan los mismos valores", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    const { fetchStub } = sqlApi({
      body: aeBody([
        { storeId: store.storeId, productId: product, eventType: "product_view", day: TODAY, total: 7 },
        { storeId: store.storeId, productId: product, eventType: "add_to_cart", day: YESTERDAY, total: 3 },
      ]),
    });

    await run(config(), fetchStub);
    const first = await statsOf(store.storeId);
    await run(config(), fetchStub);

    expect(await statsOf(store.storeId)).toEqual(first);
    expect(first).toHaveLength(2);
  });

  it("omite sin fallar filas de productos inexistentes o de otra tienda; conserva los borrados lógicos", async () => {
    const store = await createStore();
    const other = await createStore();
    const own = await insertProduct(store.storeId);
    const removed = await insertProduct(store.storeId, { isDeleted: true });
    const foreign = await insertProduct(other.storeId);

    const { fetchStub } = sqlApi({
      body: aeBody([
        { storeId: store.storeId, productId: own, eventType: "product_view", day: TODAY, total: 4 },
        { storeId: store.storeId, productId: removed, eventType: "product_view", day: TODAY, total: 1 },
        { storeId: store.storeId, productId: foreign, eventType: "product_view", day: TODAY, total: 8 },
        { storeId: store.storeId, productId: crypto.randomUUID(), eventType: "add_to_cart", day: TODAY, total: 2 },
        { storeId: crypto.randomUUID(), productId: own, eventType: "add_to_cart", day: TODAY, total: 6 },
      ]),
    });

    await run(config(), fetchStub);

    const rows = await statsOf(store.storeId);
    expect(rows.map((row) => [row.productId, row.productViews, row.addToCart]).sort()).toEqual(
      [
        [own, 4, 0],
        [removed, 1, 0],
      ].sort(),
    );
    expect(await statsOf(other.storeId)).toEqual([]);
  });

  it("un evento del día siguiente (borde de medianoche) no aborta la ejecución ni se escribe", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    const { fetchStub } = sqlApi({
      body: aeBody([
        { storeId: store.storeId, productId: product, eventType: "product_view", day: TODAY, total: 2 },
        { storeId: store.storeId, productId: product, eventType: "product_view", day: "2026-12-23", total: 5 },
      ]),
    });

    const result = await run(config(), fetchStub);

    expect(await statsOf(store.storeId)).toEqual([
      { productId: product, date: TODAY, productViews: 2, addToCart: 0, whatsappOrders: 0 },
    ]);
    expect(result.written).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it("escribe en varios bloques multi-fila (≤ 100 parámetros) y sigue siendo idempotente", async () => {
    const store = await createStore();
    const products = await Promise.all(Array.from({ length: 15 }, () => insertProduct(store.storeId)));
    const rows: AeRow[] = products.flatMap((productId, index) => [
      { storeId: store.storeId, productId, eventType: "product_view", day: TODAY, total: index + 1 },
      { storeId: store.storeId, productId, eventType: "add_to_cart", day: YESTERDAY, total: index + 2 },
    ]);
    const { fetchStub } = sqlApi({ body: aeBody(rows) });
    const prepare = vi.spyOn(testEnv.DB, "prepare");

    await run(config(), fetchStub);
    const inserts = prepare.mock.calls
      .map(([query]) => String(query))
      .filter((query) => /^insert into "product_stats_daily"/i.test(query));
    const first = await statsOf(store.storeId);
    await run(config(), fetchStub);

    // 30 filas (15 productos × 2 días) a 9 parámetros → bloques de 11 filas: 3 sentencias.
    expect(inserts).toHaveLength(3);
    for (const query of inserts) {
      expect((query.match(/\?/g) ?? []).length).toBeLessThanOrEqual(100);
    }
    expect(first).toHaveLength(30);
    expect(await statsOf(store.storeId)).toEqual(first);
    const viewsOf = new Map(first.filter((row) => row.date === TODAY).map((row) => [row.productId, row.productViews]));
    products.forEach((productId, index) => expect(viewsOf.get(productId)).toBe(index + 1));
  });

  it("29 de febrero: la purga hace clamp al último día del mes de hace 12 meses", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    await insertStats(store.storeId, product, "2027-02-27", [1, 1, 1]);
    await insertStats(store.storeId, product, "2027-02-28", [2, 2, 2]);
    await insertStats(store.storeId, product, "2027-03-01", [3, 3, 3]);
    const { fetchStub } = sqlApi({ body: aeBody([]) });

    const result = await run(config(), fetchStub, new Date("2028-02-29T10:00:00.000Z"));

    expect(result.purgeBefore).toBe("2027-02-28");
    expect((await statsOf(store.storeId)).map((row) => row.date)).toEqual(["2027-02-28", "2027-03-01"]);
  });

  it("purga en la misma ejecución las filas de más de 12 meses", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    await insertStats(store.storeId, product, "2025-12-21", [1, 1, 1]);
    await insertStats(store.storeId, product, "2025-12-22", [2, 2, 2]);
    await insertStats(store.storeId, product, "2026-01-15", [3, 3, 3]);
    const { fetchStub } = sqlApi({ body: aeBody([]) });

    await run(config(), fetchStub);

    expect((await statsOf(store.storeId)).map((row) => row.date)).toEqual(["2025-12-22", "2026-01-15"]);
  });
});

describe("cron de estadísticas: configuración y fallos (sin fallback)", () => {
  it.each([
    ["ANALYTICS_READ_TOKEN", { ANALYTICS_READ_TOKEN: undefined }],
    ["ANALYTICS_ACCOUNT_ID", { ANALYTICS_ACCOUNT_ID: undefined }],
    ["ANALYTICS_ACCOUNT_ID", { ANALYTICS_ACCOUNT_ID: "REPLACE_ME_PROD_CF_ACCOUNT_ID" }],
    ["ANALYTICS_DATASET", { ANALYTICS_DATASET: undefined }],
    ["ANALYTICS_DATASET", { ANALYTICS_DATASET: "stats; DROP TABLE x" }],
  ])("sin %s válido → falla con log claro, sin llamar a la SQL API", async (name, overrides) => {
    const errors = captureErrors();
    const { fetchStub, calls } = sqlApi({ body: aeBody([]) });

    await expect(run(config(overrides as Partial<TestEnv>), fetchStub)).rejects.toThrow(name);

    expect(calls).toHaveLength(0);
    const log = errors.join("\n");
    expect(log).toContain(name);
    expect(log).toContain("cron-test");
    expect(log).not.toContain(TOKEN);
  });

  it("respuesta no-2xx → log + fallo, sin tocar D1", async () => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    await insertStats(store.storeId, product, "2020-01-01", [1, 1, 1]);
    await insertStats(store.storeId, product, TODAY, [9, 9, 9]);
    const errors = captureErrors();
    const { fetchStub } = sqlApi({ status: 403, body: { errors: [{ message: "forbidden" }] } });

    await expect(run(config(), fetchStub)).rejects.toThrow();

    expect((await statsOf(store.storeId)).map((row) => [row.date, row.productViews])).toEqual([
      ["2020-01-01", 1],
      [TODAY, 9],
    ]);
    const log = errors.join("\n");
    expect(log).toContain("403");
    expect(log).toContain("cron-test");
    expect(log).not.toContain(TOKEN);
  });

  it.each([
    ["no JSON", "<html>oops</html>"],
    ["sin data", { meta: [] }],
    [
      "tipo de evento desconocido",
      aeBody([{ storeId: "s", productId: "p", eventType: "compra", day: TODAY, total: 1 }]),
    ],
    [
      "día fuera de la ventana",
      aeBody([{ storeId: "s", productId: "p", eventType: "product_view", day: "2026-12-01", total: 1 }]),
    ],
    [
      "conteo negativo",
      aeBody([{ storeId: "s", productId: "p", eventType: "product_view", day: TODAY, total: -1 }]),
    ],
  ])("cuerpo inválido (%s) → log + fallo, sin escrituras parciales", async (_label, body) => {
    const store = await createStore();
    const product = await insertProduct(store.storeId);
    await insertStats(store.storeId, product, TODAY, [9, 9, 9]);
    const errors = captureErrors();
    const { fetchStub } = sqlApi({ body });

    await expect(run(config(), fetchStub)).rejects.toThrow();

    expect((await statsOf(store.storeId)).map((row) => row.productViews)).toEqual([9]);
    expect(errors.join("\n")).toContain("cron-test");
  });
});

describe("worker: handler scheduled", () => {
  it("exporta { fetch, scheduled } y el scheduled ejecuta la agregación", async () => {
    expect(typeof worker.fetch).toBe("function");
    expect(typeof worker.scheduled).toBe("function");

    const store = await createStore();
    const product = await insertProduct(store.storeId);
    const scheduledTime = Date.now();
    const today = new Date(scheduledTime).toISOString().slice(0, 10);
    const { fetchStub } = sqlApi({
      body: aeBody([
        { storeId: store.storeId, productId: product, eventType: "product_view", day: today, total: 3 },
      ]),
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(fetchStub);

    const controller = createScheduledController({ scheduledTime, cron: "0 * * * *" });
    const ctx = createExecutionContext();
    await worker.scheduled(controller, config(), ctx);
    await waitOnExecutionContext(ctx);

    expect((await statsOf(store.storeId)).map((row) => row.productViews)).toEqual([3]);
  });

  it("el scheduled falla (rechaza) si falta la configuración", async () => {
    captureErrors();
    const controller = createScheduledController({ scheduledTime: Date.now(), cron: "0 * * * *" });
    const ctx = createExecutionContext();

    await expect(
      worker.scheduled(controller, config({ ANALYTICS_READ_TOKEN: undefined }), ctx),
    ).rejects.toThrow("ANALYTICS_READ_TOKEN");
  });
});
