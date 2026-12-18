import {
  CURRENCIES,
  PUBLIC_PRODUCT_STATUS_MAX_IDS,
  type Currency,
  type MediaImage,
  type PublicProductAvailability,
  type PublicProductStatusItem,
  type PublicProductStatusResponse,
} from "@tucatalogo/types";

import type { CartItem, CartItemRefresh } from "./cart-store";

export type CartItemAvailability = PublicProductAvailability;
export type CartAvailabilityMap = Record<string, CartItemAvailability>;
export type CartReconcileStatus = "idle" | "checking" | "ready" | "error";

export interface CartReconcileOutcome {
  availability: CartAvailabilityMap;
  refreshes: CartItemRefresh[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isCurrency(value: unknown): value is Currency {
  return typeof value === "string" && (CURRENCIES as readonly string[]).includes(value);
}

function parseMediaImage(value: unknown): MediaImage | null {
  // Keep runtime validation client-safe without bundling Zod into the storefront.
  if (!isRecord(value)) return null;
  if (
    !isNonEmptyString(value.id) ||
    typeof value.alt !== "string" ||
    typeof value.width !== "number" ||
    typeof value.height !== "number" ||
    typeof value.sortOrder !== "number" ||
    !isNonEmptyString(value.fullUrl) ||
    !isNonEmptyString(value.thumbUrl)
  ) {
    return null;
  }

  return {
    id: value.id,
    alt: value.alt,
    width: value.width,
    height: value.height,
    sortOrder: value.sortOrder,
    fullUrl: value.fullUrl,
    thumbUrl: value.thumbUrl,
  };
}

function parseStatusItem(value: unknown): PublicProductStatusItem | null {
  if (!isRecord(value)) return null;
  const { id, status } = value;
  if (!isNonEmptyString(id)) return null;

  if (status === "inactive" || status === "deleted") {
    return { id, status };
  }

  if (status === "active") {
    const { name, priceMinor, currency, image } = value;
    if (!isNonEmptyString(name)) return null;
    if (
      typeof priceMinor !== "number" ||
      !Number.isSafeInteger(priceMinor) ||
      priceMinor < 0
    ) {
      return null;
    }
    if (!isCurrency(currency)) return null;

    if (image === null) {
      return { id, status: "active", name, priceMinor, currency, image: null };
    }

    const parsedImage = parseMediaImage(image);
    if (!parsedImage) return null;

    return {
      id,
      status: "active",
      name,
      priceMinor,
      currency,
      image: parsedImage,
    };
  }

  return null;
}

/**
 * Validates the JSON payload returned by `/cart-check` on the client.
 * Returns `null` for error envelopes or malformed payloads (never fakes valid data).
 */
export function parseCartCheckResponse(value: unknown): PublicProductStatusResponse | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;

  const items: PublicProductStatusItem[] = [];
  for (const entry of value.items) {
    const parsed = parseStatusItem(entry);
    if (!parsed) return null;
    items.push(parsed);
  }
  return { items };
}

/**
 * Dedupes cart ids (dropping blanks) and splits them into batches that
 * `/cart-check` accepts (`PUBLIC_PRODUCT_STATUS_MAX_IDS` per request), so a
 * cart with more distinct products than the API limit can still be reconciled.
 */
export function planCartCheckBatches(ids: readonly string[]): string[][] {
  const unique = [...new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0))];
  const batches: string[][] = [];
  for (let start = 0; start < unique.length; start += PUBLIC_PRODUCT_STATUS_MAX_IDS) {
    batches.push(unique.slice(start, start + PUBLIC_PRODUCT_STATUS_MAX_IDS));
  }
  return batches;
}

/**
 * Validates one `/cart-check` batch payload and appends its statuses to the
 * accumulated ones. Returns `null` for error envelopes, malformed payloads, or
 * a 200 response missing any requested id: an unclassified id must never be
 * treated as available (rule 10: no silent fallbacks).
 */
export function mergeCartCheckBatch(
  accumulated: readonly PublicProductStatusItem[],
  requestedIds: readonly string[],
  payload: unknown,
): PublicProductStatusItem[] | null {
  const parsed = parseCartCheckResponse(payload);
  if (!parsed) return null;

  const returnedIds = new Set(parsed.items.map((entry) => entry.id));
  if (requestedIds.some((id) => !returnedIds.has(id))) return null;

  return [...accumulated, ...parsed.items];
}

/**
 * Maps `/cart-check` statuses to an availability lookup and collects fresh
 * snapshots for `active` items whose name, price, currency, or thumb changed.
 */
export function applyCartReconciliation(
  items: readonly CartItem[],
  response: PublicProductStatusResponse,
): CartReconcileOutcome {
  const availability: CartAvailabilityMap = {};
  const activeById = new Map<string, Extract<PublicProductStatusItem, { status: "active" }>>();

  for (const entry of response.items) {
    availability[entry.id] = entry.status;
    if (entry.status === "active") {
      activeById.set(entry.id, entry);
    }
  }

  const refreshes: CartItemRefresh[] = [];
  for (const item of items) {
    const fresh = activeById.get(item.id);
    if (!fresh) continue;

    const freshThumb = fresh.image?.thumbUrl ?? null;
    if (
      item.name !== fresh.name ||
      item.priceMinor !== fresh.priceMinor ||
      item.currency !== fresh.currency ||
      item.image !== freshThumb
    ) {
      refreshes.push({
        id: item.id,
        name: fresh.name,
        priceMinor: fresh.priceMinor,
        currency: fresh.currency,
        image: freshThumb,
      });
    }
  }

  return { availability, refreshes };
}

/** Unchecked items remain available until reconciliation classifies them otherwise. */
export function isCartItemAvailable(
  id: string,
  availability: CartAvailabilityMap,
): boolean {
  const status = availability[id];
  return status !== "inactive" && status !== "deleted";
}

/** Filters cart items to those eligible for totals and WhatsApp checkout. */
export function selectAvailableCartItems(
  items: readonly CartItem[],
  availability: CartAvailabilityMap,
): CartItem[] {
  return items.filter((item) => isCartItemAvailable(item.id, availability));
}

/** Spanish UI badge label for unavailable cart items. */
export function cartItemStatusLabel(status: CartItemAvailability | undefined): string | null {
  if (status === "inactive") return "No disponible";
  if (status === "deleted") return "Producto eliminado";
  return null;
}
