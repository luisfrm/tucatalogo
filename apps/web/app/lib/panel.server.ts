import {
  ApiClientError,
  getPanelStore,
  readStoreSession,
} from "@tucatalogo/api-client";
import { documentPath } from "@tucatalogo/shared";
import type { PanelStore, StoreSessionResponse } from "@tucatalogo/types";
import { data, redirect } from "react-router";

import { logError } from "./log";
import { panelHref } from "./urls";
import {
  createRequestRuntime,
  resolveStoreRequest,
  throwApiFailure,
  type RequestRuntime,
} from "./runtime.server";
import { safePanelRedirect } from "./panel";
import type { PanelActionFailure } from "./panel-feedback";

/**
 * Contexto de `/panel-admin` (F5).
 *
 * La tienda se resuelve **solo** del `Host` (o `?siteId` en dev/local) y la
 * sesión se lee en servidor. Nunca se acepta `storeId` del formulario: el API
 * vuelve a comprobar que la sesión pertenece al dueño de esa tienda.
 */
export interface PanelContext {
  runtime: RequestRuntime;
  slug: string;
  siteId: string | null;
  session: StoreSessionResponse;
  store: PanelStore;
  cookie: string | undefined;
}

export interface PanelApiContext {
  storeSlug: string;
  cookie: string | undefined;
  clientIp: string | undefined;
}

function requestCookie(request: Request): string | undefined {
  return request.headers.get("cookie") ?? undefined;
}

function requestIp(request: Request): string | undefined {
  return request.headers.get("cf-connecting-ip") ?? undefined;
}

export function panelApiContext(
  request: Request,
  slug: string,
): PanelApiContext {
  return {
    storeSlug: slug,
    cookie: requestCookie(request),
    clientIp: requestIp(request),
  };
}

/** URL de login con `redirectTo` interno y `?siteId` de dev/local. */
export function loginRedirect(request: Request, siteId: string | null): never {
  const target = documentPath(request);
  throw redirect(
    panelHref("login", { siteId, query: { redirectTo: target } }),
  );
}

/**
 * Sesión + ficha de tienda para una ruta protegida. Sin sesión → redirect al
 * login; sesión de otro reino/tienda → 403; fallo del API → 5xx con log.
 */
export async function requirePanelContext(request: Request): Promise<PanelContext> {
  const resolved = resolveStoreRequest(request, createRequestRuntime(request));
  const context = panelApiContext(request, resolved.slug);

  let session: StoreSessionResponse;
  try {
    const result = await readStoreSession(resolved.runtime.api, context);
    session = result.data;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) {
      loginRedirect(request, resolved.siteId);
    }
    if (error instanceof ApiClientError && error.status === 403) {
      throw data(
        {
          message: "Esta sesión no pertenece al dueño de la tienda.",
          requestId: resolved.runtime.requestId,
        },
        { status: 403, statusText: "Forbidden" },
      );
    }
    throwApiFailure(resolved.runtime, error, "panel.session_failed");
  }

  let store: PanelStore;
  try {
    store = await getPanelStore(resolved.runtime.api, context);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) {
      loginRedirect(request, resolved.siteId);
    }
    throwApiFailure(resolved.runtime, error, "panel.store_failed");
  }

  return {
    runtime: resolved.runtime,
    slug: resolved.slug,
    siteId: resolved.siteId,
    session,
    store,
    cookie: context.cookie,
  };
}

/**
 * `true` cuando ya hay una sesión válida para esta tienda. Se usa en el login
 * para no mostrar el formulario a quien ya entró. Cualquier otro fallo no se
 * oculta: se propaga como 5xx.
 */
export async function hasPanelSession(request: Request): Promise<boolean> {
  const resolved = resolveStoreRequest(request, createRequestRuntime(request));
  try {
    await readStoreSession(resolved.runtime.api, panelApiContext(request, resolved.slug));
    return true;
  } catch (error) {
    if (error instanceof ApiClientError && (error.status === 401 || error.status === 403)) {
      return false;
    }
    throwApiFailure(resolved.runtime, error, "panel.session_check_failed");
  }
}

/**
 * Traduce un error de dominio/transporte al contrato de fallo de las actions
 * del panel (`{ok:false, code, fieldErrors?, status}`) sin exponer el mensaje
 * crudo del API. Los 5xx y fallos de transporte se registran con `requestId`.
 */
export function panelActionFailure(
  context: { runtime: RequestRuntime },
  event: string,
  error: unknown,
  intent?: string,
): PanelActionFailure {
  if (error instanceof ApiClientError) {
    const fieldErrors: Record<string, string> = {};
    for (const detail of error.details ?? []) {
      if (!fieldErrors[detail.path]) fieldErrors[detail.path] = detail.message;
    }
    const code = error.code || "INTERNAL";
    if (error.status >= 500) {
      logError(event, {
        requestId: context.runtime.requestId,
        status: error.status,
        code,
        reason: error.reason ?? null,
      });
    }
    return {
      ok: false,
      ...(intent !== undefined ? { intent } : {}),
      code,
      ...(error.reason !== undefined ? { reason: error.reason } : {}),
      status: error.status,
      fieldErrors,
    };
  }

  logError(event, {
    requestId: context.runtime.requestId,
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    message: error instanceof Error ? error.message : String(error),
  });
  return {
    ok: false,
    ...(intent !== undefined ? { intent } : {}),
    code: "SERVICE_UNAVAILABLE",
    status: 503,
    fieldErrors: {},
  };
}

/** Respuesta 303 que conserva cookies del API (login/logout). */
export function redirectWithCookies(target: string, setCookies: string[] = []): Response {
  const headers = new Headers();
  for (const cookie of setCookies) headers.append("set-cookie", cookie);
  return redirect(target, { status: 303, headers });
}

/** Redirección 303 a una URL interna ya construida. */
export function redirectTo(target: string): Response {
  return redirect(target, 303);
}

/** Destino del login tras autenticar: solo rutas internas de `/panel-admin`. */
export function panelLoginTarget(value: unknown, siteId: string | null): string {
  return safePanelRedirect(value, panelHref("", { siteId }));
}
