import { createSkeletonKindResolver } from "@tucatalogo/ui";

/**
 * Reglas del skeleton de ruta de `web` (#32, #60). El motor vive en
 * `@tucatalogo/ui`; aquí solo se declaran las rutas de esta app.
 */
export const resolveSkeletonKind = createSkeletonKindResolver([
  { kind: "catalog", match: (pathname) => pathname === "/catalogo" },
  {
    kind: "product",
    match: (pathname) =>
      pathname.startsWith("/producto/") && pathname.length > "/producto/".length,
  },
  { kind: "panel-dashboard", match: (pathname) => pathname === "/panel-admin" },
  { kind: "panel-list", match: (pathname) => pathname === "/panel-admin/productos" },
  { kind: "panel-form", match: (pathname) => pathname === "/panel-admin/productos/nuevo" },
  {
    kind: "panel-form",
    match: (pathname) => /^\/panel-admin\/productos\/[^/]+$/.test(pathname),
  },
  {
    kind: "panel-list",
    match: (pathname) =>
      pathname === "/panel-admin/categorias" ||
      pathname === "/panel-admin/hero" ||
      pathname === "/panel-admin/enlaces" ||
      pathname === "/panel-admin/miembros",
  },
  { kind: "panel-form", match: (pathname) => pathname === "/panel-admin/settings" },
]);
