import { STATS_EVENT_BATCH_MAX, type StatsEvent, type StatsEventType } from "@tucatalogo/types";

import { storeEventsHref } from "./urls";

/**
 * Captura client-side de los eventos V1 del storefront (E06, issue 154).
 *
 * - Acumula en memoria por (productId, evento) con conteo y envía el lote con
 *   `navigator.sendBeacon` a la resource route same-origin `/store-events`
 *   (`app/routes/store-events.ts`), que lo reenvía al API por service binding.
 *   El contrato no lleva conteo: el lote expande cada conteo en entradas
 *   `{ type, productId }` (el API vuelve a agrupar por producto y evento).
 * - Envío: al llegar a `STATS_EVENT_BATCH_MAX`, en `pagehide`, en
 *   `visibilitychange` → `hidden` y siempre antes de abrir WhatsApp desde la
 *   hoja del carrito (`whatsappOrder`).
 * - Fire-and-forget: sin `sendBeacon`, si devuelve `false` o si lanza, el lote
 *   se descarta sin reintentos ni errores visibles. Nunca lanza al llamador.
 * - `product_view` se deduplica por producto y sesión de pestaña con
 *   `sessionStorage`. Si `sessionStorage` no existe o lanza (modo privado), se
 *   deduplica solo en la memoria de la página: una recarga puede recontar,
 *   preferible a perder la vista o romper la ficha.
 * - Privacidad: solo `productId` y tipo. Sin cookies propias, ids persistentes,
 *   user-agent ni logs.
 * - SSR-safe: nada accede a `window`/`navigator`/`sessionStorage`/`document`
 *   a nivel de módulo ni en render; solo desde handlers y efectos.
 */

export interface StoreEventsEnv {
  sendBeacon: ((url: string, data: Blob) => boolean) | null;
  storage: Pick<Storage, "getItem" | "setItem"> | null;
}

export interface StoreEventOptions {
  /** `?siteId` de la request (solo dev/local); se conserva en la URL del beacon. */
  siteId: string | null;
}

const VIEWED_KEY_PREFIX = "tucatalogo:stats:viewed:";

function eventKey(type: StatsEventType, productId: string): string {
  return `${type}\u0000${productId}`;
}

export function createStoreEventsQueue(getEnv: () => StoreEventsEnv) {
  const pending = new Map<string, { type: StatsEventType; productId: string; count: number }>();
  const viewedInPage = new Set<string>();
  let pendingTotal = 0;
  let siteId: string | null = null;
  let lifecycleInstalled = false;

  function safeEnv(): StoreEventsEnv {
    try {
      return getEnv();
    } catch {
      return { sendBeacon: null, storage: null };
    }
  }

  function installLifecycleListeners(): void {
    if (lifecycleInstalled) return;
    if (typeof window === "undefined" || typeof document === "undefined") return;
    lifecycleInstalled = true;
    try {
      window.addEventListener("pagehide", () => flush());
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") flush();
      });
    } catch {
      // Sin listeners: el lote sale al llegar al tope o antes de WhatsApp.
    }
  }

  /** `true` si es la primera vista del producto en esta sesión de pestaña. */
  function firstViewInSession(productId: string, storage: StoreEventsEnv["storage"]): boolean {
    if (viewedInPage.has(productId)) return false;
    viewedInPage.add(productId);
    if (!storage) return true;
    const key = `${VIEWED_KEY_PREFIX}${productId}`;
    try {
      if (storage.getItem(key) !== null) return false;
      storage.setItem(key, "1");
    } catch {
      // sessionStorage no disponible: queda el dedupe en memoria de la página.
    }
    return true;
  }

  function flush(): void {
    if (pendingTotal === 0) return;
    const events: StatsEvent[] = [];
    for (const { type, productId, count } of pending.values()) {
      for (let index = 0; index < count; index += 1) events.push({ type, productId });
    }
    pending.clear();
    pendingTotal = 0;

    const { sendBeacon } = safeEnv();
    if (!sendBeacon) return;
    try {
      const body = new Blob([JSON.stringify({ events })], { type: "application/json" });
      // `false` = el navegador no encoló el beacon: se descarta sin reintentar.
      sendBeacon(storeEventsHref({ siteId }), body);
    } catch {
      // Fire-and-forget: la analítica nunca rompe el storefront.
    }
  }

  function track(type: StatsEventType, productId: string, options: StoreEventOptions): void {
    try {
      installLifecycleListeners();
      if (type === "product_view" && !firstViewInSession(productId, safeEnv().storage)) return;
      if (pendingTotal > 0 && options.siteId !== siteId) flush();
      siteId = options.siteId;

      const key = eventKey(type, productId);
      const entry = pending.get(key);
      if (entry) entry.count += 1;
      else pending.set(key, { type, productId, count: 1 });
      pendingTotal += 1;

      if (pendingTotal >= STATS_EVENT_BATCH_MAX) flush();
    } catch {
      // Fire-and-forget.
    }
  }

  /**
   * Pedido por WhatsApp desde la hoja: envía lo pendiente y, en un lote
   * propio, un `whatsapp_order` por producto del pedido. Síncrono (beacon
   * encolado), así no retrasa la apertura de `wa.me`. Lote separado: si el API
   * rechaza uno (todo o nada), no arrastra al otro.
   */
  function whatsappOrder(productIds: readonly string[], options: StoreEventOptions): void {
    if (productIds.length === 0) return;
    flush();
    for (const productId of productIds) track("whatsapp_order", productId, options);
    flush();
  }

  return {
    track,
    flush,
    whatsappOrder,
    pendingCount: () => pendingTotal,
  };
}

function browserEnv(): StoreEventsEnv {
  const sendBeacon =
    typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function"
      ? (url: string, data: Blob) => navigator.sendBeacon(url, data)
      : null;
  let storage: StoreEventsEnv["storage"] = null;
  try {
    storage = typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    storage = null;
  }
  return { sendBeacon, storage };
}

let browserQueue: ReturnType<typeof createStoreEventsQueue> | null = null;

function queue(): ReturnType<typeof createStoreEventsQueue> {
  browserQueue ??= createStoreEventsQueue(browserEnv);
  return browserQueue;
}

export function trackProductView(productId: string, options: StoreEventOptions): void {
  queue().track("product_view", productId, options);
}

export function trackAddToCart(productId: string, options: StoreEventOptions): void {
  queue().track("add_to_cart", productId, options);
}

export function trackWhatsappOrder(productIds: readonly string[], options: StoreEventOptions): void {
  queue().whatsappOrder(productIds, options);
}
