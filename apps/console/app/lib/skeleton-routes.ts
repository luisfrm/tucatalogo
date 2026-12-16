import { createSkeletonKindResolver } from "@tucatalogo/ui";

/**
 * Reglas del skeleton de ruta de `console`: listas (tiendas, auditoría) usan
 * `panel-list`, la ficha de tienda `panel-dashboard` y configuración
 * `panel-form`; el resto cae a `generic`.
 */
export const resolveSkeletonKind = createSkeletonKindResolver([
  { kind: "panel-list", match: (pathname) => pathname === "/" },
  { kind: "panel-list", match: (pathname) => pathname === "/auditoria" },
  {
    kind: "panel-dashboard",
    match: (pathname) => /^\/tiendas\/[^/]+$/.test(pathname),
  },
  { kind: "panel-form", match: (pathname) => pathname === "/configuracion" },
]);
