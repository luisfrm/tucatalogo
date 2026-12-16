import { describe, expect, it } from "vitest";

import catalogoSource from "../app/routes/catalogo.tsx?raw";
import modalSource from "../app/components/mobile-filter-modal.tsx?raw";

describe("modal responsive de filtros en móvil (#18)", () => {
  it("el catálogo monta MobileFilterModal y ya no usa el Popover", () => {
    expect(catalogoSource).toContain('from "~/components/mobile-filter-modal"');
    expect(catalogoSource).toContain("<MobileFilterModal");
    expect(catalogoSource).not.toContain("MobileFilterPopover");
    expect(modalSource).not.toContain("Popover");
  });

  it("usa ResponsiveModal de @tucatalogo/ui con height full y título accesible Filtros", () => {
    expect(modalSource).toContain("ResponsiveModal");
    expect(modalSource).toContain("ResponsiveModalContent");
    expect(modalSource).toContain("ResponsiveModalTrigger");
    expect(modalSource).toContain('title="Filtros"');
    expect(modalSource).toContain('height="full"');
    expect(modalSource).toContain('closeLabel="Cerrar"');
    expect(modalSource).toContain("lg:hidden");
  });

  it("conserva borrador, badge, validación accesible y acciones Limpiar/Cancelar/Aplicar", () => {
    expect(modalSource).toContain("setDraftCategory");
    expect(modalSource).toContain("setDraftMaxPrice");
    expect(modalSource).toContain("validateMaxPriceInput");
    expect(modalSource).toContain("activeFilterCount");
    expect(modalSource).toContain("Limpiar");
    expect(modalSource).toContain("Cancelar");
    expect(modalSource).toContain("Aplicar");
    expect(modalSource).toContain("error={maxPriceError}");
    expect(modalSource).toContain("invalid={Boolean(maxPriceError)}");
    expect(modalSource).toContain('subtitle="Categoría, precio máximo y orden"');
    expect(modalSource).toContain("draftSort");
  });
});
