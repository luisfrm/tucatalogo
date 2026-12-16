import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

// El Layout de root usa los componentes de documento del framework, que en SSR
// de tests exigen `<HydratedRouter>`; el resto del router es el real.
vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return {
    ...actual,
    Meta: () => null,
    Links: () => null,
    Scripts: () => null,
    ScrollRestoration: () => null,
  };
});

import { resolveNavigationFlags } from "@tucatalogo/shared";
import {
  NavigationPendingProvider,
  type NavigationFlags,
} from "@tucatalogo/ui";

import appShellSource from "../app/components/app-shell.tsx?raw";
import { AppShell } from "../app/components/app-shell";
import { AuthShell } from "../app/components/auth-shell";
import appCss from "../app/app.css?raw";
import { resolveSkeletonKind } from "../app/lib/skeleton-routes";
import { Layout } from "../app/root";
import rootSource from "../app/root.tsx?raw";

const idlePending: NavigationFlags = {
  isNavigating: false,
  isRouteChange: false,
  targetPathname: null,
  showPending: false,
};

function renderAt(pathname: string, element: React.ReactElement): string {
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: [pathname],
  });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

function mainOf(html: string): string {
  return html.match(/<main[\s\S]*<\/main>/)?.[0] ?? "";
}

function renderAppShell(pending: NavigationFlags, pathname = "/"): string {
  return renderAt(
    pathname,
    createElement(NavigationPendingProvider, {
      value: pending,
      children: createElement(AppShell, {
        adminEmail: "admin@example.test",
        children: createElement("p", { "data-console-content": "true" }, "Contenido"),
      }),
    }),
  );
}

function renderAuthShell(pending: NavigationFlags, pathname = "/login"): string {
  return renderAt(
    pathname,
    createElement(NavigationPendingProvider, {
      value: pending,
      children: createElement(AuthShell, {
        title: "Iniciar sesión",
        description: "Acceso al backoffice",
        children: createElement("p", { "data-auth-content": "true" }, "Formulario"),
      }),
    }),
  );
}

describe("console: loading de navegación compartido", () => {
  it("root Layout monta la barra compartida y el provider una sola vez", () => {
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: createElement(Layout, {
            children: createElement("p", { "data-page": "true" }, "Página"),
          }),
        },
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

  it("AppShell cross-route: skeleton del destino, contenido oculto y chrome intacto", () => {
    const html = renderAppShell(
      {
        isNavigating: true,
        isRouteChange: true,
        targetPathname: "/tiendas/store-1",
        showPending: true,
      },
      "/",
    );

    const main = mainOf(html);
    expect(main).toContain('role="status"');
    expect(main).toContain("Cargando pantalla…");
    expect(main).toContain('data-skeleton-kind="panel-dashboard"');
    expect(main).toMatch(/<main[^>]*aria-busy="true"/);
    expect(main).toMatch(
      /<div[^>]*hidden=""[^>]*aria-hidden="true"[^>]*>[\s\S]*data-console-content="true"/,
    );
    expect(main).not.toContain("opacity-60");
    // Header con navegación y logout siguen presentes.
    expect(html).toContain("Auditoría");
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain("<header");
  });

  it("AppShell same-route: sin skeleton, atenúa el contenido y marca aria-busy", () => {
    const html = renderAppShell(
      {
        isNavigating: true,
        isRouteChange: false,
        targetPathname: "/",
        showPending: true,
      },
      "/",
    );

    const main = mainOf(html);
    expect(main).not.toContain("Cargando pantalla…");
    expect(main).not.toContain('role="status"');
    expect(main).toMatch(/<main[^>]*aria-busy="true"/);
    expect(main).toContain("opacity-60");
    expect(main).toContain("motion-reduce:transition-none");
    expect(main).not.toContain("hidden");
    expect(main).toContain('data-console-content="true"');
  });

  it("AppShell idle: sin skeleton, sin aria-busy y sin barra local", () => {
    const html = renderAppShell(idlePending, "/");

    const main = mainOf(html);
    expect(main).not.toContain("Cargando pantalla…");
    expect(main).not.toContain("aria-busy");
    expect(main).not.toContain("opacity-60");
    expect(main).toContain("opacity-100");
    expect(main).not.toContain("hidden");
    expect(main).toContain('data-console-content="true"');
    expect(html).not.toContain("console-progress");
    expect(appShellSource).not.toContain("useNavigation(");
    expect(appShellSource).not.toContain("console-progress");
    expect(appShellSource).not.toContain('role="status"');
  });

  it("AuthShell cross-route e idle: skeleton accesible en pantallas públicas", () => {
    const pending = renderAuthShell(
      {
        isNavigating: true,
        isRouteChange: true,
        targetPathname: "/configuracion",
        showPending: true,
      },
      "/login",
    );
    const pendingMain = mainOf(pending);
    expect(pendingMain).toContain("Cargando pantalla…");
    expect(pendingMain).toContain('data-skeleton-kind="panel-form"');
    expect(pendingMain).toMatch(/<main[^>]*aria-busy="true"/);
    expect(pendingMain).toMatch(
      /<div[^>]*hidden=""[^>]*aria-hidden="true"[^>]*>[\s\S]*data-auth-content="true"/,
    );
    expect(pending).toContain("Backoffice de tiendas");

    const idle = renderAuthShell(idlePending, "/login");
    expect(mainOf(idle)).not.toContain("Cargando pantalla…");
    expect(mainOf(idle)).not.toContain("aria-busy");
    expect(mainOf(idle)).toContain('data-auth-content="true"');
  });

  it("una navegación que acaba en ErrorBoundary apaga barra y skeleton", () => {
    // React Router asienta la navegación en idle cuando el loader lanza y se
    // pinta el ErrorBoundary; el estado compartido queda idle.
    const settled = resolveNavigationFlags({
      state: "idle",
      targetPathname: null,
      formMethod: null,
      currentPathname: "/tiendas/store-1",
      delayElapsed: true,
    });
    const html = renderAppShell(
      { ...settled, isNavigating: false, isRouteChange: false, targetPathname: null, showPending: false },
      "/tiendas/store-1",
    );
    const main = mainOf(html);
    expect(main).not.toContain("Cargando pantalla…");
    expect(main).not.toContain("aria-busy");
    expect(main).not.toContain("hidden");
  });

  it("las reglas de skeleton son de console y caen a genérico", () => {
    expect(resolveSkeletonKind("/")).toBe("panel-list");
    expect(resolveSkeletonKind("/auditoria/")).toBe("panel-list");
    expect(resolveSkeletonKind("/tiendas/store-1")).toBe("panel-dashboard");
    expect(resolveSkeletonKind("/configuracion")).toBe("panel-form");
    expect(resolveSkeletonKind("/otra")).toBe("generic");
  });

  it("app.css ya no define la barra local console-progress", () => {
    expect(appCss).not.toContain("console-progress");
    expect(appCss).not.toContain("@keyframes console-progress");
  });
});
