import { resolveConsoleApiError, resolveFieldErrors } from "@tucatalogo/shared";

/**
 * Traducción de errores del API a mensajes de UI (PLAN §8.3 / §12).
 *
 * El copy por `code`/`reason` vive en el mapa único de `@tucatalogo/shared`.
 * Estas funciones aceptan `unknown` y trabajan sobre la forma estructural del
 * error, sin atar la UI a una clase concreta y sin pintar nunca el `message`
 * crudo del API.
 */

export interface ApiErrorShape {
  status: number;
  code?: string;
  message: string;
  reason?: string;
  details?: { path: string; message: string }[];
  /**
   * Segundos de `Retry-After`. `ApiClientError` no expone cabeceras hoy; si en
   * el futuro las añade, la UI lo aprovecha sin cambiar de contrato.
   */
  retryAfterSeconds?: number;
}

export function toApiErrorShape(error: unknown): ApiErrorShape | null {
  if (!error || typeof error !== "object") return null;

  const candidate = error as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
    reason?: unknown;
    details?: unknown;
    retryAfterSeconds?: unknown;
  };

  if (typeof candidate.status !== "number") return null;
  if (typeof candidate.message !== "string" || candidate.message.trim() === "") return null;

  return {
    status: candidate.status,
    code: typeof candidate.code === "string" ? candidate.code : undefined,
    message: candidate.message,
    reason: typeof candidate.reason === "string" ? candidate.reason : undefined,
    details: Array.isArray(candidate.details)
      ? (candidate.details as { path: string; message: string }[])
      : undefined,
    retryAfterSeconds:
      typeof candidate.retryAfterSeconds === "number" ? candidate.retryAfterSeconds : undefined,
  };
}

export function isRateLimited(error: unknown): boolean {
  return toApiErrorShape(error)?.status === 429;
}

/** Mensaje para el usuario; los 429 incluyen la espera cuando está disponible. */
export function consoleErrorCopy(error: unknown, fallback?: string): string {
  return resolveConsoleApiError(toApiErrorShape(error), fallback);
}

/** Errores por campo (`details`) para pintarlos junto al input. */
export function fieldErrorsFrom(error: unknown): Record<string, string> {
  return resolveFieldErrors({ details: toApiErrorShape(error)?.details });
}

export function statusFromApiError(error: unknown): number {
  const status = toApiErrorShape(error)?.status ?? 500;
  return status >= 400 && status < 600 ? status : 500;
}
