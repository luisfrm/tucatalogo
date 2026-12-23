import {
  ApiClientError,
  ApiTransportError,
  sendPublicStatsEvents,
} from "@tucatalogo/api-client";
import { resolveErrorCopy } from "@tucatalogo/shared";
import { statsEventBatchSchema } from "@tucatalogo/types";

import type { Route } from "./+types/store-events";

import { logError } from "~/lib/log";
import {
  errorCodeForStatus,
  NO_STORE_HEADERS,
  requestIdFromThrown,
  statusFromThrown,
  type ResourceRouteErrorCode,
} from "~/lib/resource-route.server";
import { resolveStoreQuery, type StoreRequest } from "~/lib/runtime.server";

/**
 * Body cap. A full batch (50 events with ids of ≤ 64 chars) is ~6 KB of JSON;
 * anything bigger is rejected with 400 without parsing it.
 */
export const STORE_EVENTS_MAX_BODY_BYTES = 16 * 1024;

type StoreEventsErrorCode = ResourceRouteErrorCode | "METHOD_NOT_ALLOWED";

/**
 * Copy comes from the single map of `@tucatalogo/shared` (ADR 0004).
 * `METHOD_NOT_ALLOWED` and `BAD_GATEWAY` are not in that map (no other surface
 * uses them): `METHOD_NOT_ALLOWED` gets its own fixed copy as `fallback` and
 * `BAD_GATEWAY` falls back to the map's generic web copy. Nobody shows these
 * messages (fire-and-forget beacon); the client never reads the body.
 */
const METHOD_NOT_ALLOWED_COPY = "Método no permitido.";

function errorCopy(code: StoreEventsErrorCode): string {
  return resolveErrorCopy({
    app: "web",
    code,
    fallback: code === "METHOD_NOT_ALLOWED" ? METHOD_NOT_ALLOWED_COPY : undefined,
  });
}

/** Nested error envelope `{error:{code,message,requestId?}}` (ADR 0004). */
function errorResponse(
  status: number,
  code: StoreEventsErrorCode,
  requestId: string | null = null,
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { error: { code, message: errorCopy(code), ...(requestId ? { requestId } : {}) } },
    { status, headers: { ...NO_STORE_HEADERS, ...headers } },
  );
}

function methodNotAllowed(): Response {
  return errorResponse(405, "METHOD_NOT_ALLOWED", null, { allow: "POST" });
}

type BodyRead = { ok: true; text: string } | { ok: false };

/**
 * Reads the body as text up to `STORE_EVENTS_MAX_BODY_BYTES`: rejects early on
 * a declared `content-length` above the cap and stops reading (cancelling the
 * stream) as soon as the received bytes exceed it.
 */
async function readCappedBody(request: Request): Promise<BodyRead> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > STORE_EVENTS_MAX_BODY_BYTES) return { ok: false };
  if (!request.body) return { ok: true, text: "" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > STORE_EVENTS_MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return { ok: false };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false };
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(bytes) };
}

/** Parses the beacon body as JSON whatever its content-type; `undefined` if unparsable. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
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
  const body = await readCappedBody(request);
  if (!body.ok) {
    return errorResponse(400, "VALIDATION_ERROR", requestId);
  }
  const parsed = statsEventBatchSchema.safeParse(parseJson(body.text));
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
