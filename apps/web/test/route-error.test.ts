import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-router", () => ({
  isRouteErrorResponse: () => false,
  Link: ({ children, to, ...props }: Record<string, unknown>) =>
    createElement(
      "a",
      { href: typeof to === "string" ? to : "#", ...props },
      children as React.ReactNode,
    ),
  useLocation: () => ({ pathname: "/panel-admin/productos", search: "?q=x" }),
}));

import { RouteErrorView } from "../app/components/route-error";
import {
  resolveRouteErrorCopy,
  routeErrorDiagnostics,
  routeErrorStatus,
} from "../app/lib/route-error";

const originalWindow = globalThis.window;

afterEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal("window", originalWindow);
});

describe("ErrorBoundary común", () => {
  it("devuelve copy fijo por status 404/503/genérico", () => {
    expect(resolveRouteErrorCopy(404)).toMatchObject({
      title: "Página no encontrada",
      message: "La página que buscas no existe.",
    });
    expect(resolveRouteErrorCopy(503)).toMatchObject({
      title: "Servicio no disponible",
    });
    expect(resolveRouteErrorCopy(500)).toMatchObject({ title: "Algo salió mal" });
  });

  it("los diagnósticos conservan mensaje/stack/ruta para logs", () => {
    const error = new Error("detalle interno");
    const diagnostics = routeErrorDiagnostics(error, "/panel-admin/productos");
    expect(diagnostics).toMatchObject({
      status: 500,
      name: "Error",
      message: "detalle interno",
      path: "/panel-admin/productos",
    });
    expect(diagnostics.stack).toBeTruthy();
    expect(routeErrorStatus(error)).toBe(500);
  });

  it("la UI no pinta detalles internos y solo registra diagnóstico en logs", () => {
    vi.stubGlobal("window", undefined);
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const html = renderToStaticMarkup(
      createElement(RouteErrorView, {
        error: new Error("detalle interno secreto"),
        homeHref: "/panel-admin",
      }),
    );

    expect(html).toContain("Algo salió mal");
    expect(html).toContain("No pudimos completar la solicitud");
    expect(html).not.toContain("detalle interno secreto");
    expect(html).toContain("Reintentar");
    expect(html).toContain("Volver a Inicio");
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const logged = String(consoleSpy.mock.calls[0]?.[0]);
    expect(logged).toContain("detalle interno secreto");
    expect(logged).toContain("/panel-admin/productos");
  });
});
