import { PUBLIC_PRODUCT_STATUS_MAX_IDS } from "@tucatalogo/types";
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

import { loader } from "../app/routes/cart-check";

interface ErrorBody {
  error: { code: string; message: string; requestId?: string };
}

function makeBinding(handler: (request: Request) => Promise<Response>) {
  const fetchMock = vi.fn(handler);
  mockEnv.API = { fetch: fetchMock };
  return fetchMock;
}

describe("GET /cart-check resource route (#95)", () => {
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

  it("resolves store from Host, calls POST /public/:slug/products/status via binding, and validates response", async () => {
    const payload = {
      items: [
        {
          id: "p1",
          status: "active",
          name: "Botas",
          priceMinor: 4200,
          currency: "USD",
          image: null,
        },
        { id: "p2", status: "deleted" },
      ],
    };

    const bindingFetch = makeBinding(async (req) => {
      expect(req.url).toBe("http://api.internal/public/luna/products/status");
      expect(req.method).toBe("POST");
      expect(await req.json()).toEqual({ ids: ["p1", "p2"] });
      return Response.json(payload, { status: 200 });
    });

    const response = (await loader({
      request: new Request("https://luna.tucatalogo.live/cart-check?ids=p1,p2"),
      params: {},
      context: {},
    } as never)) as Response;

    expect(bindingFetch).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(payload);
  });

  it("resolves store via ?siteId in local/development", async () => {
    const payload = { items: [{ id: "p1", status: "inactive" }] };
    const bindingFetch = makeBinding(async (req) => {
      expect(req.url).toBe("http://api.internal/public/luna/products/status");
      return Response.json(payload, { status: 200 });
    });

    const response = (await loader({
      request: new Request("http://localhost:5173/cart-check?ids=p1&siteId=luna"),
      params: {},
      context: {},
    } as never)) as Response;

    expect(bindingFetch).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(payload);
  });

  it("rejects ?siteId in production with 400 and logs host.site_id_forbidden without calling binding", async () => {
    mockEnv.ENVIRONMENT = "production";
    const bindingFetch = makeBinding(async () => Response.json({ items: [] }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = (await loader({
      request: new Request("https://luna.tucatalogo.live/cart-check?ids=p1&siteId=luna"),
      params: {},
      context: {},
    } as never)) as Response;

    expect(response.status).toBe(400);
    const body = (await response.json()) as ErrorBody;
    expect(body).toEqual({
      error: { code: "VALIDATION_ERROR", message: expect.any(String), requestId: expect.any(String) },
    });
    expect(bindingFetch).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("host.site_id_forbidden"));
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(body.error.requestId!));
  });

  it("returns 404 when store cannot be resolved (apex, reserved host, or API 404)", async () => {
    const bindingFetch = makeBinding(async () =>
      Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 }),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const apexResponse = (await loader({
      request: new Request("https://tucatalogo.live/cart-check?ids=p1"),
      params: {},
      context: {},
    } as never)) as Response;
    expect(apexResponse.status).toBe(404);
    expect(await apexResponse.json()).toEqual({
      error: { code: "NOT_FOUND", message: expect.any(String) },
    });

    const reservedResponse = (await loader({
      request: new Request("https://console.tucatalogo.live/cart-check?ids=p1"),
      params: {},
      context: {},
    } as never)) as Response;
    expect(reservedResponse.status).toBe(404);
    expect(bindingFetch).not.toHaveBeenCalled();

    const suspendedResponse = (await loader({
      request: new Request("https://suspendida.tucatalogo.live/cart-check?ids=p1"),
      params: {},
      context: {},
    } as never)) as Response;
    expect(suspendedResponse.status).toBe(404);
    expect(await suspendedResponse.json()).toEqual({
      error: { code: "NOT_FOUND", message: expect.any(String), requestId: expect.any(String) },
    });
    expect(bindingFetch).toHaveBeenCalledTimes(1);
  });

  it("returns 400 (never 500) on missing, empty, malformed, or >100 ids without calling binding", async () => {
    const bindingFetch = makeBinding(async () => Response.json({ items: [] }));
    const tooManyIds = Array.from({ length: PUBLIC_PRODUCT_STATUS_MAX_IDS + 1 }, (_, i) => `p${i}`).join(
      ",",
    );

    const badUrls = [
      "https://luna.tucatalogo.live/cart-check",
      "https://luna.tucatalogo.live/cart-check?ids=",
      "https://luna.tucatalogo.live/cart-check?ids=p1,,p2",
      `https://luna.tucatalogo.live/cart-check?ids=${tooManyIds}`,
    ];

    for (const url of badUrls) {
      const response = (await loader({
        request: new Request(url),
        params: {},
        context: {},
      } as never)) as Response;

      expect(response.status, url).toBe(400);
      expect(await response.json()).toEqual({
        error: { code: "VALIDATION_ERROR", message: expect.any(String), requestId: expect.any(String) },
      });
    }

    expect(bindingFetch).not.toHaveBeenCalled();
  });

  it("returns 502 and logs when API responds 200 with invalid schema payload", async () => {
    makeBinding(async () =>
      Response.json({
        items: [{ id: "p1", status: "active", name: "Broken" }],
      }),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = (await loader({
      request: new Request("https://luna.tucatalogo.live/cart-check?ids=p1"),
      params: {},
      context: {},
    } as never)) as Response;

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: { code: "BAD_GATEWAY", message: expect.any(String), requestId: expect.any(String) },
    });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("returns 503 and logs when API binding/transport is missing without calling fetch", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = (await loader({
      request: new Request("https://luna.tucatalogo.live/cart-check?ids=p1"),
      params: {},
      context: {},
    } as never)) as Response;

    expect(response.status).toBe(503);
    const body = (await response.json()) as ErrorBody;
    expect(body).toEqual({
      error: { code: "SERVICE_UNAVAILABLE", message: expect.any(String), requestId: expect.any(String) },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(body.error.requestId!));
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("api.missing_transport"));
  });

  it("returns 503 and logs when binding fetch rejects (transport error)", async () => {
    makeBinding(async () => {
      throw new Error("Binding connection reset");
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = (await loader({
      request: new Request("https://luna.tucatalogo.live/cart-check?ids=p1"),
      params: {},
      context: {},
    } as never)) as Response;

    expect(response.status).toBe(503);
    const body = (await response.json()) as ErrorBody;
    expect(body).toEqual({
      error: { code: "SERVICE_UNAVAILABLE", message: expect.any(String), requestId: expect.any(String) },
    });
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("cart.check_transport_error"));
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(body.error.requestId!));
  });

  it("logs cart.check_runtime_error with a requestId and returns it in the 503 envelope", async () => {
    makeBinding(async () => Response.json({ items: [] }));
    vi.spyOn(crypto, "randomUUID").mockImplementationOnce(() => {
      throw new Error("randomUUID unavailable");
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = (await loader({
      request: new Request("https://luna.tucatalogo.live/cart-check?ids=p1"),
      params: {},
      context: {},
    } as never)) as Response;

    expect(response.status).toBe(503);
    const body = (await response.json()) as ErrorBody;
    expect(body).toEqual({
      error: { code: "SERVICE_UNAVAILABLE", message: expect.any(String), requestId: expect.any(String) },
    });
    const logLine = errorSpy.mock.calls
      .map(([line]) => String(line))
      .find((line) => line.includes("cart.check_runtime_error"));
    expect(logLine).toBeDefined();
    expect(logLine).toContain(body.error.requestId!);
  });
});
