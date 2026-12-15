import { listPublicStoreLinks } from "@tucatalogo/api-client";
import { useRouteLoaderData } from "react-router";

import type { Route } from "./+types/home";

import { Linktree } from "~/components/linktree";
import { orderStoreLinks } from "~/lib/home";
import { resolveStoreQuery, throwApiFailure } from "~/lib/runtime.server";
import { seoDescriptors, truncateText } from "~/lib/seo";
import type { RootData } from "~/lib/store-context";

/**
 * Home tipo linktree (#10): logo, nombre, bio y botones-enlace de la tienda.
 * Ya no redirige a `/catalogo`; una tienda inexistente/suspendida/eliminada
 * responde 404 idéntico (lo resuelve también el loader de `root`).
 */
export async function loader({ request }: Route.LoaderArgs) {
  const { slug, siteId, runtime } = resolveStoreQuery(request);

  let links;
  try {
    links = await listPublicStoreLinks(runtime.api, slug);
  } catch (error) {
    return throwApiFailure(runtime, error, "home.links_failed");
  }

  return {
    siteId,
    links: orderStoreLinks(links.items),
  };
}

export function meta({ matches }: Route.MetaArgs) {
  const root = matches[0]?.loaderData as RootData | undefined;
  const store = root?.store;
  if (!root || !store) {
    return [
      { title: "Inicio" },
      { name: "robots", content: "noindex, nofollow" },
    ];
  }

  const bio = store.bio?.trim();
  const description = truncateText(
    bio && bio.length > 0 ? bio : `Enlaces de ${store.name}.`,
  );

  return seoDescriptors({
    title: `${store.name} · Enlaces`,
    description,
    canonical: `${root.canonicalBase}/`,
    noindex: root.noindex,
    siteName: store.name,
    type: "website",
    image: store.logoUrl,
  });
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const root = useRouteLoaderData<RootData>("root");
  const store = root?.store;
  if (!store) return null;

  return (
    <Linktree
      store={{
        name: store.name,
        logoUrl: store.logoUrl,
        bio: store.bio,
      }}
      links={loaderData.links}
      siteId={loaderData.siteId}
    />
  );
}
