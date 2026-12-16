/**
 * Rutas de documento en React Router v8 (single fetch).
 *
 * En un data request el router pide `<ruta>.data?_routes=...`; esa URL es
 * transporte, nunca un destino de navegación. Estas utilidades quitan el
 * sufijo `.data` del final del pathname y el parámetro `_routes` de la query,
 * conservando el resto de la query y el hash.
 */

const DATA_SUFFIX = ".data";
const ROUTES_QUERY_PARAM = "_routes";

/** Quita el sufijo `.data` final del pathname (`/x.data` → `/x`). */
export function normalizeDocumentPathname(pathname: string): string {
  if (!pathname.endsWith(DATA_SUFFIX)) return pathname;
  const stripped = pathname.slice(0, -DATA_SUFFIX.length);
  return stripped.length === 0 ? "/" : stripped;
}

function normalizeDocumentSearch(search: string): string {
  if (search.length === 0 || search === "?") return "";
  const params = new URLSearchParams(search);
  if (!params.has(ROUTES_QUERY_PARAM)) return search;
  params.delete(ROUTES_QUERY_PARAM);
  const next = params.toString();
  return next.length > 0 ? `?${next}` : "";
}

/** URL canónica del documento para una `Request` o `URL` (no muta la entrada). */
export function documentUrl(input: Request | URL): URL {
  const url = input instanceof URL ? new URL(input.href) : new URL(input.url);
  url.pathname = normalizeDocumentPathname(url.pathname);
  url.search = normalizeDocumentSearch(url.search);
  return url;
}

/** Pathname canónico del documento, sin `.data` ni `_routes`. */
export function documentPathname(input: Request | URL): string {
  return documentUrl(input).pathname;
}

/** Pathname + query + hash canónicos del documento, sin `.data` ni `_routes`. */
export function documentPath(input: Request | URL): string {
  const url = documentUrl(input);
  return `${url.pathname}${url.search}${url.hash}`;
}
