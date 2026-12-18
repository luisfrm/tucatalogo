import { resolveErrorCopy } from "@tucatalogo/shared";
import { isRouteErrorResponse } from "react-router";

export interface RouteErrorCopy {
  status: number;
  title: string;
  message: string;
}

/** Copy fijo por status: nunca detalles internos del error. */
export function resolveRouteErrorCopy(status: number): RouteErrorCopy {
  if (status === 403) {
    return {
      status,
      title: "Sin permiso",
      message: resolveErrorCopy({ app: "web", code: "FORBIDDEN", reason: "ROLE_FORBIDDEN" }),
    };
  }
  if (status === 404) {
    return {
      status,
      title: "Página no encontrada",
      message: "La página que buscas no existe.",
    };
  }
  if (status === 503) {
    return {
      status,
      title: "Servicio no disponible",
      message: "El servicio no está disponible en este momento. Inténtalo de nuevo en unos minutos.",
    };
  }
  return {
    status,
    title: "Algo salió mal",
    message: "No pudimos completar la solicitud. Inténtalo de nuevo.",
  };
}

export function routeErrorStatus(error: unknown): number {
  if (isRouteErrorResponse(error)) return error.status;
  return 500;
}

/** 403 and 404 are expected access/navigation boundaries and are not logged. */
export function shouldLogRouteError(status: number): boolean {
  return status !== 404 && status !== 403;
}

const loggedErrors = new WeakSet<object>();

/**
 * Único punto de log del ErrorBoundary: omite 404 y evita repetir el mismo
 * error (p. ej. re-renders/StrictMode). Incluye requestId solo en el log.
 */
export function logRouteError(error: unknown, path: string, status: number): void {
  if (!shouldLogRouteError(status)) return;
  if (typeof error === "object" && error !== null) {
    if (loggedErrors.has(error)) return;
    loggedErrors.add(error);
  }
  console.error(
    JSON.stringify({
      level: "error",
      app: "web",
      event: "route.error",
      ...routeErrorDiagnostics(error, path),
    }),
  );
}

export interface RouteErrorDiagnostics {
  status: number;
  statusText?: string;
  name?: string;
  message?: string;
  stack?: string;
  path?: string;
  requestId?: string;
  data?: unknown;
}

/** Diagnóstico estructurado solo para logs (incluye requestId si el payload lo trae). */
export function routeErrorDiagnostics(error: unknown, path?: string): RouteErrorDiagnostics {
  if (isRouteErrorResponse(error)) {
    const payload =
      typeof error.data === "object" && error.data !== null
        ? (error.data as { requestId?: unknown })
        : null;
    const requestId =
      typeof payload?.requestId === "string" ? payload.requestId : undefined;
    return {
      status: error.status,
      statusText: error.statusText,
      data: error.data,
      ...(requestId !== undefined ? { requestId } : {}),
      ...(path !== undefined ? { path } : {}),
    };
  }
  if (error instanceof Error) {
    return {
      status: 500,
      name: error.name,
      message: error.message,
      stack: error.stack,
      ...(path !== undefined ? { path } : {}),
    };
  }
  return {
    status: 500,
    message: String(error),
    ...(path !== undefined ? { path } : {}),
  };
}
