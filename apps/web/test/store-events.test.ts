import { STATS_EVENT_BATCH_MAX } from "@tucatalogo/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createStoreEventsQueue,
  type StoreEventsEnv,
} from "../app/lib/store-events";
import storeEventsSource from "../app/lib/store-events.ts?raw";

interface SentBeacon {
  url: string;
  body: unknown;
  type: string;
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

function setup(overrides: Partial<StoreEventsEnv> = {}) {
  const sent: SentBeacon[] = [];
  const blobs: Promise<void>[] = [];
  const sendBeacon = vi.fn((url: string, data: Blob) => {
    blobs.push(
      data.text().then((text) => {
        sent.push({ url, body: JSON.parse(text), type: data.type });
      }),
    );
    return true;
  });
  const env: StoreEventsEnv = {
    sendBeacon,
    storage: memoryStorage(),
    ...overrides,
  };
  const queue = createStoreEventsQueue(() => env);
  return {
    queue,
    env,
    sendBeacon,
    async sent() {
      await Promise.all(blobs);
      return sent;
    },
  };
}

describe("cola de eventos del storefront (issue 154)", () => {
  it("acumula en memoria sin enviar hasta el flush y expande el conteo en el lote", async () => {
    const { queue, sendBeacon, sent } = setup();

    queue.track("add_to_cart", "p1", { siteId: null });
    queue.track("add_to_cart", "p1", { siteId: null });
    queue.track("add_to_cart", "p2", { siteId: null });
    expect(sendBeacon).not.toHaveBeenCalled();
    expect(queue.pendingCount()).toBe(3);

    queue.flush();

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [beacon] = await sent();
    expect(beacon?.url).toBe("/store-events");
    expect(beacon?.type).toBe("application/json");
    expect(beacon?.body).toEqual({
      events: [
        { type: "add_to_cart", productId: "p1" },
        { type: "add_to_cart", productId: "p1" },
        { type: "add_to_cart", productId: "p2" },
      ],
    });
    expect(queue.pendingCount()).toBe(0);
  });

  it("el payload solo lleva type y productId (sin ids de usuario, cookies ni user-agent)", async () => {
    const { queue, sent } = setup();
    queue.track("whatsapp_order", "p1", { siteId: null });
    queue.flush();
    const [beacon] = await sent();
    expect(Object.keys(beacon?.body as object)).toEqual(["events"]);
    for (const event of (beacon?.body as { events: object[] }).events) {
      expect(Object.keys(event).sort()).toEqual(["productId", "type"]);
    }
  });

  it(`envía el lote al alcanzar STATS_EVENT_BATCH_MAX (${STATS_EVENT_BATCH_MAX}) y sigue acumulando el resto`, async () => {
    const { queue, sendBeacon, sent } = setup();

    for (let index = 0; index < STATS_EVENT_BATCH_MAX + 3; index += 1) {
      queue.track("add_to_cart", `p${index % 4}`, { siteId: null });
    }

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [first] = await sent();
    expect((first?.body as { events: unknown[] }).events).toHaveLength(STATS_EVENT_BATCH_MAX);
    expect(queue.pendingCount()).toBe(3);
  });

  it("flush sin eventos pendientes no envía nada", () => {
    const { queue, sendBeacon } = setup();
    queue.flush();
    expect(sendBeacon).not.toHaveBeenCalled();
  });

  it("conserva ?siteId en la URL del beacon (dev/local)", async () => {
    const { queue, sent } = setup();
    queue.track("add_to_cart", "p1", { siteId: "luna" });
    queue.flush();
    const [beacon] = await sent();
    expect(beacon?.url).toBe("/store-events?siteId=luna");
  });

  it("product_view se deduplica por producto en la sesión de la pestaña (sessionStorage)", async () => {
    const storage = memoryStorage();
    const first = setup({ storage });
    first.queue.track("product_view", "p1", { siteId: null });
    first.queue.track("product_view", "p1", { siteId: null });
    first.queue.track("product_view", "p2", { siteId: null });
    expect(first.queue.pendingCount()).toBe(2);

    // Otra carga de página en la misma pestaña (misma sessionStorage): no recuenta.
    const reload = setup({ storage });
    reload.queue.track("product_view", "p1", { siteId: null });
    expect(reload.queue.pendingCount()).toBe(0);
  });

  it("add_to_cart y whatsapp_order no se deduplican", () => {
    const { queue } = setup();
    queue.track("add_to_cart", "p1", { siteId: null });
    queue.track("add_to_cart", "p1", { siteId: null });
    queue.track("whatsapp_order", "p1", { siteId: null });
    queue.track("whatsapp_order", "p1", { siteId: null });
    expect(queue.pendingCount()).toBe(4);
  });

  it("sin sessionStorage (modo privado que lanza) cuenta con dedupe solo en memoria de la página", () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    } as unknown as Storage;

    const { queue } = setup({ storage: throwingStorage });
    expect(() => queue.track("product_view", "p1", { siteId: null })).not.toThrow();
    queue.track("product_view", "p1", { siteId: null });
    expect(queue.pendingCount()).toBe(1);

    const noStorage = setup({ storage: null });
    noStorage.queue.track("product_view", "p1", { siteId: null });
    noStorage.queue.track("product_view", "p1", { siteId: null });
    expect(noStorage.queue.pendingCount()).toBe(1);
  });

