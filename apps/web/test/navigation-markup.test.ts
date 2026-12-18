import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { NavigationProgress, RouteLoadingSkeleton } from "@tucatalogo/ui";

import { resolveSkeletonKind } from "../app/lib/skeleton-routes";

function renderUncontrolled(path: string, element: React.ReactElement): string {
  const router = createMemoryRouter([{ path, element }], { initialEntries: [path] });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

describe("NavigationProgress (SSR markup, #32)", () => {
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

describe("RouteLoadingSkeleton (SSR markup, #32)", () => {
  const pathnames = [
    ["/catalogo", "catalog"],
    ["/producto/zapato", "product"],
    ["/panel-admin/productos", "panel-list"],
    ["/panel-admin/productos/nuevo", "panel-form"],
    ["/panel-admin/settings", "panel-form"],
    ["/panel-admin", "panel-dashboard"],
    ["/ruta-desconocida", "generic"],
  ] as const;

  it("anuncia el estado con role=status y sr-only, y usa Skeleton accesible", () => {
    for (const [pathname, kind] of pathnames) {
      const html = renderToStaticMarkup(
        createElement(RouteLoadingSkeleton, { pathname, resolveKind: resolveSkeletonKind }),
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
      createElement(RouteLoadingSkeleton, { pathname: "/catalogo", resolveKind: resolveSkeletonKind }),
    );
    const product = renderToStaticMarkup(
      createElement(RouteLoadingSkeleton, { pathname: "/producto/zapato", resolveKind: resolveSkeletonKind }),
    );
    const dashboard = renderToStaticMarkup(
      createElement(RouteLoadingSkeleton, { pathname: "/panel-admin", resolveKind: resolveSkeletonKind }),
    );
    expect(catalog).toContain("grid-cols-2");
    expect(product).toContain("aspect-[3/4] w-full rounded-[var(--radius-lg)]");
    expect(product).not.toContain("aspect-square");
    expect(catalog).toContain("aspect-square w-full rounded-[var(--radius-md)]");
    expect(dashboard).not.toContain("grid-cols-2");
  });
});
