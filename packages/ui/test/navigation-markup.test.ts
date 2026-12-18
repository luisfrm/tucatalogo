import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { NavigationPendingContent } from "../src/navigation-pending-content";
import {
  NavigationPendingProvider,
  type NavigationFlags,
} from "../src/navigation-pending";
import { NavigationProgress } from "../src/navigation-progress";
import {
  createSkeletonKindResolver,
  resolveSkeletonKind,
  RouteLoadingSkeleton,
} from "../src/route-loading-skeleton";

function renderUncontrolled(path: string, element: React.ReactElement): string {
  const router = createMemoryRouter([{ path, element }], { initialEntries: [path] });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

const sampleResolver = createSkeletonKindResolver([
  { kind: "catalog", match: (pathname) => pathname === "/catalogo" },
  {
    kind: "product",
    match: (pathname) => pathname.startsWith("/producto/") && pathname.length > "/producto/".length,
  },
  { kind: "panel-list", match: (pathname) => pathname === "/panel-admin/productos" },
  { kind: "panel-form", match: (pathname) => pathname === "/panel-admin/settings" },
  { kind: "panel-dashboard", match: (pathname) => pathname === "/panel-admin" },
]);

const idlePending: NavigationFlags = {
  isNavigating: false,
  isRouteChange: false,
  targetPathname: null,
  showPending: false,
};

function renderPendingContent(
  pending: NavigationFlags | null,
  resolveKind = sampleResolver,
  pathname = "/catalogo",
): string {
  const content = createElement(NavigationPendingContent, {
    resolveKind,
    children: createElement("p", { "data-content": "true" }, "Contenido"),
  });
  const wrapped =
    pending === null
      ? content
      : createElement(NavigationPendingProvider, { value: pending, children: content });
  return renderUncontrolled(pathname, wrapped);
}

describe("NavigationProgress (SSR markup)", () => {
  it("idle: oculta la barra para lectores y queda en data-state=idle", () => {
    const html = renderToStaticMarkup(createElement(NavigationProgress, { showPending: false }));

    expect(html).toContain('data-state="idle"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("opacity-0");
    expect(html).not.toContain('data-state="loading"');
    expect(html).not.toContain('aria-live="polite"');
  });

  it("activa: role=progressbar, z-[60], fixed top, pointer-events-none y shimmer por tokens", () => {
    const html = renderToStaticMarkup(createElement(NavigationProgress, { showPending: true }));

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Cargando página"');
    expect(html).toContain('data-state="loading"');
    expect(html).toContain("z-[60]");
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("fixed");
    expect(html).toContain("inset-x-0");
    expect(html).toContain("top-0");
    expect(html).toContain("bg-primary/20");
    expect(html).toContain("bg-primary");
    expect(html).toContain("animate-navigation-progress-shimmer");
    expect(html).toContain("motion-reduce:animate-none");
    expect(html).toContain("motion-reduce:transition-none");
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    // Un solo anuncio accesible: la barra no lleva live y no hay <p role="status">.
    expect(html).not.toContain("aria-live");
    expect(html).not.toContain("<p");
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('aria-hidden="true"');
  });

  it("sin prop showPending usa el hook y en SSR arranca idle", () => {
    const html = renderUncontrolled("/", createElement(NavigationProgress));
    expect(html).toContain('data-state="idle"');
    expect(html).toContain("opacity-0");
  });
});

describe("RouteLoadingSkeleton (SSR markup)", () => {
  const pathnames = [
    ["/catalogo", "catalog"],
    ["/producto/zapato", "product"],
    ["/panel-admin/productos", "panel-list"],
    ["/panel-admin/settings", "panel-form"],
    ["/panel-admin", "panel-dashboard"],
    ["/ruta-desconocida", "generic"],
  ] as const;

  it("anuncia el estado con role=status y sr-only, y usa Skeleton accesible", () => {
    for (const [pathname, kind] of pathnames) {
      const html = renderToStaticMarkup(
        createElement(RouteLoadingSkeleton, { pathname, resolveKind: sampleResolver }),
      );

      expect(html, pathname).toContain('role="status"');
      expect(html, pathname).toContain('aria-live="polite"');
      expect(html, pathname).toContain('<span class="sr-only">Cargando pantalla…</span>');
      expect(html, pathname).toContain(`data-skeleton-kind="${kind}"`);
      expect(html, pathname).toContain('aria-hidden="true"');
      expect(html, pathname).toContain("bg-[var(--color-surface-2)]");
      expect(html, pathname).toContain("motion-reduce:animate-none");
      expect(html, pathname).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(html, pathname).not.toContain('role="progressbar"');
    }
  });

  it("cada forma tiene bloques propios", () => {
    const catalog = renderToStaticMarkup(
      createElement(RouteLoadingSkeleton, { pathname: "/catalogo", resolveKind: sampleResolver }),
    );
    const product = renderToStaticMarkup(
      createElement(RouteLoadingSkeleton, { pathname: "/producto/zapato", resolveKind: sampleResolver }),
    );
    const dashboard = renderToStaticMarkup(
      createElement(RouteLoadingSkeleton, { pathname: "/panel-admin", resolveKind: sampleResolver }),
    );
    expect(catalog).toContain("grid-cols-2");
    expect(product).toContain("aspect-[3/4] w-full rounded-[var(--radius-lg)]");
    expect(product).not.toContain("aspect-square");
    expect(catalog).toContain("aspect-square w-full rounded-[var(--radius-md)]");
    expect(dashboard).not.toContain("grid-cols-2");
  });

  it("por defecto es genérico y accepta kind explícito", () => {
    const fallback = renderToStaticMarkup(createElement(RouteLoadingSkeleton, { pathname: "/catalogo" }));
    expect(fallback).toContain('data-skeleton-kind="generic"');

    const explicit = renderToStaticMarkup(
      createElement(RouteLoadingSkeleton, { kind: "catalog" }),
    );
    expect(explicit).toContain('data-skeleton-kind="catalog"');
    expect(resolveSkeletonKind("/catalogo")).toBe("generic");
  });
});

describe("NavigationPendingContent (SSR markup)", () => {
  it("cross-route: muestra skeleton del destino y oculta el contenido saliente", () => {
    const html = renderPendingContent({
      isNavigating: true,
      isRouteChange: true,
      targetPathname: "/catalogo",
      showPending: true,
    });

    expect(html).toContain('role="status"');
    expect(html).toContain("Cargando pantalla…");
    expect(html).toContain('data-skeleton-kind="catalog"');
    expect(html).toMatch(
      /<div[^>]*hidden=""[^>]*aria-hidden="true"[^>]*>[\s\S]*data-content="true"/,
    );
  });

  it("same-route: sin skeleton, atenúa el contenido y lo mantiene visible", () => {
    const html = renderPendingContent({
      isNavigating: true,
      isRouteChange: false,
      targetPathname: "/catalogo",
      showPending: true,
    });

    expect(html).not.toContain("Cargando pantalla…");
    expect(html).not.toContain('role="status"');
    expect(html).toContain("opacity-60");
    expect(html).toContain("motion-reduce:transition-none");
    expect(html).not.toContain("hidden");
    expect(html).toContain('data-content="true"');
  });

  it("idle o sin provider: sin skeleton, sin ocultar y sin atenuar", () => {
    for (const pending of [idlePending, null]) {
      const html = renderPendingContent(pending);
      expect(html).not.toContain("Cargando pantalla…");
      expect(html).not.toContain("aria-busy");
      expect(html).not.toContain("opacity-60");
      expect(html).toContain("opacity-100");
      expect(html).not.toContain("hidden");
      expect(html).toContain('data-content="true"');
    }
  });

  it("tras ErrorBoundary (pending idle) no queda barra ni skeleton colgados", () => {
    const html = renderPendingContent(idlePending);
    expect(html).not.toContain("Cargando pantalla…");
    expect(html).not.toContain('data-skeleton-kind');
    expect(html).not.toContain("hidden");
  });
});
