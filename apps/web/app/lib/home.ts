/**
 * Helpers puros de la home linktree (#10).
 *
 * Los enlaces se guardan con el contrato de #9 (`http://`/`https://` o ruta
 * interna `/...`). Aquí se resuelven para renderizar sin confiar en el
 * navegador: las rutas internas conservan `?siteId` en dev/local y cualquier
 * esquema peligroso o protocol-relative se descarta.
 */

export interface ResolvedLinktreeHref {
  href: string;
  external: boolean;
}

const EXTERNAL_URL_PATTERN = /^https?:\/\/[^\s]+$/i;
// Rechaza `//` y `/\` (WHATWG normaliza `\` a `/`, así que `/\evil.com` sería
// un salto a otro origen disfrazado de ruta interna).
const INTERNAL_URL_PATTERN = /^\/(?![/\\])[^\s\\]*$/;

export function resolveLinktreeHref(
  url: string,
  siteId: string | null,
): ResolvedLinktreeHref | null {
  const trimmed = url.trim();
  if (trimmed.length === 0) return null;

  if (EXTERNAL_URL_PATTERN.test(trimmed)) {
    return { href: trimmed, external: true };
  }

  if (!INTERNAL_URL_PATTERN.test(trimmed)) {
    return null;
  }

  if (!siteId) {
    return { href: trimmed, external: false };
  }

  const hashIndex = trimmed.indexOf("#");
  const hash = hashIndex >= 0 ? trimmed.slice(hashIndex) : "";
  const withoutHash = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
  const queryIndex = withoutHash.indexOf("?");
  const path = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : "";

  const params = new URLSearchParams(query);
  if (!params.has("siteId")) params.set("siteId", siteId);
  const search = params.toString();

  return {
    href: `${path}${search ? `?${search}` : ""}${hash}`,
    external: false,
  };
}

/** Ordena los enlaces por `sortOrder` de forma estable (empates conservan el orden del API). */
export function orderStoreLinks<T extends { sortOrder: number }>(
  links: readonly T[],
): T[] {
  return links
    .map((link, index) => ({ link, index }))
    .sort((a, b) => a.link.sortOrder - b.link.sortOrder || a.index - b.index)
    .map(({ link }) => link);
}
