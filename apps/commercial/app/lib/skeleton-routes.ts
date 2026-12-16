import { createSkeletonKindResolver } from "@tucatalogo/ui";

/**
 * Reglas del skeleton de ruta de `commercial`: el registro usa el esqueleto de
 * formulario; landing y páginas legales caen al genérico.
 */
export const resolveSkeletonKind = createSkeletonKindResolver([
  { kind: "panel-form", match: (pathname) => pathname === "/registro" },
]);
