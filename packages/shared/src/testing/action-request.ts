/**
 * Helper SOLO para tests de actions de las apps (`apps/*`).
 *
 * React Router v8 en framework mode envía los submit de `<Form>` y
 * `useFetcher` a `<ruta>.data?_routes=...`. `actionRequest` fabrica esa data
 * request para que los tests de actions reproduzcan la URL real del navegador.
 * No se importa desde código de producción.
 */
export interface ActionRequestInit extends Omit<RequestInit, "method" | "body"> {
  method?: string;
  body?: BodyInit | null;
}

/** Convierte una URL de documento en la URL `.data?_routes=...` del router. */
export function dataRequestUrl(url: string): string {
  const parsed = new URL(url, "http://localhost");
  if (!parsed.pathname.endsWith(".data")) {
    parsed.pathname = `${parsed.pathname}.data`;
  }
  if (!parsed.searchParams.has("_routes")) {
    const route = parsed.pathname.slice(1).replace(/\.data$/, "");
    parsed.searchParams.set("_routes", route);
  }
  return parsed.toString();
}

/** Crea una `Request` POST `.data` (con `_routes`) a partir de la URL canónica. */
export function actionRequest(url: string, init: ActionRequestInit = {}): Request {
  return new Request(dataRequestUrl(url), {
    method: "POST",
    ...init,
  });
}
