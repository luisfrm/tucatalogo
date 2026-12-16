import { ApiTransportError, SERVICE_BINDING_BASE_URL, type ApiServiceBinding, type ApiTransport } from "./transport";
import {
  ApiResponseError,
  apiResponseErrorFromResponse,
  parseApiErrorBody,
} from "./errors";

export { ApiClientError, ApiResponseError } from "./errors";

/** Cabeceras del navegador que se reenvían al API (nunca `host`). */
const FORWARDED_REQUEST_HEADERS = [
  "accept",
  "authorization",
  "content-type",
  "cookie",
  "origin",
  "referer",
  "x-requested-with",
] as const;

/** Copia al API solo las cabeceras permitidas de la request entrante. */
export function forwardRequestHeaders(request: Request): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return headers;
}

export interface Parseable<T> {
  parse(value: unknown): T;
}

export type ApiParser<T> = Parseable<T> | ((value: unknown) => T);

export function applyParser<T>(parser: ApiParser<T>, value: unknown): T {
  return typeof parser === "function" ? parser(value) : parser.parse(value);
}

export type ServerApiLogger = (event: string, fields: Record<string, unknown>) => void;

/** Cliente existente con transporte suficiente para el motor (p. ej. `ApiClient`). */
export interface ServerApiClient {
  baseUrl: string;
  fetch: typeof fetch;
}

export interface ServerApiApiContext {
  cookie?: string;
  storeSlug?: string;
  clientIp?: string;
}

/**
 * Runtime del motor: binding de service binding o `API_INTERNAL_URL` local,
 * o un transporte/cliente existente para envolver las funciones de dominio.
 * Si falta el binding no hay fallback: `request()` responde 503 + log.
 */
export interface ServerApiRuntime {
  API?: ApiServiceBinding;
  API_INTERNAL_URL?: string;
  env?: {
    API?: ApiServiceBinding;
    API_INTERNAL_URL?: string;
  };
  api?: ServerApiClient;
  transport?: ApiTransport;
  requestId?: string;
  log?: ServerApiLogger;
  logError?: ServerApiLogger;
  storeSlug?: string;
  clientIp?: string;
  apiContext?: ServerApiApiContext;
}

export type ServerApiBody =
  | BodyInit
  | Record<string, unknown>
  | unknown[]
  | number
  | boolean;

export interface ServerApiRequestInit extends Omit<RequestInit, "body"> {
  body?: ServerApiBody | null;
  /** Atajo: serializa este valor como JSON y fuerza `content-type: application/json`. */
  json?: unknown;
}

export interface ServerApi {
  readonly runtime: ServerApiRuntime;
  /** Devuelve la `Response` cruda (incluidos non-2xx) del API. */
  request(path: string, init?: ServerApiRequestInit): Promise<Response>;
  /** Parsea el JSON; en non-2xx lanza `ApiResponseError`. */
  json<T>(path: string, init?: ServerApiRequestInit, parse?: ApiParser<T>): Promise<T>;
}

export interface MutationFailure {
  ok: false;
  status: number;
  code: string | null;
  body: unknown;
  fieldErrors?: Record<string, string>;
  reason?: string;
  requestId?: string;
}

export type MutationResult<T> =
  | { ok: true; data: T }
  | MutationFailure;

interface ResolvedTransport {
  baseUrl: string;
  send(url: string, init: RequestInit): Promise<Response>;
}

function resolveTransport(runtime: ServerApiRuntime): ResolvedTransport | null {
  if (runtime.transport) {
    const transport = runtime.transport;
    return {
      baseUrl: transport.baseUrl,
      send: (url, init) => transport.fetch(url, init),
    };
  }

  if (runtime.api) {
    const api = runtime.api;
    return {
      baseUrl: api.baseUrl,
      send: (url, init) => api.fetch(url, init),
    };
  }

  const binding = runtime.API ?? runtime.env?.API;
  if (binding) {
    return {
      baseUrl: SERVICE_BINDING_BASE_URL,
      send: (url, init) => {
        const request = new Request(url, init);
        return binding.fetch(request);
      },
    };
  }

  const localUrl = (runtime.API_INTERNAL_URL ?? runtime.env?.API_INTERNAL_URL)?.trim();
  if (localUrl) {
    const baseUrl = localUrl.replace(/\/+$/, "");
    return {
      baseUrl,
      send: (url, init) => globalThis.fetch(url, init),
    };
  }

  return null;
}

function logMissingTransport(runtime: ServerApiRuntime, path: string): void {
  const fields = {
    requestId: runtime.requestId ?? null,
    path,
    status: 503,
  };
  const logger = runtime.logError ?? runtime.log;
  if (logger) {
    logger("api.missing_transport", fields);
    return;
  }
  console.error(
    JSON.stringify({ level: "error", app: "api-client", event: "api.missing_transport", ...fields }),
  );
}

