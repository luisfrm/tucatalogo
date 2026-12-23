import { describe, expect, it } from "vitest";

import {
  STATS_EVENT_BATCH_MAX,
  STATS_EVENT_TYPES,
  STATS_PERIOD_DAYS,
  STATS_PERIODS,
  STATS_TOP_PRODUCTS_LIMIT,
  panelStatsQuerySchema,
  panelStatsSchema,
  statsDaySchema,
  statsEventBatchSchema,
  statsEventSchema,
} from "../src/index";
import type { PanelStats } from "../src/index";

const zero = { productViews: 0, addToCart: 0, whatsappOrders: 0 };

function days(from: string, count: number) {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) =>
    new Date(start + index * 86_400_000).toISOString().slice(0, 10),
  );
}

function validStats(overrides: Partial<PanelStats> = {}): PanelStats {
  const daily = days("2026-12-16", 7).map((date) => ({ date, ...zero }));
  return {
    period: "7d",
    from: "2026-12-16",
    to: "2026-12-22",
    totals: { productViews: 5, addToCart: 2, whatsappOrders: 1 },
    previousTotals: zero,
    daily,
    topProducts: [
      {
        productId: "prod-1",
        name: "Sandalia",
        slug: "sandalia",
        thumbUrl: null,
        productViews: 5,
        addToCart: 2,
        whatsappOrders: 1,
      },
    ],
    ...overrides,
  };
}

describe("stats period query", () => {
  it("acepta solo 7d y 30d", () => {
    expect(STATS_PERIODS).toEqual(["7d", "30d"]);
    expect(STATS_PERIOD_DAYS).toEqual({ "7d": 7, "30d": 30 });
    expect(panelStatsQuerySchema.parse({ period: "7d" })).toEqual({ period: "7d" });
    expect(panelStatsQuerySchema.parse({ period: "30d" })).toEqual({ period: "30d" });
  });

  it("rechaza period ausente, vacío o inválido sin valor por defecto", () => {
    for (const query of [{}, { period: "" }, { period: "3d" }, { period: "7D" }, { period: ["7d", "30d"] }]) {
      expect(panelStatsQuerySchema.safeParse(query).success).toBe(false);
    }
  });

  it("no acepta storeId en la query (sale de la sesión)", () => {
    expect(panelStatsQuerySchema.safeParse({ period: "7d", storeId: "store-b" }).success).toBe(false);
  });
});

