/**
 * Helpers shared by the storefront's JSON resource routes (`cart-check`,
 * `store-events`): no-store headers and mapping of the `data()`/`Response`
 * objects thrown by `resolveStoreQuery` to the `{error:{code,...}}` envelope.
 */

export const NO_STORE_HEADERS = { "cache-control": "no-store" } as const;

/** Codes a resolution failure or an API status maps to. */
export type ResourceRouteErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "SERVICE_UNAVAILABLE"
  | "BAD_GATEWAY";

export function statusFromThrown(error: unknown): number | null {
  if (error instanceof Response) return error.status;
  if (typeof error === "object" && error !== null && "init" in error) {
    const init = (error as { init?: { status?: unknown } }).init;
    if (typeof init?.status === "number") return init.status;
  }
  return null;
}

/** `requestId` carried by `fail()` payloads (`data({ message, requestId })`). */
export function requestIdFromThrown(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "data" in error) {
    const payload = (error as { data?: unknown }).data;
    if (typeof payload === "object" && payload !== null && "requestId" in payload) {
      const requestId = (payload as { requestId?: unknown }).requestId;
      if (typeof requestId === "string" && requestId.length > 0) return requestId;
    }
  }
  return null;
}

export function errorCodeForStatus(status: number): ResourceRouteErrorCode {
  if (status === 404) return "NOT_FOUND";
  if (status === 400) return "VALIDATION_ERROR";
  if (status === 503) return "SERVICE_UNAVAILABLE";
  return "BAD_GATEWAY";
}
