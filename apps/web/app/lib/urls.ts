import { documentUrl } from "@tucatalogo/shared";

import { parseInternalPath } from "./internal-path";
import type { AppEnvironment } from "./store-context";

/**
 * URLs del storefront. Todo enlaces internos se construyen aquí para conservar
 * `?siteId` (solo dev/local) y los filtros del catálogo.
 */

export type QueryValue = string | number | undefined | null;

export interface StoreHrefOptions {
  /** `?siteId` de la request actual (solo dev/local). */
  siteId?: string | null;
  query?: Record<string, QueryValue>;
}

function appendQuery(path: string, options: StoreHrefOptions = {}): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text.length === 0) continue;
    params.set(key, text);
  }

  if (options.siteId && !params.has("siteId")) {
    params.set("siteId", options.siteId);
  }

  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

export function storeHref(path: string, options: StoreHrefOptions = {}): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return appendQuery(normalized, options);
}

/**
 * Enlaces internos del panel del dueño. `path` es relativo a `/panel-admin`
 * (`""` para el dashboard). Conserva `?siteId` en local/dev igual que el
 * storefront, para que el dueño no pierda la tienda al navegar.
 */
export function panelHref(subpath = "", options: StoreHrefOptions = {}): string {
  const clean = subpath.replace(/^\/+/, "");
  const path = clean ? `/panel-admin/${clean}` : "/panel-admin";
  return storeHref(path, options);
}

export type CatalogSort = "default" | "price-asc" | "price-desc";

/** Tope del contrato de `maxPrice` (mismo que `priceMinor` del panel, issue #8). */
export const MAX_PRICE_MINOR = 100_000_000;

export interface CatalogQuery {
  category: string | null;
  q: string | null;
  /** Precio máximo en unidad mínima de la moneda de la tienda; `null` = sin filtro. */
  maxPrice: number | null;
  page: number;
  sort: CatalogSort;
}

function queryText(value: string | null, max: number): string | null {
  if (value === null) return null;
  const text = value.trim();
  if (text.length === 0) return null;
  return text.slice(0, max);
}

function parseCatalogSort(value: string | null): CatalogSort {
  if (value === "price-asc" || value === "price-desc") return value;
  return "default";
}

/**
 * Valida un `maxPrice` en unidad mínima: entero `0..MAX_PRICE_MINOR`.
 * Vacío o corrupto → `null` (el frontend nunca reenvía basura al API).
 */
export function parseMaxPriceParam(value: string | null): number | null {
  if (value === null) return null;
  const text = value.trim();
  if (!/^\d+$/.test(text)) return null;
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_PRICE_MINOR) return null;
  return parsed;
}

/** Un número no entero o fuera de rango nunca llega a la URL. */
function normalizeMaxPrice(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 0 || value > MAX_PRICE_MINOR) return null;
  return value;
}

/** Lee `?category=&q=&maxPrice=&sort=&page=` sin confiar en el navegador (PLAN §8.4). */
export function readCatalogQuery(url: URL): CatalogQuery {
  const category = queryText(url.searchParams.get("category"), 80);
  const q = queryText(url.searchParams.get("q"), 80);
  const maxPrice = parseMaxPriceParam(url.searchParams.get("maxPrice"));
  const rawPage = Number.parseInt(url.searchParams.get("page") ?? "", 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(rawPage, 10_000) : 1;
  const sort = parseCatalogSort(url.searchParams.get("sort"));

  return { category, q, maxPrice, page, sort };
}

export interface CatalogHrefInput {
  category: string | null;
  q: string | null;
  maxPrice: number | null;
  sort: CatalogSort;
  page: number;
  siteId?: string | null;
}

export interface RedirectTarget {
  location: string;
  status: 301 | 302;
}

/** `/productos` deja de existir: 301 permanente a `/catalogo` conservando la query. */
export function legacyProductsRedirect(input: Request | URL): RedirectTarget {
  const url = documentUrl(input);
  return { location: `/catalogo${url.search}`, status: 301 };
}

/** Enlace a Inicio (`/`, home linktree). El catálogo vive en `/catalogo`. */
export function homeHref(options: { siteId?: string | null } = {}): string {
  return storeHref("/", { siteId: options.siteId });
}

export function catalogHref(
  input: Partial<Omit<CatalogHrefInput, "sort">> & { sort?: string | null } = {},
): string {
  const sort = input.sort && input.sort !== "default" ? input.sort : null;
  const query: Record<string, QueryValue> = {
    category: input.category ?? null,
    q: input.q ?? null,
    maxPrice: normalizeMaxPrice(input.maxPrice),
    sort,
    page: input.page && input.page > 1 ? input.page : null,
  };
  return storeHref("/catalogo", { siteId: input.siteId, query });
}

/**
 * Destino de la X del buscador: quita `q` y `page` y conserva los filtros
 * validos de la URL (`category`, `maxPrice`, `sort`, `siteId`).
 */
export function clearCatalogSearchHref(
  search: string,
  options: { siteId?: string | null } = {},
): string {
  const params = new URLSearchParams(search);
  const sort = parseCatalogSort(params.get("sort"));
  return catalogHref({
    category: params.get("category"),
    maxPrice: parseMaxPriceParam(params.get("maxPrice")),
    sort: sort === "default" ? null : sort,
    siteId: options.siteId ?? params.get("siteId"),
  });
}

export function productHref(slug: string, options: { siteId?: string | null } = {}): string {
  return storeHref(`/producto/${encodeURIComponent(slug)}`, { siteId: options.siteId });
}

/** Same-origin resource route to reconcile cart items against current catalog state. */
export function cartCheckHref(
  ids: readonly string[],
  options: { siteId?: string | null } = {},
): string {
  return storeHref("/cart-check", {
    siteId: options.siteId,
    query: { ids: ids.join(",") },
  });
}

/** Same-origin resource route that receives storefront event batches (issue 154). */
export function storeEventsHref(options: { siteId?: string | null } = {}): string {
  return storeHref("/store-events", { siteId: options.siteId });
}

export function categoryHref(
  slug: string,
  options: {
    q?: string | null;
    maxPrice?: number | null;
    sort?: string | null;
    siteId?: string | null;
  } = {},
): string {
  return catalogHref({
    category: slug,
    q: options.q ?? null,
    maxPrice: options.maxPrice ?? null,
    sort: options.sort ?? null,
    siteId: options.siteId,
  });
}

export function pageHref(
  page: number,
  input: Partial<Omit<CatalogHrefInput, "page">>,
): string {
  return catalogHref({ ...input, page });
}

export function totalPages(total: number, pageSize: number): number {
  if (pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

/** Etiqueta legible a partir del slug: el contrato público solo expone slugs. */
export function humanizeCategorySlug(slug: string): string {
  const text = slug.replace(/-+/g, " ").trim();
  if (text.length === 0) return slug;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Base canónica del subdominio de la tienda. En producción siempre el host
 * real (`https://slug.dominio`); fuera de producción se usa el origen de la
 * request (los entornos locales/dev se marcan `noindex`).
 */
export function storefrontOrigin(input: {
  request: Request;
  environment: AppEnvironment;
  slug: string;
  appDomain: string;
}): string {
  if (input.environment === "production") {
    return `https://${input.slug}.${input.appDomain}`;
  }
  return documentUrl(input.request).origin;
}

/**
 * Destino de un redirect POST: solo rutas relativas del mismo origen.
 * Evita `//evil.com`, URLs absolutas, saltos de línea y `.data`/`_routes`.
 */
export function sanitizeRedirectTarget(value: unknown): string {
  return parseInternalPath(value) ?? "/";
}