describe("stats day", () => {
  it("valida días UTC YYYY-MM-DD reales", () => {
    expect(statsDaySchema.safeParse("2026-12-22").success).toBe(true);
    expect(statsDaySchema.safeParse("2024-02-29").success).toBe(true);
    for (const value of ["2026-13-01", "2026-02-30", "2026-12-2", "2026-12-22T00:00:00Z", ""]) {
      expect(statsDaySchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("panel stats response", () => {
  it("acepta una respuesta completa", () => {
    expect(panelStatsSchema.parse(validStats())).toEqual(validStats());
  });

  it("acepta la tienda sin datos: totales 0, daily completo con ceros y top vacío", () => {
    const empty = validStats({ totals: zero, topProducts: [] });
    expect(panelStatsSchema.parse(empty)).toEqual(empty);
  });

  it("exige un elemento de daily por día del periodo, de from a to y en orden", () => {
    const stats = validStats();
    expect(panelStatsSchema.safeParse({ ...stats, daily: stats.daily.slice(1) }).success).toBe(false);
    expect(
      panelStatsSchema.safeParse({ ...stats, daily: [...stats.daily].reverse() }).success,
    ).toBe(false);
    expect(panelStatsSchema.safeParse({ ...stats, to: "2026-12-23" }).success).toBe(false);
    const thirty = days("2026-11-23", 30).map((date) => ({ date, ...zero }));
    expect(
      panelStatsSchema.safeParse({
        ...stats,
        period: "30d",
        from: "2026-11-23",
        to: "2026-12-22",
        daily: thirty,
      }).success,
    ).toBe(true);
    expect(panelStatsSchema.safeParse({ ...stats, period: "30d" }).success).toBe(false);
  });

  it("from/to inválidos o daily ausente devuelven success: false sin lanzar", () => {
    const stats = validStats();
    const { daily: _daily, ...withoutDaily } = stats;
    const cases: unknown[] = [
      { ...stats, from: "bad" },
      { ...stats, from: "2026-13-01" },
      { ...stats, to: "bad" },
      { ...stats, to: "2026-02-30" },
      withoutDaily,
      { ...stats, daily: "no" },
      { ...stats, daily: [null, ...stats.daily.slice(1)] },
      { ...stats, period: "3d" },
      null,
    ];
    for (const value of cases) {
      let result: ReturnType<typeof panelStatsSchema.safeParse> | undefined;
      expect(() => {
        result = panelStatsSchema.safeParse(value);
      }).not.toThrow();
      expect(result?.success).toBe(false);
    }
  });

  it("rechaza conteos negativos o no enteros", () => {
    expect(
      panelStatsSchema.safeParse(validStats({ totals: { ...zero, productViews: -1 } })).success,
    ).toBe(false);
    expect(
      panelStatsSchema.safeParse(validStats({ previousTotals: { ...zero, addToCart: 1.5 } })).success,
    ).toBe(false);
  });

  it("limita topProducts a 5 y thumbUrl es string o null (sin placeholder)", () => {
    expect(STATS_TOP_PRODUCTS_LIMIT).toBe(5);
    const product = validStats().topProducts[0];
    const six = Array.from({ length: 6 }, (_, index) => ({ ...product, productId: `p-${index}` }));
    expect(panelStatsSchema.safeParse(validStats({ topProducts: six })).success).toBe(false);
    expect(
      panelStatsSchema.safeParse(
        validStats({ topProducts: [{ ...product, thumbUrl: "https://bucket.example/x-thumb.webp" }] }),
      ).success,
    ).toBe(true);
    const { thumbUrl: _omit, ...withoutThumb } = product;
    expect(panelStatsSchema.safeParse(validStats({ topProducts: [withoutThumb as typeof product] })).success).toBe(
      false,
    );
  });
});

describe("stats events V1", () => {
  it("define los tres eventos V1 con productId", () => {
    expect(STATS_EVENT_TYPES).toEqual(["product_view", "add_to_cart", "whatsapp_order"]);
    for (const type of STATS_EVENT_TYPES) {
      expect(statsEventSchema.parse({ type, productId: "prod-1" })).toEqual({ type, productId: "prod-1" });
    }
  });

  it("rechaza tipos desconocidos, productId vacío y storeId en el evento", () => {
    expect(statsEventSchema.safeParse({ type: "page_view", productId: "prod-1" }).success).toBe(false);
    expect(statsEventSchema.safeParse({ type: "add_to_cart", productId: "" }).success).toBe(false);
    expect(statsEventSchema.safeParse({ type: "add_to_cart" }).success).toBe(false);
    expect(
      statsEventSchema.safeParse({ type: "add_to_cart", productId: "prod-1", storeId: "store-b" }).success,
    ).toBe(false);
  });

  it("el lote exige entre 1 y STATS_EVENT_BATCH_MAX eventos y no acepta storeId", () => {
    expect(STATS_EVENT_BATCH_MAX).toBeGreaterThan(0);
    const event = { type: "product_view" as const, productId: "prod-1" };
    const full = Array.from({ length: STATS_EVENT_BATCH_MAX }, () => event);
    expect(statsEventBatchSchema.parse({ events: full }).events).toHaveLength(STATS_EVENT_BATCH_MAX);
    expect(statsEventBatchSchema.safeParse({ events: [] }).success).toBe(false);
    expect(statsEventBatchSchema.safeParse({ events: [...full, event] }).success).toBe(false);
    expect(statsEventBatchSchema.safeParse({ events: [event], storeId: "store-b" }).success).toBe(false);
  });
});
