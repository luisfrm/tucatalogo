import { resolveErrorCopy } from "@tucatalogo/shared";
import { STATS_EVENT_BATCH_MAX } from "@tucatalogo/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({
  ENVIRONMENT: "local",
  APP_DOMAIN: "tucatalogo.live",
  API: undefined as { fetch(request: Request): Promise<Response> } | undefined,
  API_INTERNAL_URL: undefined as string | undefined,
}));

vi.mock("cloudflare:workers", () => ({
  env: mockEnv,
}));

import { action, loader, STORE_EVENTS_MAX_BODY_BYTES } from "../app/routes/store-events";
import routesSource from "../app/routes.ts?raw";
import cartCheckSource from "../app/routes/cart-check.ts?raw";
import storeEventsSource from "../app/routes/store-events.ts?raw";

interface ErrorBody {
  error: { code: string; message: string; requestId?: string };
}

const validBatch = {
  events: [
    { type: "product_view", productId: "p1" },
    { type: "add_to_cart", productId: "p1" },
    { type: "whatsapp_order", productId: "p2" },
  ],
};

function makeBinding(handler: (request: Request) => Promise<Response>) {
  const fetchMock = vi.fn(handler);
  mockEnv.API = { fetch: fetchMock };
  return fetchMock;
}

function post(url: string, body: unknown, init: RequestInit = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
    ...init,
  });
}

async function callAction(request: Request): Promise<Response> {
  return (await action({ request, params: {}, context: {} } as never)) as Response;
}

