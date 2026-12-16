import { describe, expect, it, vi } from "vitest";

import { panelStoreLinkSchema } from "@tucatalogo/types";

import { sendMutation } from "../src/server-api";

const link = { id: "link-1", label: "Catálogo", url: "/catalogo", sortOrder: 0 };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function runtimeReturning(
  handler: (request: Request) => Response | Promise<Response>,
  extra: Record<string, unknown> = {},
) {
  const seen: Request[] = [];
  const API = {
    fetch: vi.fn(async (request: Request) => {
      seen.push(request);
      return handler(request);
    }),
  };
  return { runtime: { API, ...extra }, seen };
}

function incomingRequest(headers: Record<string, string> = {}): Request {
  return new Request("https://luna.localhost/panel-admin/enlaces", {
    method: "POST",
    headers: {
      accept: "application/json",
      cookie: "store.session_token=abc",
      host: "luna.localhost",
      origin: "https://luna.localhost",
      referer: "https://luna.localhost/panel-admin/enlaces",
      "x-requested-with": "XMLHttpRequest",
      ...headers,
    },
  });
}

describe("sendMutation", () => {
  it("ok 200: serializa el input JSON, reenvía cabeceras y parsea la salida", async () => {
    const parse = vi.fn((value: unknown) => panelStoreLinkSchema.parse(value));
    const { runtime, seen } = runtimeReturning(() => jsonResponse(link, 200));

    const result = await sendMutation(
      runtime,
      incomingRequest({ "content-type": "application/x-www-form-urlencoded" }),
      "/panel/links",
      "POST",
      { label: "Catálogo", url: "/catalogo" },
      parse,
    );

    expect(result).toEqual({ ok: true, data: link });
    expect(parse).toHaveBeenCalledTimes(1);
    const sent = seen[0]!;
    expect(sent.url).toBe("http://api.internal/panel/links");
    expect(sent.method).toBe("POST");
    expect(sent.headers.get("content-type")).toBe("application/json");
    expect(sent.headers.get("cookie")).toBe("store.session_token=abc");
    expect(sent.headers.get("origin")).toBe("https://luna.localhost");
    expect(sent.headers.get("host")).toBeNull();
    expect(await sent.text()).toBe('{"label":"Catálogo","url":"/catalogo"}');
  });

  it("ok 201: acepta creación y añade x-store-slug/x-client-ip del runtime si vienen", async () => {
    const { runtime, seen } = runtimeReturning(() => jsonResponse(link, 201), {
      storeSlug: "luna",
      clientIp: "203.0.113.9",
    });

    const result = await sendMutation(
      runtime,
      incomingRequest(),
      "/panel/links",
      "POST",
      { label: "Catálogo", url: "/catalogo" },
      panelStoreLinkSchema,
    );

    expect(result).toEqual({ ok: true, data: link });
    expect(seen[0]?.headers.get("x-store-slug")).toBe("luna");
    expect(seen[0]?.headers.get("x-client-ip")).toBe("203.0.113.9");
  });

  it("400: devuelve fallo tipado con code y fieldErrors desde details; no corre parse", async () => {
    const parse = vi.fn((value: unknown) => panelStoreLinkSchema.parse(value));
    const body = {
      error: {
        code: "VALIDATION_ERROR",
        message: "Revisa los datos del enlace.",
        reason: "LINK_LIMIT_REACHED",
        details: [
          { path: "url", message: "El enlace debe empezar por http://" },
          { path: "url", message: "Duplicado" },
          { path: "label", message: "Escribe el nombre" },
        ],
        requestId: "api-req-2",
      },
    };
    const { runtime } = runtimeReturning(() => jsonResponse(body, 400));

    const result = await sendMutation(
      runtime,
      incomingRequest(),
      "/panel/links",
      "POST",
      { label: "", url: "malo" },
      parse,
    );

    expect(parse).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      fieldErrors: {
        url: "El enlace debe empezar por http://",
        label: "Escribe el nombre",
      },
      reason: "LINK_LIMIT_REACHED",
      requestId: "api-req-2",
      body,
    });
  });

  it("404 y 409: devuelven fallo tipado con su code", async () => {
    const { runtime } = runtimeReturning(() =>
      jsonResponse(
        { error: { code: "NOT_FOUND", message: "No existe.", requestId: "req-404" } },
        404,
      ),
    );
    const notFound = await sendMutation(
      runtime,
      incomingRequest(),
      "/panel/links/missing",
      "DELETE",
      undefined,
      panelStoreLinkSchema,
    );
    expect(notFound).toMatchObject({ ok: false, status: 404, code: "NOT_FOUND" });
    expect("fieldErrors" in notFound).toBe(false);

    const { runtime: runtimeConflict } = runtimeReturning(() =>
      jsonResponse(
        { error: { code: "CONFLICT", message: "Ya existe.", requestId: "req-409" } },
        409,
      ),
    );
    const conflict = await sendMutation(
      runtimeConflict,
      incomingRequest(),
      "/panel/links",
      "POST",
      { label: "A", url: "/a" },
      panelStoreLinkSchema,
    );
    expect(conflict).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
  });

  it("5xx sin code devuelve code null conservando el body parseado", async () => {
    const body = { error: { message: "Error interno." } };
    const { runtime } = runtimeReturning(() => jsonResponse(body, 503));

    const result = await sendMutation(
      runtime,
      incomingRequest(),
      "/panel/links",
      "POST",
      { label: "A", url: "/a" },
      panelStoreLinkSchema,
    );

    expect(result).toMatchObject({ ok: false, status: 503, code: null, body });
  });

  it("respuesta de error con JSON inválido devuelve code null y body null", async () => {
    const { runtime } = runtimeReturning(
      () => new Response("<html>bad gateway</html>", { status: 502 }),
    );

    const result = await sendMutation(
      runtime,
      incomingRequest(),
      "/panel/links",
      "POST",
      { label: "A", url: "/a" },
      panelStoreLinkSchema,
    );

    expect(result).toEqual({ ok: false, status: 502, code: null, body: null });
  });

  it("2xx con JSON inválido o salida inválida lanza (nunca éxito degradado)", async () => {
    const { runtime: badJson } = runtimeReturning(
      () => new Response("no-json", { status: 200 }),
    );
    await expect(
      sendMutation(badJson, incomingRequest(), "/panel/links", "POST", {}, panelStoreLinkSchema),
    ).rejects.toThrow();

    const { runtime: badShape } = runtimeReturning(() => jsonResponse({ id: "link-1" }, 200));
    await expect(
      sendMutation(badShape, incomingRequest(), "/panel/links", "POST", {}, panelStoreLinkSchema),
    ).rejects.toThrow();
  });

  it("sin transporte no llama fetch y lanza 503", async () => {
    const result = await sendMutation(
      { requestId: "req-1" },
      incomingRequest(),
      "/panel/links",
      "POST",
      { label: "A", url: "/a" },
      panelStoreLinkSchema,
    ).catch((caught: unknown) => caught);

    expect(result).toMatchObject({ status: 503, code: "SERVICE_UNAVAILABLE" });
  });
});
