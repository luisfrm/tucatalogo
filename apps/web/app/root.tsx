import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  redirect,
  useLocation,
  useRouteLoaderData,
} from "react-router";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { listPublicCategories } from "@tucatalogo/api-client";
import { documentUrl } from "@tucatalogo/shared";
import {
  NavigationPendingProvider,
  NavigationProgress,
  useNavigationPending,
} from "@tucatalogo/ui";
import type { PublicCategory } from "@tucatalogo/types";

import type { Route } from "./+types/root";
import "./app.css";

import { StorefrontCart } from "~/components/cart-sheet";
import { StorefrontToaster } from "~/components/storefront-toaster";
import { RouteErrorView } from "~/components/route-error";
import { StorefrontShell } from "~/components/storefront-shell";
import { shouldRevalidateRoot } from "~/lib/catalog-navigation";
import { resolveColorMode, resolvePanelColorMode } from "~/lib/color-mode";
import {
  createRequestRuntime,
  fail,
  fetchPanelStoreForRoot,
  fetchPublicStoreOrNull,
  healthRootData,
  notFound,
  resolveStoreRequest,
} from "~/lib/runtime.server";
import type { RootData } from "~/lib/store-context";
import { buildAdminThemeCss, buildStorefrontThemeHead } from "~/lib/theme-head";
import { homeHref, legacyProductsRedirect, storefrontOrigin } from "~/lib/urls";

/**
 * Root del worker `web` (PLAN §4.5 D / §10.5).
 *
 * El loader resuelve tienda, tema y modo **en el servidor**: el `<head>` sale
 * con las CSS vars y el modo correcto antes del primer pintado. Nunca hay tema
 * por defecto: tema corrupto en D1 → 500 + log.
 *
 * `/health` no resuelve tienda (smoke del worker, §13.6).
 */