function isFormDataValue(value: unknown): value is FormData {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

function isBodyInitValue(value: unknown): value is BodyInit {
  return (
    typeof value === "string" ||
    isFormDataValue(value) ||
    (typeof Blob !== "undefined" && value instanceof Blob) ||
    (typeof URLSearchParams !== "undefined" && value instanceof URLSearchParams) ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    (typeof ReadableStream !== "undefined" && value instanceof ReadableStream)
  );
}

function buildRequestInit(init: ServerApiRequestInit | undefined): RequestInit {
  const { body: rawBody, json, ...rest } = init ?? {};
  const headers = new Headers(init?.headers);
  headers.delete("host");

  let body: BodyInit | undefined;
  if (json !== undefined) {
    body = JSON.stringify(json);
    headers.set("content-type", "application/json");
  } else if (rawBody !== undefined && rawBody !== null) {
    if (isBodyInitValue(rawBody)) {
      if (typeof rawBody === "string") {
        body = rawBody;
        headers.set("content-type", "application/json");
      } else {
        body = rawBody;
        if (isFormDataValue(rawBody)) headers.delete("content-type");
      }
    } else {
      body = JSON.stringify(rawBody);
      headers.set("content-type", "application/json");
    }
  }

  // En GET/HEAD sin body no se manda content-type.
  if (body === undefined) headers.delete("content-type");

  const requestInit: RequestInit = { ...rest, headers };
  if (body !== undefined) requestInit.body = body;
  return requestInit;
}

function normalizePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

async function sendRequest(
  runtime: ServerApiRuntime,
  path: string,
  init?: ServerApiRequestInit,
): Promise<Response> {
  const transport = resolveTransport(runtime);
  if (!transport) {
    logMissingTransport(runtime, path);
    throw new ApiResponseError(path, 503, "SERVICE_UNAVAILABLE", {
      message: "El API no está disponible en este momento.",
      ...(runtime.requestId !== undefined ? { requestId: runtime.requestId } : {}),
    });
  }

  const baseUrl = transport.baseUrl.replace(/\/+$/, "");
  const url = `${baseUrl}${normalizePath(path)}`;
  const requestInit = buildRequestInit(init);

  try {
    return await transport.send(url, requestInit);
  } catch (error) {
    if (error instanceof ApiTransportError) throw error;
    throw new ApiTransportError(error instanceof Error ? error.message : String(error));
  }
}

async function readJson<T>(
  runtime: ServerApiRuntime,
  path: string,
  init?: ServerApiRequestInit,
  parse?: ApiParser<T>,
): Promise<T> {
  const response = await sendRequest(runtime, path, init);
  if (!response.ok) throw await apiResponseErrorFromResponse(response, path);

  if (response.status === 204) {
    if (parse) return applyParser(parse, undefined);
    return undefined as T;
  }

  const raw: unknown = await response.json();
  return parse ? applyParser(parse, raw) : (raw as T);
}

/** Motor único de peticiones al API por service binding (o URL local). */
export function createServerApi(runtime: ServerApiRuntime): ServerApi {
  return {
    runtime,
    request: (path, init) => sendRequest(runtime, path, init),
    json: <T>(path: string, init?: ServerApiRequestInit, parse?: ApiParser<T>) =>
      readJson<T>(runtime, path, init, parse),
  };
}

function applyContextHeaders(headers: Headers, runtime: ServerApiRuntime): void {
  const context = runtime.apiContext;
  if (context?.cookie) headers.set("cookie", context.cookie);
  const storeSlug = context?.storeSlug ?? runtime.storeSlug;
  if (storeSlug) headers.set("x-store-slug", storeSlug);
  const clientIp = context?.clientIp ?? runtime.clientIp;
  if (clientIp) headers.set("x-client-ip", clientIp);
}

/**
 * Ejecuta una mutación JSON y devuelve un resultado tipado:
 * - 2xx: `{ok:true,data}` con `parse` Zod aplicado sobre la salida (lanza si es inválida).
 * - non-2xx: `{ok:false,status,code,body,fieldErrors?}`; nunca interpreta un error como éxito.
 * - fallo de transporte (sin binding/fetch): lanza 503 tras registrar el log (sin fallback).
 */
export async function sendMutation<T>(
  runtime: ServerApiRuntime,
  request: Request,
  path: string,
  method: string,
  input: unknown,
  parse: ApiParser<T>,
): Promise<MutationResult<T>> {
  const api = createServerApi(runtime);
  const headers = forwardRequestHeaders(request);
  applyContextHeaders(headers, runtime);

  const upperMethod = method.toUpperCase();
  const init: ServerApiRequestInit = { method: upperMethod, headers };
  if (input !== undefined && upperMethod !== "GET" && upperMethod !== "HEAD") {
    init.body = JSON.stringify(input);
  }

  const response = await api.request(path, init);
  if (response.ok) {
    if (response.status === 204) {
      return { ok: true, data: applyParser(parse, undefined) };
    }
    const raw: unknown = await response.json();
    return { ok: true, data: applyParser(parse, raw) };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const parsed = parseApiErrorBody(body);

  const failure: MutationFailure = {
    ok: false,
    status: response.status,
    code: parsed.code,
    body,
  };
  if (Object.keys(parsed.fieldErrors).length > 0) failure.fieldErrors = parsed.fieldErrors;
  if (parsed.reason !== undefined) failure.reason = parsed.reason;
  if (parsed.requestId !== undefined) failure.requestId = parsed.requestId;
  return failure;
}
