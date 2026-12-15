import { redirect } from "react-router";

import type { Route } from "./+types/home";

import { fetchPublicStoreOrNull, notFound, resolveStoreQuery } from "~/lib/runtime.server";
import { catalogRedirect } from "~/lib/urls";

/**
 * Home temporal (#7): `/` redirige 302 a `/catalogo` conservando la query.
 * La home linktree (#10) sustituirá esta redirección.
 */
export async function loader({ request }: Route.LoaderArgs) {
  const { slug, runtime } = resolveStoreQuery(request);
  const store = await fetchPublicStoreOrNull(runtime, slug);
  if (!store) throw notFound();

  const target = catalogRedirect(new URL(request.url));
  throw redirect(target.location, { status: target.status });
}
