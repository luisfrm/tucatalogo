import { describe, expect, it } from "vitest";

import catalogoSource from "../app/routes/catalogo.tsx?raw";
import sidebarSource from "../app/components/catalog-filters-sidebar.tsx?raw";
import popoverSource from "../app/components/mobile-filter-modal.tsx?raw";
import sortSource from "../app/components/catalog-sort.tsx?raw";
import shellSource from "../app/components/storefront-shell.tsx?raw";
import emptyStateSource from "../app/components/empty-state.tsx?raw";
import rootSource from "../app/root.tsx?raw";

describe("scroll de los filtros de /catalogo (#16)", () => {
  it("ningún filtro, orden, búsqueda ni chip resetea el scroll", () => {
    // Sidebar: navigate de precio, Limpiar y categorías.
    expect(sidebarSource).toMatch(/navigate\([\s\S]*preventScrollReset: true/);
    expect(sidebarSource.match(/preventScrollReset/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
    // Popover móvil.
    expect(popoverSource).toMatch(/navigate\([\s\S]*preventScrollReset: true/);
    // Orden: submit y Form.
    expect(sortSource).toContain("preventScrollReset: true");
    expect(sortSource).toMatch(/<Form[\s\S]*preventScrollReset/);
    // Buscador global: solo evita el reset si ya estamos en /catalogo.
    expect(shellSource).toContain('const onCatalogPage = location.pathname === "/catalogo"');
    expect(shellSource).toContain("preventScrollReset={onCatalogPage}");
    // Limpiar la búsqueda también conserva el scroll en /catalogo.
    expect(shellSource).toMatch(/navigate\([\s\S]*preventScrollReset: true/);
    // Chips de categoría y empty-state del catálogo.
    expect(emptyStateSource).toContain("preventScrollReset");
    expect(catalogoSource).toMatch(/<Link[\s\S]*preventScrollReset/);
  });

  it("el root conserva ScrollRestoration y omite revalidar si solo cambia la query del catálogo", () => {
    expect(rootSource).toContain("<ScrollRestoration />");
    expect(rootSource).toContain("shouldRevalidateRoot");
    expect(rootSource).toMatch(/export function shouldRevalidate\(/);
  });

  it("maxPriceError se limpia con cualquier cambio de URL en sidebar y popover", () => {
    for (const source of [sidebarSource, popoverSource]) {
      expect(source).toContain("useLocation");
      expect(source).toMatch(/useEffect\(\(\) => \{\s*setMaxPriceError\(null\);\s*\}, \[location\.key\]\)/);
      expect(source).toContain("error={maxPriceError}");
      expect(source).toContain("invalid={Boolean(maxPriceError)}");
      expect(source).toContain("validateMaxPriceInput");
    }
  });
});
