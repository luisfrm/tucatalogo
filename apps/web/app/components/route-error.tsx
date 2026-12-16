import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";

import { resolveRouteErrorCopy, routeErrorDiagnostics, routeErrorStatus } from "~/lib/route-error";

/**
 * Vista común de error de ruta: copy fijo por status (404/503/genérico) y
 * diagnóstico (status/message/stack/requestId) solo en logs, una vez.
 */
export function RouteErrorView({
  error,
  homeHref = "/",
}: {
  error: unknown;
  homeHref?: string;
}) {
  const location = useLocation();
  const status = routeErrorStatus(error);
  const copy = resolveRouteErrorCopy(status);
  const logged = useRef(false);

  if (typeof window === "undefined" && !logged.current) {
    logged.current = true;
    console.error(
      JSON.stringify({
        level: "error",
        app: "web",
        event: "route.error",
        ...routeErrorDiagnostics(error, location.pathname),
      }),
    );
  }

  useEffect(() => {
    if (logged.current) return;
    logged.current = true;
    console.error(
      JSON.stringify({
        level: "error",
        app: "web",
        event: "route.error",
        ...routeErrorDiagnostics(error, location.pathname),
      }),
    );
  }, [error, location.pathname]);

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-xl flex-col justify-center gap-3 px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-widest text-text-muted">{copy.status}</p>
      <h1 className="font-heading text-2xl font-semibold sm:text-3xl">{copy.title}</h1>
      <p className="text-text-muted">{copy.message}</p>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-sm font-medium">
        <Link
          to={`${location.pathname}${location.search}`}
          className="text-primary underline underline-offset-4"
        >
          Reintentar
        </Link>
        <Link to={homeHref} className="text-primary underline underline-offset-4">
          Volver a Inicio
        </Link>
      </div>
    </main>
  );
}