export async function loader({ request }: Route.LoaderArgs): Promise<RootData> {
  const url = documentUrl(request);
  if (url.pathname === "/health") {
    return healthRootData(request);
  }

  const runtime = createRequestRuntime(request);
  const { slug, siteId, surface } = resolveStoreRequest(request, runtime);
  const store = await fetchPublicStoreOrNull(runtime, slug);

  // Storefront: inexistente, suspendida o eliminada → 404 idéntico, sin motivo.
  if (surface === "storefront" && !store) {
    throw notFound();
  }

  /*
   * `/productos` → 301 a `/catalogo` conservando la query. Se resuelve después
   * de validar la tienda para que una tienda suspendida o inexistente siga
   * respondiendo 404. `/` ya no redirige: es la home linktree (#10).
   */
  if (surface === "storefront" && store && url.pathname === "/productos") {
    const target = legacyProductsRedirect(url);
    throw redirect(target.location, { status: target.status });
  }

  /*
   * `/panel-admin` debe seguir vivo cuando la tienda pública responde 404
   * (suspendida, o recién eliminada). En ese caso el tema se resuelve con la
   * sesión del dueño + `getPanelStore`. Sin sesión se usa la base neutra
   * explícita del surface admin (`PANEL_BASE_ACCENT`), nunca un tema de tienda.
   */
  const panelStore =
    surface === "panel-admin" && !store
      ? await fetchPanelStoreForRoot(
          runtime,
          slug,
          request.headers.get("cookie") ?? undefined,
        )
      : null;

  const mode =
    surface === "panel-admin"
      ? resolvePanelColorMode({
          cookieHeader: request.headers.get("cookie"),
          storeDefault: store?.colorModeDefault ?? panelStore?.colorModeDefault ?? null,
        })
      : resolveColorMode({
          cookieHeader: request.headers.get("cookie"),
          storeDefault: store?.colorModeDefault ?? "light",
        });

  let theme: RootData["theme"] = null;
  let adminCss: string | null = null;
  let categories: PublicCategory[] = [];

  if (store && surface === "storefront") {
    try {
      const catResult = await listPublicCategories(runtime.api, slug);
      categories = catResult.items;
    } catch {
      categories = [];
    }

    try {
      theme = buildStorefrontThemeHead({
        themeId: store.themeId,
        mode,
      });
    } catch (error) {
      // Tema inválido en D1: 500 + log, nunca un tema por defecto.
      fail(runtime.requestId, 500, "El tema de la tienda no está disponible.", "theme.invalid_store_theme", {
        themeId: store.themeId,
        mode,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (surface === "panel-admin") {
    try {
      // Acento del tema de la tienda si se conoce; base neutra del panel si no.
      adminCss = buildAdminThemeCss({
        themeId: store?.themeId ?? panelStore?.themeId ?? null,
        mode,
      });
    } catch (error) {
      fail(runtime.requestId, 500, "El tema de la tienda no está disponible.", "theme.invalid_panel_theme", {
        themeId: store?.themeId ?? panelStore?.themeId ?? null,
        mode,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const faviconSource = store ?? panelStore;

  return {
    requestId: runtime.requestId,
    environment: runtime.environment,
    noindex: runtime.noindex,
    surface,
    siteId,
    store: store
      ? {
          slug: store.slug,
          name: store.name,
          logoUrl: store.logoUrl,
          faviconUrl: store.faviconUrl,
          appleTouchIconUrl: store.appleTouchIconUrl,
          currency: store.currency,
          hasWhatsapp: Boolean(store.whatsappNumber),
          whatsappNumber: store.whatsappNumber,
          address: store.address,
          phone: store.phone,
          bio: store.bio,
        }
      : null,
    favicon: {
      iconUrl: faviconSource?.faviconUrl ?? null,
      appleTouchIconUrl: faviconSource?.appleTouchIconUrl ?? null,
    },
    categories,
    mode,
    theme,
    adminCss,
    canonicalBase: storefrontOrigin({
      request,
      environment: runtime.environment,
      slug,
      appDomain: runtime.appDomain,
    }),
  };
}

/** No revalida tienda/categorías del root al filtrar dentro de `/catalogo` (#16). */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  return shouldRevalidateRoot({ current: currentUrl, next: nextUrl, formMethod, defaultShouldRevalidate });
}

export function meta(_: Route.MetaArgs) {
  // Solo se usa cuando la ruta hoja no define su propio `meta` (health, panel).
  // Un 404/500 tampoco debe indexarse.
  return [
    { title: "TuCatálogo" },
    { name: "description", content: "Catálogo de la tienda." },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export function headers(_: Route.HeadersArgs) {
  // El HTML depende de la cookie de modo: nunca caché compartida.
  return { "cache-control": "private, no-store" };
}

export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<RootData>("root");
  const surface = data?.surface ?? "storefront";
  const mode = data?.mode ?? "light";
  const theme = data?.theme ?? null;
  // Un solo timer anti-flicker compartido por barra, storefront y panel (#32).
  const navigationPending = useNavigationPending();

  return (
    <html
      lang="es"
      data-color-mode={mode}
      data-theme={surface === "storefront" ? theme?.themeId : undefined}
      data-surface={surface === "panel-admin" ? "panel-admin" : undefined}
    >
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {data?.favicon?.iconUrl ? (
          <>
            <link rel="icon" href={data.favicon.iconUrl} type="image/png" sizes="32x32" />
            {data.favicon.appleTouchIconUrl ? (
              <link
                rel="apple-touch-icon"
                href={data.favicon.appleTouchIconUrl}
                sizes="180x180"
              />
            ) : null}
          </>
        ) : (
          <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        )}
        <Meta />
        <Links />
        {/*
          Después del CSS de Tailwind: los tokens del tema usan la misma
          especificidad que `:root` y deben ganar. Todo se resuelve en servidor,
          así que no hay parpadeo (PLAN §10.5).
        */}
        {theme ? (
          <>
            <style data-fonts="self-hosted" dangerouslySetInnerHTML={{ __html: theme.fontFaceCss }} />
            <style data-theme-tokens dangerouslySetInnerHTML={{ __html: theme.css }} />
            {theme.preloadHrefs.map((href) => (
              <link
                key={href}
                rel="preload"
                href={href}
                as="font"
                type="font/woff2"
                crossOrigin="anonymous"
              />
            ))}
          </>
        ) : null}
        {surface === "panel-admin" && data?.adminCss ? (
          <style data-admin-tokens dangerouslySetInnerHTML={{ __html: data.adminCss }} />
        ) : null}
      </head>
      {/* #28: `min-h-dvh` (no `min-h-screen`/`100vh`), que en móvil real con
          barra de URL visible es mayor que `innerHeight` y reintroduciría scroll en la home. */}
      <body className="min-h-dvh bg-bg font-body text-text antialiased">
        <NavigationPendingProvider value={navigationPending}>
          <NavigationProgress showPending={navigationPending.showPending} />
          {children}
        </NavigationPendingProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const data = useRouteLoaderData<RootData>("root");
  const location = useLocation();

  if (!data?.store || data.surface === "panel-admin") {
    return <Outlet />;
  }

  /*
   * La home linktree (#17) ocupa el viewport completo y no lleva chrome del
   * shell vitrina (ni barra de contacto, ni header, ni footer). El shell sigue
   * aplicando a `/catalogo` y `/producto`.
   */
  if (location.pathname === "/") {
    return (
      <>
        <Outlet />
        <StorefrontCart store={data.store} siteId={data.siteId} />
        <StorefrontToaster />
      </>
    );
  }

  return (
    <>
      <StorefrontShell
        store={data.store}
        categories={data.categories}
        mode={data.mode}
        siteId={data.siteId}
      >
        <Outlet />
      </StorefrontShell>
      <StorefrontCart store={data.store} siteId={data.siteId} />
      <StorefrontToaster />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const data = useRouteLoaderData<RootData>("root");
  return (
    <RouteErrorView
      error={error}
      homeHref={data?.store ? homeHref({ siteId: data.siteId }) : "/"}
    />
  );
}