describe("POST /store-events resource route (issue 154)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.ENVIRONMENT = "local";
    mockEnv.APP_DOMAIN = "tucatalogo.live";
    mockEnv.API = undefined;
    mockEnv.API_INTERNAL_URL = undefined;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("está registrada en routes.ts", () => {
    expect(routesSource).toContain('route("store-events", "routes/store-events.ts")');
  });

  it("cart-check y store-events comparten los helpers de resource route (sin duplicarlos)", () => {
    for (const source of [cartCheckSource, storeEventsSource]) {
      expect(source).toContain('from "~/lib/resource-route.server"');
      expect(source).not.toMatch(
        /function (statusFromThrown|requestIdFromThrown|errorCodeForStatus)\b|const NO_STORE_HEADERS\b/,
      );
    }
  });

  it("resuelve la tienda por Host y envía el lote a POST /public/:slug/events por binding (204 no-store)", async () => {
    const bindingFetch = makeBinding(async (req) => {
      expect(req.url).toBe("http://api.internal/public/luna/events");
      expect(req.method).toBe("POST");
      expect(await req.json()).toEqual(validBatch);
      return Response.json({ ok: true }, { status: 202 });
    });

    const response = await callAction(post("https://luna.tucatalogo.live/store-events", validBatch));

    expect(bindingFetch).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
  });

  it("acepta el Blob de sendBeacon sin content-type JSON explícito", async () => {
    const bindingFetch = makeBinding(async () => Response.json({ ok: true }, { status: 202 }));
    const request = new Request("https://luna.tucatalogo.live/store-events", {
      method: "POST",
      body: new Blob([JSON.stringify(validBatch)], { type: "text/plain" }),
    });
    const response = await callAction(request);
    expect(response.status).toBe(204);
    expect(bindingFetch).toHaveBeenCalledTimes(1);
  });

  it("resuelve la tienda vía ?siteId en local/dev", async () => {
    const bindingFetch = makeBinding(async (req) => {
      expect(req.url).toBe("http://api.internal/public/luna/events");
      return Response.json({ ok: true }, { status: 202 });
    });
    const response = await callAction(post("http://localhost:5173/store-events?siteId=luna", validBatch));
    expect(response.status).toBe(204);
    expect(bindingFetch).toHaveBeenCalledTimes(1);
  });

  it("rechaza ?siteId en producción con 400 + log y sin llamar al binding", async () => {
    mockEnv.ENVIRONMENT = "production";
    const bindingFetch = makeBinding(async () => Response.json({ ok: true }, { status: 202 }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await callAction(
      post("https://luna.tucatalogo.live/store-events?siteId=luna", validBatch),
    );

    expect(response.status).toBe(400);
    const body = (await response.json()) as ErrorBody;
    expect(body).toEqual({
      error: { code: "VALIDATION_ERROR", message: expect.any(String), requestId: expect.any(String) },
    });
    expect(bindingFetch).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("host.site_id_forbidden"));
  });

  it("sin tienda (apex o reservado) → 404 sin llamar al binding", async () => {
    const bindingFetch = makeBinding(async () => Response.json({ ok: true }, { status: 202 }));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    for (const url of [
      "https://tucatalogo.live/store-events",
      "https://console.tucatalogo.live/store-events",
    ]) {
      const response = await callAction(post(url, validBatch));
      expect(response.status, url).toBe(404);
      expect(await response.json()).toEqual({
        error: { code: "NOT_FOUND", message: expect.any(String) },
      });
    }
    expect(bindingFetch).not.toHaveBeenCalled();
  });

  it("método distinto de POST → 405 con envelope (action y loader)", async () => {
    const bindingFetch = makeBinding(async () => Response.json({ ok: true }, { status: 202 }));

    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const response = await callAction(
        new Request("https://luna.tucatalogo.live/store-events", { method, body: "{}" }),
      );
      expect(response.status, method).toBe(405);
      expect(response.headers.get("allow")).toBe("POST");
      expect(await response.json()).toEqual({
        error: { code: "METHOD_NOT_ALLOWED", message: expect.any(String) },
      });
    }

    const getResponse = loader();
    expect(getResponse.status).toBe(405);
    expect(getResponse.headers.get("allow")).toBe("POST");
    expect(bindingFetch).not.toHaveBeenCalled();
  });

  it("body inválido, vacío, con campos extra o lote > 50 → 400 (nunca 500) sin llamar al binding", async () => {
    const bindingFetch = makeBinding(async () => Response.json({ ok: true }, { status: 202 }));
    const tooMany = {
      events: Array.from({ length: STATS_EVENT_BATCH_MAX + 1 }, () => ({
        type: "add_to_cart",
        productId: "p1",
      })),
    };

    const badBodies: unknown[] = [
      "",
      "{not json",
      "null",
      { events: [] },
      { events: [{ type: "click", productId: "p1" }] },
      { events: [{ type: "add_to_cart", productId: "p1", userId: "u1" }] },
      { ...validBatch, storeId: "s1" },
      tooMany,
    ];

    for (const body of badBodies) {
      const response = await callAction(post("https://luna.tucatalogo.live/store-events", body));
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(await response.json()).toEqual({
        error: { code: "VALIDATION_ERROR", message: expect.any(String), requestId: expect.any(String) },
      });
    }
    expect(bindingFetch).not.toHaveBeenCalled();
  });

  it(`cuerpo de más de ${STORE_EVENTS_MAX_BODY_BYTES} bytes → 400 sin parsear ni llamar al binding`, async () => {
    const bindingFetch = makeBinding(async () => Response.json({ ok: true }, { status: 202 }));
    const big = "x".repeat(STORE_EVENTS_MAX_BODY_BYTES + 1);

    // Por content-length declarado (no se lee el cuerpo).
    const declared = await callAction(
      post("https://luna.tucatalogo.live/store-events", validBatch, {
        headers: {
          "content-type": "application/json",
          "content-length": String(STORE_EVENTS_MAX_BODY_BYTES + 1),
        },
      }),
    );
    expect(declared.status).toBe(400);

    // Sin content-length fiable: se corta al leer (stream).
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(big));
        controller.close();
      },
    });
    const streamed = await callAction(
      new Request("https://luna.tucatalogo.live/store-events", {
        method: "POST",
        body: stream,
        duplex: "half",
      } as RequestInit),
    );
    expect(streamed.status).toBe(400);
    expect(await streamed.json()).toEqual({
      error: { code: "VALIDATION_ERROR", message: expect.any(String), requestId: expect.any(String) },
    });
    expect(bindingFetch).not.toHaveBeenCalled();
  });

  it("el copy de los códigos comunes sale del mapa único de @tucatalogo/shared", async () => {
    makeBinding(async () => Response.json({ ok: true }, { status: 202 }));
    const response = await callAction(post("https://luna.tucatalogo.live/store-events", "{bad"));
    const body = (await response.json()) as ErrorBody;
    expect(body.error.message).toBe(resolveErrorCopy({ app: "web", code: "VALIDATION_ERROR" }));
  });

  it("ApiClientError 400 (p. ej. producto borrado en el lote) y 404 del API → mismo código, sin reintento", async () => {
    const bindingFetch = makeBinding(async () =>
      Response.json(
        { error: { code: "VALIDATION_ERROR", message: "Producto no válido", requestId: "api-1" } },
        { status: 400 },
      ),
    );
    const badRequest = await callAction(post("https://luna.tucatalogo.live/store-events", validBatch));
    expect(badRequest.status).toBe(400);
    const body = (await badRequest.json()) as ErrorBody;
    expect(body).toEqual({
      error: { code: "VALIDATION_ERROR", message: expect.any(String), requestId: expect.any(String) },
    });
    expect(body.error.message).not.toBe("Producto no válido");
    expect(bindingFetch).toHaveBeenCalledTimes(1);

    makeBinding(async () =>
      Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 }),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const notFound = await callAction(post("https://suspendida.tucatalogo.live/store-events", validBatch));
    expect(notFound.status).toBe(404);
    expect(await notFound.json()).toEqual({
      error: { code: "NOT_FOUND", message: expect.any(String), requestId: expect.any(String) },
    });
  });

  it("API 503 → 503 + log sin datos del lote", async () => {
    makeBinding(async () =>
      Response.json(
        { error: { code: "SERVICE_UNAVAILABLE", message: "x", reason: "STATS_EVENTS_MISSING" } },
        { status: 503 },
      ),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await callAction(post("https://luna.tucatalogo.live/store-events", validBatch));
    expect(response.status).toBe(503);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    const logLine = errorSpy.mock.calls.map(([line]) => String(line)).join("\n");
    expect(logLine).toContain("store_events.service_unavailable");
    expect(logLine).toContain(body.error.requestId!);
    expect(logLine).not.toContain("p1");
  });

  it("otro error del API (500) → 502 + log", async () => {
    makeBinding(async () =>
      Response.json({ error: { code: "INTERNAL", message: "boom" } }, { status: 500 }),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await callAction(post("https://luna.tucatalogo.live/store-events", validBatch));
    expect(response.status).toBe(502);
    expect(((await response.json()) as ErrorBody).error.code).toBe("BAD_GATEWAY");
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("store_events.api_error"));
  });

  it("binding ausente → 503 + log sin llamar a fetch", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await callAction(post("https://luna.tucatalogo.live/store-events", validBatch));

    expect(response.status).toBe(503);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("api.missing_transport"));
  });

  it("binding que rechaza (transporte) → 503 + log", async () => {
    makeBinding(async () => {
      throw new Error("Binding connection reset");
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await callAction(post("https://luna.tucatalogo.live/store-events", validBatch));
    expect(response.status).toBe(503);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("store_events.transport_error"));
  });
});
