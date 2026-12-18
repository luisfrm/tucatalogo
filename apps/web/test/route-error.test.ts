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
  logRouteError,
  resolveRouteErrorCopy,
  routeErrorDiagnostics,
  routeErrorStatus,
  shouldLogRouteError,
} from "../app/lib/route-error";

const originalWindow = globalThis.window;

afterEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal("window", originalWindow);
});

describe("ErrorBoundary común", () => {
  it("devuelve copy fijo por status 403/404/503/genérico", () => {
    expect(resolveRouteErrorCopy(403)).toMatchObject({
      status: 403,
      title: "Sin permiso",
      message: "Tu rol no tiene permiso para realizar esta acción.",
    });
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

  it("403 y 404 no se registran y el resto de errores se loguean una sola vez", () => {
    expect(shouldLogRouteError(403)).toBe(false);
    expect(shouldLogRouteError(404)).toBe(false);
    expect(shouldLogRouteError(503)).toBe(true);
    expect(shouldLogRouteError(500)).toBe(true);

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    logRouteError(new Error("sin permiso"), "/panel-admin/miembros", 403);
    logRouteError(new Error("no encontrado"), "/panel-admin/productos", 404);
    expect(consoleSpy).not.toHaveBeenCalled();

    const error = new Error("detalle interno secreto");
    logRouteError(error, "/panel-admin/productos", 503);
    logRouteError(error, "/panel-admin/productos", 503);
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const logged = String(consoleSpy.mock.calls[0]?.[0]);
    expect(logged).toContain("detalle interno secreto");
    expect(logged).toContain("/panel-admin/productos");
  });

  it("la UI no pinta detalles internos ni registra en SSR para evitar duplicados", () => {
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
    expect(consoleSpy).not.toHaveBeenCalled();
  });
});
