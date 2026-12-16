/**
 * Navegación del catálogo y revalidación del loader raíz.
 *
 * El loader raíz resuelve tienda, tema, modo y categorías (datos que solo
 * cambian con el host, el `siteId`, la sesión/modo o fuera de `/catalogo`). Un
 * cambio de filtros, orden, búsqueda o página en `/catalogo` no los modifica,
 * así que no se revalida para no repetir las llamadas al API ni dar sensación
 * de recarga (issue #16).
 */
export interface RootRevalidationInput {
  current: URL;
  next: URL;
  formMethod?: string | null;
  defaultShouldRevalidate: boolean;
}

export function shouldRevalidateRoot({
  current,
  next,
  formMethod,
  defaultShouldRevalidate,
}: RootRevalidationInput): boolean {
  if (!defaultShouldRevalidate) return false;

  const method = formMethod?.toUpperCase();
  // POST/PATCH/DELETE (p. ej. `/color-mode` o una action) siempre revalidan.
  if (method && method !== "GET") return true;

  // Solo se omite dentro de `/catalogo` y en el mismo host (misma tienda).
  if (current.pathname !== "/catalogo" || next.pathname !== "/catalogo") return true;
  if (current.host !== next.host) return true;

  // Cambiar de tienda en dev/local (`?siteId=`) exige revalidar el root.
  if (current.searchParams.get("siteId") !== next.searchParams.get("siteId")) return true;

  return false;
}