  it("sendBeacon inexistente, que devuelve false o que lanza: descarta el lote sin reintentar ni lanzar", () => {
    const missing = setup({ sendBeacon: null });
    missing.queue.track("add_to_cart", "p1", { siteId: null });
    expect(() => missing.queue.flush()).not.toThrow();
    expect(missing.queue.pendingCount()).toBe(0);

    const rejected = setup();
    rejected.sendBeacon.mockReturnValue(false);
    rejected.queue.track("add_to_cart", "p1", { siteId: null });
    rejected.queue.flush();
    rejected.queue.flush();
    expect(rejected.sendBeacon).toHaveBeenCalledTimes(1);
    expect(rejected.queue.pendingCount()).toBe(0);

    const throwing = setup();
    throwing.sendBeacon.mockImplementation(() => {
      throw new TypeError("Illegal invocation");
    });
    throwing.queue.track("add_to_cart", "p1", { siteId: null });
    expect(() => throwing.queue.flush()).not.toThrow();
    expect(throwing.queue.pendingCount()).toBe(0);
  });

  it("whatsappOrder envía primero lo pendiente y luego el pedido en un lote propio, en el acto", async () => {
    const { queue, sendBeacon, sent } = setup();
    queue.track("add_to_cart", "p9", { siteId: null });

    queue.whatsappOrder(["p1", "p2"], { siteId: null });

    expect(sendBeacon).toHaveBeenCalledTimes(2);
    const beacons = await sent();
    expect(beacons[0]?.body).toEqual({ events: [{ type: "add_to_cart", productId: "p9" }] });
    expect(beacons[1]?.body).toEqual({
      events: [
        { type: "whatsapp_order", productId: "p1" },
        { type: "whatsapp_order", productId: "p2" },
      ],
    });
    expect(queue.pendingCount()).toBe(0);
  });

  it("whatsappOrder sin productos no envía nada", () => {
    const { queue, sendBeacon } = setup();
    queue.whatsappOrder([], { siteId: null });
    expect(sendBeacon).not.toHaveBeenCalled();
  });
});

describe("disparo por ciclo de vida de la página", () => {
  const listeners = new Map<string, Set<() => void>>();
  let visibility = "visible";

  beforeEach(() => {
    listeners.clear();
    visibility = "visible";
    const addEventListener = (type: string, listener: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(listener);
    };
    vi.stubGlobal("window", { addEventListener });
    vi.stubGlobal("document", {
      addEventListener,
      get visibilityState() {
        return visibility;
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function fire(type: string) {
    for (const listener of listeners.get(type) ?? []) listener();
  }

  it("instala una sola vez los listeners y envía en pagehide y en visibilitychange→hidden", () => {
    const { queue, sendBeacon } = setup();
    queue.track("add_to_cart", "p1", { siteId: null });
    queue.track("add_to_cart", "p2", { siteId: null });
    expect(listeners.get("pagehide")?.size).toBe(1);
    expect(listeners.get("visibilitychange")?.size).toBe(1);

    fire("visibilitychange");
    expect(sendBeacon).not.toHaveBeenCalled();

    visibility = "hidden";
    fire("visibilitychange");
    expect(sendBeacon).toHaveBeenCalledTimes(1);

    queue.track("add_to_cart", "p3", { siteId: null });
    fire("pagehide");
    expect(sendBeacon).toHaveBeenCalledTimes(2);
  });
});

describe("SSR-safe", () => {
  it("importar el módulo y renderizar en servidor no toca window/navigator/sessionStorage", async () => {
    const { useTrackProductView } = await import("../app/lib/use-track-product-view");
    function View() {
      useTrackProductView("p1", null);
      return createElement("p", null, "ficha");
    }
    expect(renderToStaticMarkup(createElement(View))).toBe("<p>ficha</p>");
  });

  it("no accede a globales del navegador a nivel de módulo", () => {
    const topLevel = storeEventsSource
      .split("\n")
      .filter((line) => /^(const|let|var|export const)\b/.test(line));
    for (const line of topLevel) {
      expect(line).not.toMatch(/\b(window|navigator|sessionStorage|document)\b/);
    }
  });
});
