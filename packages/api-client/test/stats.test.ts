import { describe, expect, it } from "vitest";

import type { PanelStats } from "@tucatalogo/types";

import { createApiClient, type ApiClient } from "../src/client";
import {
  ApiResponseError,
  getPanelStats as getPanelStatsFromIndex,
  sendPublicStatsEvents as sendPublicStatsEventsFromIndex,
} from "../src/index";
import { getPanelStats, sendPublicStatsEvents } from "../src/domain";

function stubApi(spec: { status?: number; body?: unknown }): {
  api: ApiClient;
  calls: Array<{ url: string; method: string; headers: Record<string, string> }>;
} {
  const base = createApiClient({ API_INTERNAL_URL: "http://127.0.0.1:9797" });
  const calls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
  const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.push({
      url: request.url,
      method: request.method,
      headers: Object.fromEntries(request.headers.entries()),
    });
    return new Response(JSON.stringify(spec.body), {
      status: spec.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { api: { ...base, fetch: fetchStub }, calls };
}

const zero = { productViews: 0, addToCart: 0, whatsappOrders: 0 };
const stats: PanelStats = {
  period: "7d",
  from: "2026-12-16",
  to: "2026-12-22",
  totals: zero,
  previousTotals: zero,
  daily: ["16", "17", "18", "19", "20", "21", "22"].map((day) => ({ date: `2026-12-${day}`, ...zero })),
  topProducts: [],
};
const context = { cookie: "store.session_token=x", storeSlug: "lushop" };

describe("api-client — estadísticas del panel", () => {
  it("se exporta desde el índice del paquete", () => {
    expect(getPanelStatsFromIndex).toBe(getPanelStats);
  });

  it("pide GET /panel/stats?period=… con la sesión y valida la respuesta con Zod", async () => {
    const { api, calls } = stubApi({ body: stats });

    expect(await getPanelStats(api, context, "7d")).toEqual(stats);
    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/stats?period=7d",
      method: "GET",
      headers: expect.objectContaining({ cookie: "store.session_token=x", "x-store-slug": "lushop" }),
    });
  });

  it("una respuesta que no cumple el contrato falla de forma visible", async () => {
    const { api } = stubApi({ body: { ...stats, daily: [] } });
    await expect(getPanelStats(api, context, "7d")).rejects.toThrow();
  });

  it("propaga el envelope de error del API", async () => {
    const { api } = stubApi({
      status: 400,
      body: { error: { code: "VALIDATION_ERROR", message: "x", requestId: "req-1" } },
    });
    await expect(getPanelStats(api, context, "30d")).rejects.toBeInstanceOf(ApiResponseError);
  });
});

describe("api-client — ingesta de eventos del storefront", () => {
  const batch = {
    events: [
      { type: "product_view" as const, productId: "p-1" },
      { type: "add_to_cart" as const, productId: "p-1" },
    ],
  };

  it("se exporta desde el índice del paquete", () => {
    expect(sendPublicStatsEventsFromIndex).toBe(sendPublicStatsEvents);
  });

  it("hace POST /public/:slug/events con el lote como JSON y sin storeId", async () => {
    const base = createApiClient({ API_INTERNAL_URL: "http://127.0.0.1:9797" });
    const seen: { url: string; method: string; body: string }[] = [];
    const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      seen.push({ url: request.url, method: request.method, body: await request.text() });
      return new Response(JSON.stringify({ ok: true }), {
        status: 202,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;

    await expect(
      sendPublicStatsEvents({ ...base, fetch: fetchStub }, "mi tienda", batch),
    ).resolves.toBeUndefined();
    expect(seen).toEqual([
      {
        url: "http://127.0.0.1:9797/public/mi%20tienda/events",
        method: "POST",
        body: JSON.stringify(batch),
      },
    ]);
  });

  it("una respuesta 2xx que no cumple el contrato falla de forma visible", async () => {
    const { api } = stubApi({ status: 202, body: { accepted: 2 } });
    await expect(sendPublicStatsEvents(api, "lushop", batch)).rejects.toThrow();
  });

  it("propaga el envelope de error del API (400 del lote)", async () => {
    const { api } = stubApi({
      status: 400,
      body: { error: { code: "VALIDATION_ERROR", message: "x", requestId: "req-2" } },
    });
    await expect(sendPublicStatsEvents(api, "lushop", batch)).rejects.toBeInstanceOf(ApiResponseError);
  });
});
