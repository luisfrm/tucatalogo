import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { resolveNavigationFlags } from "@tucatalogo/shared";
import {
  NavigationPendingProvider,
  type NavigationFlags,
} from "@tucatalogo/ui";

// `Meta`/`Links` del framework exigen `<HydratedRouter>` en SSR de tests.
vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return {
    ...actual,
    Meta: () => null,
    Links: () => null,
    Scripts: () => null,
    ScrollRestoration: () => null,
    useRouteLoaderData: () => ({
      fontPreloadHrefs: [],
      fontFaceCss: "",
      surfaceCss: "",
      themeMetadata: [],
    }),
  };
});

import { PendingMain } from "../app/components/pending-main";
import { resolveSkeletonKind } from "../app/lib/skeleton-routes";
import { Layout } from "../app/root";
import homeSource from "../app/routes/home.tsx?raw";
import registroSource from "../app/routes/registro.tsx?raw";
import rootSource from "../app/root.tsx?raw";

const idlePending: NavigationFlags = {
  isNavigating: false,
  isRouteChange: false,
  targetPathname: null,
  showPending: false,
};

function renderPendingMain(pending: NavigationFlags): string {
  return renderToStaticMarkup(
    createElement(NavigationPendingProvider, {
      value: pending,
      children: createElement(PendingMain, {
        id: "contenido",
        className: "flex-1",
        children: createElement("p", { "data-commercial-content": "true" }, "Landing"),
      }),
    }),
  );
}

describe("commercial: loading de navegación compartido", () => {
  it("root Layout monta la barra compartida y el provider una sola vez", () => {
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: createElement(Layout, {
            children: createElement("p", { "data-page": "true" }, "Página"),
          }),
        },
        { path: "/registro", element: createElement("p", null, "Registro") },
      ],
      { initialEntries: ["/"] },
    );
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('data-state="idle"');
    expect(html).toContain('data-page="true"');

    expect(rootSource).toContain("useNavigationPending");
    expect(rootSource).toContain("NavigationPendingProvider");
    expect(rootSource).toContain("NavigationProgress");
    expect(rootSource).toContain("showPending={navigationPending.showPending}");
  });

  it("PendingMain cross-route: skeleton del destino y contenido saliente oculto", () => {
    const html = renderPendingMain({
      isNavigating: true,
      isRouteChange: true,
      targetPathname: "/registro",
      showPending: true,
    });

    expect(html).toContain('role="status"');
    expect(html).toContain("Cargando pantalla…");
    expect(html).toContain('data-skeleton-kind="panel-form"');
    expect(html).toMatch(/<main[^>]*aria-busy="true"/);
    expect(html).toMatch(
      /<div[^>]*hidden=""[^>]*aria-hidden="true"[^>]*>[\s\S]*data-commercial-content="true"/,
    );
    expect(html).not.toContain("opacity-60");
  });

  it("PendingMain same-route: sin skeleton, atenúa y marca aria-busy", () => {
    const html = renderPendingMain({
      isNavigating: true,
      isRouteChange: false,
      targetPathname: "/registro",
      showPending: true,
    });

    expect(html).not.toContain("Cargando pantalla…");
    expect(html).not.toContain('role="status"');
    expect(html).toMatch(/<main[^>]*aria-busy="true"/);
    expect(html).toContain("opacity-60");
    expect(html).toContain("motion-reduce:transition-none");
    expect(html).not.toContain("hidden");
    expect(html).toContain('data-commercial-content="true"');
  });

  it("PendingMain idle: sin skeleton, sin aria-busy y sin atenuar", () => {
    const html = renderPendingMain(idlePending);

    expect(html).not.toContain("Cargando pantalla…");
    expect(html).not.toContain("aria-busy");
    expect(html).not.toContain("opacity-60");
    expect(html).toContain("opacity-100");
    expect(html).not.toContain("hidden");
    expect(html).toContain('data-commercial-content="true"');
  });

  it("una navegación que acaba en ErrorBoundary asienta en idle y apaga barra/skeleton", async () => {
    const router = createMemoryRouter(
      [
        { path: "/", element: createElement("p", null, "Home") },
        {
          path: "/registro",
          loader: () => {
            throw new Response("No disponible", { status: 503 });
          },
          element: createElement("p", null, "Registro"),
          ErrorBoundary: () => createElement("p", null, "Error"),
        },
      ],
      { initialEntries: ["/"] },
    );

    await router.navigate("/registro");

    expect(router.state.errors).toBeTruthy();
    const flags = resolveNavigationFlags({
      state: router.state.navigation.state,
      targetPathname: router.state.navigation.location?.pathname ?? null,
      formMethod: router.state.navigation.formMethod,
      currentPathname: router.state.location.pathname,
      delayElapsed: true,
    });
    expect(flags.isNavigating).toBe(false);
    expect(flags.showPending).toBe(false);

    const html = renderPendingMain({
      ...flags,
      isNavigating: false,
      isRouteChange: false,
      targetPathname: null,
      showPending: false,
    });
    expect(html).not.toContain("Cargando pantalla…");
    expect(html).not.toContain("aria-busy");
    expect(html).not.toContain("hidden");
  });

  it("landing y registro usan PendingMain dentro de su main", () => {
    expect(homeSource).toContain("PendingMain");
    expect(registroSource).toContain("PendingMain");
    expect(homeSource).not.toContain("window.location");
    expect(registroSource).not.toContain("window.location");
  });

  it("las reglas de skeleton son de commercial y caen a genérico", () => {
    expect(resolveSkeletonKind("/registro")).toBe("panel-form");
    expect(resolveSkeletonKind("/registro/")).toBe("panel-form");
    expect(resolveSkeletonKind("/")).toBe("generic");
    expect(resolveSkeletonKind("/terminos")).toBe("generic");
    expect(resolveSkeletonKind("/otra")).toBe("generic");
  });
});
