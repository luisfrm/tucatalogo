import {
  ApiClientError,
  ApiTransportError,
  getPublicProductsStatus,
} from "@tucatalogo/api-client";
import { documentUrl } from "@tucatalogo/shared";
import {
  publicProductStatusInputSchema,
  publicProductStatusResponseSchema,
} from "@tucatalogo/types";

import type { Route } from "./+types/cart-check";

import { logError } from "~/lib/log";
import {
  errorCodeForStatus,
  NO_STORE_HEADERS,
  requestIdFromThrown,
  statusFromThrown,
  type ResourceRouteErrorCode,
} from "~/lib/resource-route.server";
import { resolveStoreQuery, type StoreRequest } from "~/lib/runtime.server";

type CartCheckErrorCode = ResourceRouteErrorCode;

/** Fixed Spanish copy per code; the client only reads `error.code` (ADR 0004). */
const ERROR_MESSAGES: Record<CartCheckErrorCode, string> = {
  VALIDATION_ERROR: "La solicitud de disponibilidad no es válida.",
  NOT_FOUND: "La página que buscas no existe.",
  SERVICE_UNAVAILABLE: "No pudimos verificar la disponibilidad en este momento.",
  BAD_GATEWAY: "No pudimos verificar la disponibilidad en este momento.",
};

/** Nested error envelope `{error:{code,message,requestId?}}` (ADR 0004). */
function errorResponse(
  status: number,
  code: CartCheckErrorCode,
  requestId: string | null = null,
): Response {
  return Response.json(
    {
      error: {
        code,
        message: ERROR_MESSAGES[code],
        ...(requestId ? { requestId } : {}),
      },
    },
    { status, headers: NO_STORE_HEADERS },
  );
}

function parseIdsParam(request: Request): string[] {
  const rawValues = documentUrl(request).searchParams.getAll("ids");
  if (rawValues.length === 0 || rawValues.every((value) => value.trim() === "")) {
    return [];
  }
  const ids: string[] = [];
  for (const raw of rawValues) {
    for (const part of raw.split(",")) {
      ids.push(part.trim());
    }
  }
  return ids;
}

/**
 * Same-origin resource route (`GET /cart-check?ids=...`) that reconciles
 * client cart item IDs against `POST /public/:slug/products/status` over the
 * server-only API service binding.
 */
export async function loader({ request }: Route.LoaderArgs) {
  let storeRequest: StoreRequest;
  try {
    storeRequest = resolveStoreQuery(request);
  } catch (thrown) {
    const status = statusFromThrown(thrown);
    if (status !== null) {
      return errorResponse(status, errorCodeForStatus(status), requestIdFromThrown(thrown));
    }
    // No runtime (its creation failed): mint a requestId so log and envelope correlate.
    const requestId = crypto.randomUUID();
    logError("cart.check_runtime_error", {
      requestId,
      message: thrown instanceof Error ? thrown.message : String(thrown),
    });
    return errorResponse(503, "SERVICE_UNAVAILABLE", requestId);
  }

  const { slug, runtime } = storeRequest;
  const { requestId } = runtime;
  const parsed = publicProductStatusInputSchema.safeParse({
    ids: parseIdsParam(request),
  });
  if (!parsed.success) {
    return errorResponse(400, "VALIDATION_ERROR", requestId);
  }

  try {
    const statuses = await getPublicProductsStatus(runtime.api, slug, parsed.data);
    const validated = publicProductStatusResponseSchema.parse(statuses);
    return Response.json(validated, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof ApiClientError) {
      if (error.status === 404) return errorResponse(404, "NOT_FOUND", requestId);
      if (error.status === 400) return errorResponse(400, "VALIDATION_ERROR", requestId);
      if (error.status === 503) {
        logError("cart.check_service_unavailable", {
          requestId,
          code: error.code,
          reason: error.reason ?? null,
          apiRequestId: error.requestId ?? null,
        });
        return errorResponse(503, "SERVICE_UNAVAILABLE", requestId);
      }
      logError("cart.check_api_error", {
        requestId,
        status: error.status,
        code: error.code,
        reason: error.reason ?? null,
        apiRequestId: error.requestId ?? null,
      });
      return errorResponse(502, "BAD_GATEWAY", requestId);
    }

    if (error instanceof ApiTransportError) {
      logError("cart.check_transport_error", {
        requestId,
        message: error.message,
      });
      return errorResponse(503, "SERVICE_UNAVAILABLE", requestId);
    }

    logError("cart.check_invalid_response", {
      requestId,
      message: error instanceof Error ? error.message : String(error),
    });
    return errorResponse(502, "BAD_GATEWAY", requestId);
  }
}
