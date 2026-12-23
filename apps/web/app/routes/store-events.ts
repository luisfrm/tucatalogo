import {
  ApiClientError,
  ApiTransportError,
  sendPublicStatsEvents,
} from "@tucatalogo/api-client";
import { statsEventBatchSchema } from "@tucatalogo/types";

import type { Route } from "./+types/store-events";

import { logError } from "~/lib/log";
import { resolveStoreQuery, type StoreRequest } from "~/lib/runtime.server";

const NO_STORE_HEADERS = { "cache-control": "no-store" } as const;

type StoreEventsErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "SERVICE_UNAVAILABLE"
  | "BAD_GATEWAY";

/** Fixed Spanish copy per code; nobody shows it (fire-and-forget beacon, ADR 0004). */
const ERROR_COPY: Record<StoreEventsErrorCode, string> = {
  VALIDATION_ERROR: "El lote de eventos no es válido.",
  NOT_FOUND: "La página que buscas no existe.",
  METHOD_NOT_ALLOWED: "Método no permitido.",
  SERVICE_UNAVAILABLE: "No pudimos registrar los eventos en este momento.",
  BAD_GATEWAY: "No pudimos registrar los eventos en este momento.",
};

/** Nested error envelope `{error:{code,message,requestId?}}` (ADR 0004). */
function errorResponse(
  status: number,
  code: StoreEventsErrorCode,
  requestId: string | null = null,
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { error: { code, message: ERROR_COPY[code], ...(requestId ? { requestId } : {}) } },
    { status, headers: { ...NO_STORE_HEADERS, ...headers } },
  );
}

function methodNotAllowed(): Response {
  return errorResponse(405, "METHOD_NOT_ALLOWED", null, { allow: "POST" });
}

function statusFromThrown(error: unknown): number | null {
  if (error instanceof Response) return error.status;
  if (typeof error === "object" && error !== null && "init" in error) {
    const init = (error as { init?: { status?: unknown } }).init;
    if (typeof init?.status === "number") return init.status;
  }
  return null;
}

/** `requestId` carried by `fail()` payloads (`data({ message, requestId })`). */
function requestIdFromThrown(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "data" in error) {
    const payload = (error as { data?: unknown }).data;
    if (typeof payload === "object" && payload !== null && "requestId" in payload) {
      const requestId = (payload as { requestId?: unknown }).requestId;
      if (typeof requestId === "string" && requestId.length > 0) return requestId;
    }
  }
  return null;
}

function errorCodeForStatus(status: number): StoreEventsErrorCode {
  if (status === 404) return "NOT_FOUND";
  if (status === 400) return "VALIDATION_ERROR";
  if (status === 503) return "SERVICE_UNAVAILABLE";
  return "BAD_GATEWAY";
}

/** Reads the beacon body as JSON whatever its content-type; `undefined` if unparsable. */
async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return JSON.parse(await request.text()) as unknown;
  } catch {
    return undefined;
  }
}

/** GET is not part of the contract: the browser only POSTs beacons here. */
export function loader() {
  return methodNotAllowed();
}

/**
 * Same-origin resource route (`POST /store-events`, issue 154) that receives
 * the storefront's `navigator.sendBeacon` batches and forwards them to
 * `POST /public/:slug/events` over the server-only API service binding. The
 * store comes from the Host (or `?siteId` in dev/local), never from the body.
 * Logs never include the batch (product ids) or any client data.
 */
export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") return methodNotAllowed();

  let storeRequest: StoreRequest;
  try {
    storeRequest = resolveStoreQuery(request);
  } catch (thrown) {
    const status = statusFromThrown(thrown);
    if (status !== null) {
      return errorResponse(status, errorCodeForStatus(status), requestIdFromThrown(thrown));
    }
    const requestId = crypto.randomUUID();
    logError("store_events.runtime_error", {
      requestId,
      message: thrown instanceof Error ? thrown.message : String(thrown),
    });
    return errorResponse(503, "SERVICE_UNAVAILABLE", requestId);
  }

  const { slug, runtime } = storeRequest;
  const { requestId } = runtime;
  const parsed = statsEventBatchSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    return errorResponse(400, "VALIDATION_ERROR", requestId);
  }

  try {
    await sendPublicStatsEvents(runtime.api, slug, parsed.data);
    return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof ApiClientError) {
      // 400 = the API rejects the whole batch (e.g. a deleted product): the
      // client never retries, so it is not an operational error to log.
      if (error.status === 400) return errorResponse(400, "VALIDATION_ERROR", requestId);
      if (error.status === 404) return errorResponse(404, "NOT_FOUND", requestId);
      if (error.status === 503) {
        logError("store_events.service_unavailable", {
          requestId,
          code: error.code,
          reason: error.reason ?? null,
          apiRequestId: error.requestId ?? null,
        });
        return errorResponse(503, "SERVICE_UNAVAILABLE", requestId);
      }
      logError("store_events.api_error", {
        requestId,
        status: error.status,
        code: error.code,
        reason: error.reason ?? null,
        apiRequestId: error.requestId ?? null,
      });
      return errorResponse(502, "BAD_GATEWAY", requestId);
    }

    if (error instanceof ApiTransportError) {
      logError("store_events.transport_error", { requestId, message: error.message });
      return errorResponse(503, "SERVICE_UNAVAILABLE", requestId);
    }

    logError("store_events.invalid_response", {
      requestId,
      message: error instanceof Error ? error.message : String(error),
    });
    return errorResponse(502, "BAD_GATEWAY", requestId);
  }
}
