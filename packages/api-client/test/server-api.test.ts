import { describe, expect, it, vi } from "vitest";

import { slugCheckResponseSchema } from "@tucatalogo/types";

import {
  ApiResponseError,
  createServerApi,
  forwardRequestHeaders,
} from "../src/server-api";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function bindingReturning(handler: (request: Request) => Response | Promise<Response>) {
  const seen: Request[] = [];
  const fetch = vi.fn(async (request: Request) => {
    seen.push(request);
    return handler(request);
  });
  return { API: { fetch }, seen, fetch };
}

describe("createServerApi — transporte", () => {
  it("sin binding ni URL falla con 503, registra log y no llama a fetch", async () => {
    const logError = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no debe llamarse"));
    const api = createServerApi({ requestId: "req-1", logError });

    const error = await api.request("/health").catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiResponseError);
    expect(error).toMatchObject({
      path: "/health",
      status: 503,
      code: "SERVICE_UNAVAILABLE",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith(
      "api.missing_transport",
      expect.objectContaining({ requestId: "req-1", path: "/health", status: 503 }),
    );
    fetchSpy.mockRestore();
  });

  it("sin logger explícito registra el 503 con console.error", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const api = createServerApi({ requestId: "req-2" });

    await api.request("/health").catch(() => undefined);

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(String(consoleSpy.mock.calls[0]?.[0])).toContain("api.missing_transport");
    consoleSpy.mockRestore();
  });

  it("con binding envía una Request a http://api.internal y parsea el JSON", async () => {
    const { API, seen } = bindingReturning(() => jsonResponse({ ok: true }));

    const api = createServerApi({ API });
    const result = await api.json<{ ok: boolean }>("/health");

    expect(result).toEqual({ ok: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe("http://api.internal/health");
    expect(seen[0]?.method).toBe("GET");
    expect(seen[0]?.headers.get("content-type")).toBeNull();
  });

  it("en local usa API_INTERNAL_URL con fetch global", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ ok: true }));
    const api = createServerApi({ API_INTERNAL_URL: "http://127.0.0.1:9797/" });

    const result = await api.json<{ ok: boolean }>("/health");

    expect(result).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe("http://127.0.0.1:9797/health");
    fetchSpy.mockRestore();
  });

  it("reenvía cookie, origin y el resto de cabeceras permitidas; nunca host", async () => {
    const { API, seen } = bindingReturning(() => jsonResponse({ ok: true }));
    const incoming = new Request("https://luna.localhost/panel-admin/productos", {
      headers: {
        accept: "application/json",
        authorization: "Bearer internal",
        "content-type": "application/x-www-form-urlencoded",
        cookie: "store.session_token=abc",
        host: "luna.localhost",
        origin: "https://luna.localhost",
        referer: "https://luna.localhost/panel-admin/productos",
        "x-requested-with": "XMLHttpRequest",
        "x-forwarded-for": "203.0.113.9",
      },
    });

    const forwarded = forwardRequestHeaders(incoming);
    expect(forwarded.get("accept")).toBe("application/json");
    expect(forwarded.get("authorization")).toBe("Bearer internal");
    expect(forwarded.get("content-type")).toBe("application/x-www-form-urlencoded");
    expect(forwarded.get("cookie")).toBe("store.session_token=abc");
    expect(forwarded.get("origin")).toBe("https://luna.localhost");
    expect(forwarded.get("referer")).toBe("https://luna.localhost/panel-admin/productos");
    expect(forwarded.get("x-requested-with")).toBe("XMLHttpRequest");
    expect(forwarded.get("host")).toBeNull();
    expect(forwarded.get("x-forwarded-for")).toBeNull();

    const api = createServerApi({ API });
    await api.request("/panel/products", {
      method: "POST",
      headers: forwarded,
      body: JSON.stringify({ name: "Sandalias" }),
    });

    const sent = seen[0]!;
    expect(sent.headers.get("cookie")).toBe("store.session_token=abc");
    expect(sent.headers.get("origin")).toBe("https://luna.localhost");
    expect(sent.headers.get("accept")).toBe("application/json");
    expect(sent.headers.get("referer")).toBe("https://luna.localhost/panel-admin/productos");
    expect(sent.headers.get("x-requested-with")).toBe("XMLHttpRequest");
    expect(sent.headers.get("host")).toBeNull();
    expect(sent.headers.get("content-type")).toBe("application/json");
    expect(await sent.text()).toBe('{"name":"Sandalias"}');
  });

  it("serializa un body objeto y fuerza content-type application/json", async () => {
    const { API, seen } = bindingReturning(() => jsonResponse({ ok: true }));
    const api = createServerApi({ API });

    await api.request("/panel/products", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: { name: "Bolso", priceMinor: 1299 },
    });

    const sent = seen[0]!;
    expect(sent.method).toBe("POST");
    expect(sent.headers.get("content-type")).toBe("application/json");
    expect(await sent.text()).toBe('{"name":"Bolso","priceMinor":1299}');
  });

  it("en GET sin body no manda content-type ni body", async () => {
    const { API, seen } = bindingReturning(() => jsonResponse({ ok: true }));
    const incoming = new Request("https://luna.localhost/panel-admin", {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    const api = createServerApi({ API });

    await api.request("/panel/store", {
      method: "GET",
      headers: forwardRequestHeaders(incoming),
    });

    const sent = seen[0]!;
    expect(sent.headers.get("content-type")).toBeNull();
    expect(await sent.text()).toBe("");
  });

  it("non-2xx lanza ApiResponseError con path, status, code y envelope", async () => {
    const body = {
      error: {
        code: "NOT_FOUND",
        message: "No encontramos el producto.",
        reason: "PRODUCT_NOT_FOUND",
        details: [{ path: "id", message: "No existe" }],
        requestId: "api-req-1",
      },
    };
    const { API } = bindingReturning(() => jsonResponse(body, 404));
    const api = createServerApi({ API });

    const error = await api.json("/panel/products/missing").catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiResponseError);
    expect(error).toMatchObject({
      path: "/panel/products/missing",
      status: 404,
      code: "NOT_FOUND",
      message: "No encontramos el producto.",
      reason: "PRODUCT_NOT_FOUND",
      requestId: "api-req-1",
    });
    expect((error as ApiResponseError).details).toEqual([{ path: "id", message: "No existe" }]);
    expect((error as ApiResponseError).body).toEqual(body);
  });

  it("2xx con JSON inválido lanza y no devuelve undefined", async () => {
    const { API } = bindingReturning(
      () => new Response("no-json", { status: 200, headers: { "content-type": "application/json" } }),
    );
    const api = createServerApi({ API });

    await expect(api.json("/bad-json")).rejects.toThrow();
  });

  it("2xx con salida inválida para el schema Zod lanza", async () => {
    const { API } = bindingReturning(() => jsonResponse({ slug: "demo" }));
    const api = createServerApi({ API });

    await expect(api.json("/auth/store/slug-check", undefined, slugCheckResponseSchema)).rejects.toThrow();
  });
});
