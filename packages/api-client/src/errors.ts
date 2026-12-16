import type { ErrorDetail } from "@tucatalogo/types";

/** Error de dominio del API tal como lo consumen loaders/actions. */
export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly reason?: string,
    readonly details?: ErrorDetail[],
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export interface ApiResponseErrorOptions {
  message?: string;
  reason?: string;
  details?: ErrorDetail[];
  requestId?: string;
  fieldErrors?: Record<string, string>;
  body?: unknown;
}

/**
 * Error de una respuesta non-2xx del motor de transporte.
 *
 * Extiende `ApiClientError` para conservar el contrato de los loaders/actions
 * existentes (`instanceof ApiClientError`, `status`, `code`, `reason`, ...).
 */
export class ApiResponseError extends ApiClientError {
  readonly path: string;
  readonly body: unknown;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    path: string,
    status: number,
    code: string | null,
    options: ApiResponseErrorOptions = {},
  ) {
    super(
      status,
      code ?? "INTERNAL",
      options.message ?? "Error del API.",
      options.reason,
      options.details,
      options.requestId,
    );
    this.name = "ApiResponseError";
    this.path = path;
    this.body = options.body ?? null;
    this.fieldErrors = options.fieldErrors;
  }
}

export interface ParsedApiError {
  code: string | null;
  message: string;
  reason?: string;
  details?: ErrorDetail[];
  requestId?: string;
  fieldErrors: Record<string, string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown> | null, key: string): string | undefined {
  if (!record) return undefined;
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function readDetails(record: Record<string, unknown> | null): ErrorDetail[] | undefined {
  if (!record || !Array.isArray(record.details)) return undefined;
  const details: ErrorDetail[] = [];
  for (const entry of record.details) {
    if (!isRecord(entry)) continue;
    const path = entry.path;
    const message = entry.message;
    if (typeof path === "string" && typeof message === "string") {
      details.push({ path, message });
    }
  }
  return details;
}

function readFieldErrors(
  record: Record<string, unknown> | null,
  details: ErrorDetail[] | undefined,
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  if (record && isRecord(record.fieldErrors)) {
    for (const [key, value] of Object.entries(record.fieldErrors)) {
      if (typeof value === "string" && value.length > 0 && !(key in fieldErrors)) {
        fieldErrors[key] = value;
      }
    }
  }
  for (const detail of details ?? []) {
    if (!(detail.path in fieldErrors)) fieldErrors[detail.path] = detail.message;
  }
  return fieldErrors;
}

/** Lee el envelope anidado `{error:{code,message,reason,details,requestId}}` sin confiar en su forma. */
export function parseApiErrorBody(body: unknown): ParsedApiError {
  const root = isRecord(body) ? body : null;
  const nested = root && isRecord(root.error) ? root.error : null;
  const source = nested ?? root;

  const details = readDetails(source);
  const code = readString(source, "code");
  const message = readString(source, "message")?.trim() || "Error del API.";
  const reason = readString(source, "reason");
  const requestId = readString(source, "requestId");

  return {
    code: code && code.length > 0 ? code : null,
    message,
    ...(reason !== undefined ? { reason } : {}),
    ...(details !== undefined ? { details } : {}),
    ...(requestId !== undefined ? { requestId } : {}),
    fieldErrors: readFieldErrors(source, details),
  };
}

/** Construye `ApiResponseError` leyendo el cuerpo una sola vez. */
export async function apiResponseErrorFromResponse(
  response: Response,
  path: string,
): Promise<ApiResponseError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const parsed = parseApiErrorBody(body);
  const fieldErrors =
    Object.keys(parsed.fieldErrors).length > 0 ? parsed.fieldErrors : undefined;

  return new ApiResponseError(path, response.status, parsed.code, {
    message: parsed.message,
    ...(parsed.reason !== undefined ? { reason: parsed.reason } : {}),
    ...(parsed.details !== undefined ? { details: parsed.details } : {}),
    ...(parsed.requestId !== undefined ? { requestId: parsed.requestId } : {}),
    ...(fieldErrors !== undefined ? { fieldErrors } : {}),
    body,
  });
}
