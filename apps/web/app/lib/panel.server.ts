import {
  ApiClientError,
  getPanelStore,
  readStoreSession,
  type MutationFailure,
  type ServerApiRuntime,
} from "@tucatalogo/api-client";
import {
  can,
  canRead,
  documentPath,
  type PermissionAction,
  type PermissionModule,
} from "@tucatalogo/shared";
import {
  storeRoleSchema,
  type PanelStore,
  type StoreRole,
  type StoreSessionResponse,
  type StoreStatus,
  type SuspendedBy,
} from "@tucatalogo/types";
import { data, redirect } from "react-router";

import { logError } from "./log";
import { safePanelRedirect } from "./panel";
import { panelErrorCopy, type PanelActionFailure } from "./panel-feedback";
import {
  createRequestRuntime,
  fail,
  resolveStoreRequest,
  throwApiFailure,
  type RequestRuntime,
} from "./runtime.server";
import { panelHref } from "./urls";

/**
 * Store metadata needed by `PanelShell` and non-settings panel pages.
 * Populated from `getPanelStore` for owner/editor and from `session.store`
 * for `reader` (who does not have `settings:read` permission).
 */
export interface PanelStoreSummary {
  id: string;
  slug: string;
  name: string;
  status: StoreStatus;
  logoUrl: string | null;
  suspendedBy: SuspendedBy | null;
  suspendedReason: string | null;
}

/**
 * Contexto de `/panel-admin` (F5).
 *
 * La tienda se resuelve **solo** del `Host` (o `?siteId` en dev/local) y la
 * sesión se lee en servidor. Nunca se acepta `storeId` del formulario: el API
 * vuelve a comprobar que la sesión pertenece a un miembro activo de esa tienda.
 */
export interface PanelContext {
  runtime: RequestRuntime;
  slug: string;
  siteId: string | null;
  session: StoreSessionResponse;
  role: StoreRole;
  panelStore: PanelStore | null;
  store: PanelStoreSummary;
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
 * Sesión + rol + ficha de tienda para una ruta protegida.
 * Sin sesión (401) o expulsado/ajeno (403) → redirect al login; rol ausente o
 * inválido → 500 + log; `reader` no llama `getPanelStore` (evita 403).
 */
export async function requirePanelContext(request: Request): Promise<PanelContext> {
  const resolved = resolveStoreRequest(request, createRequestRuntime(request));
  const context = panelApiContext(request, resolved.slug);

  let session: StoreSessionResponse;
  try {
    const result = await readStoreSession(resolved.runtime.api, context);
    session = result.data;
  } catch (error) {
    if (error instanceof ApiClientError && (error.status === 401 || error.status === 403)) {
      loginRedirect(request, resolved.siteId);
    }
    throwApiFailure(resolved.runtime, error, "panel.session_failed");
  }

  const parsedRole = storeRoleSchema.safeParse(session.role);
  if (!parsedRole.success) {
    fail(
      resolved.runtime.requestId,
      500,
      "No pudimos validar tu rol en la tienda.",
      "panel.invalid_session_role",
      { role: session.role ?? null },
    );
  }
  const role = parsedRole.data;

  let panelStore: PanelStore | null = null;
  let store: PanelStoreSummary;

  if (canRead(role, "settings")) {
    try {
      const fetched = await getPanelStore(resolved.runtime.api, context);
      panelStore = fetched;
      store = fetched;
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (
          error.status === 401 ||
          (error.status === 403 && error.reason === "STORE_MISMATCH")
        ) {
          loginRedirect(request, resolved.siteId);
        }
      }
      throwApiFailure(resolved.runtime, error, "panel.store_failed");
    }
  } else {
    store = {
      id: session.store.id,
      slug: session.store.slug,
      name: session.store.name,
      status: session.store.status,
      logoUrl: null,
      suspendedBy: null,
      suspendedReason: null,
    };
  }

  return {
    runtime: resolved.runtime,
    slug: resolved.slug,
    siteId: resolved.siteId,
    session,
    role,
    panelStore,
    store,
    cookie: context.cookie,
  };
}

/** Enforces the shared role permission matrix in panel loaders before rendering. */
export function requirePanelPermission(
  context: PanelContext,
  module: PermissionModule,
  action: PermissionAction,
): void {
  if (can(context.role, module, action)) return;
  throw data(
    {
      code: "FORBIDDEN",
      reason: "ROLE_FORBIDDEN",
      message: panelErrorCopy("FORBIDDEN", "ROLE_FORBIDDEN"),
      requestId: context.runtime.requestId,
    },
    { status: 403, statusText: "Forbidden" },
  );
}

/** Handles API failures in panel loaders: 401/STORE_MISMATCH -> login, ROLE_FORBIDDEN -> 403, else 5xx. */
export function handlePanelLoaderError(
  request: Request,
  context: PanelContext,
  error: unknown,
  event: string,
): never {
  if (error instanceof ApiClientError) {
    if (
      error.status === 401 ||
      (error.status === 403 && error.reason === "STORE_MISMATCH")
    ) {
      loginRedirect(request, context.siteId);
    }
    if (error.status === 403) {
      throw data(
        {
          code: error.code || "FORBIDDEN",
          reason: error.reason ?? "ROLE_FORBIDDEN",
          message: panelErrorCopy(error.code, error.reason),
          requestId: context.runtime.requestId,
        },
        { status: 403, statusText: "Forbidden" },
      );
    }
  }
  throwApiFailure(context.runtime, error, event);
}

/** Builds a `ServerApiRuntime` for `sendMutation` reusing the resolved panel context. */
export function panelMutationRuntime(
  context: PanelContext,
  request: Request,
): ServerApiRuntime {
  return {
    api: context.runtime.api,
    requestId: context.runtime.requestId,
    logError: (event, fields) => logError(event, fields),
    apiContext: panelApiContext(request, context.slug),
  };
}

/** Maps a `MutationFailure` from `sendMutation` to `PanelActionFailure` without raw API messages. */
export function panelMutationFailure(
  context: { runtime: RequestRuntime },
  event: string,
  failure: MutationFailure,
  intent?: string,
): PanelActionFailure {
  const code = failure.code || "INTERNAL";
  if (failure.status >= 500) {
    logError(event, {
      requestId: context.runtime.requestId,
      status: failure.status,
      code,
      reason: failure.reason ?? null,
    });
  }
  return {
    ok: false,
    ...(intent !== undefined ? { intent } : {}),
    code,
    ...(failure.reason !== undefined ? { reason: failure.reason } : {}),
    status: failure.status,
    fieldErrors: failure.fieldErrors ?? {},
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
