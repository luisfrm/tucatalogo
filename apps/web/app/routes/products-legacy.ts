import { redirect } from "react-router";

import type { Route } from "./+types/products-legacy";

import { fetchPublicStoreOrNull, notFound, resolveStoreQuery } from "~/lib/runtime.server";
import { legacyProductsRedirect } from "~/lib/urls";

/**
 * `/productos` ya no existe: redirección permanente 301 a `/catalogo`
 * conservando la query (category, q, sort, page, siteId). El root aplica la
 * misma redirección tras validar la tienda; aquí se repite la comprobación para
 * que una tienda inexistente o suspendida responda 404 también en carga directa.
 */
export async function loader({ request }: Route.LoaderArgs) {
  const { slug, runtime } = resolveStoreQuery(request);
  const store = await fetchPublicStoreOrNull(runtime, slug);
  if (!store) throw notFound();

  const target = legacyProductsRedirect(new URL(request.url));
  throw redirect(target.location, { status: target.status });
}
