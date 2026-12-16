import { describe, expect, it } from "vitest";

import categoriesSource from "../app/routes/panel-admin/categories.tsx?raw";

import { shouldResetNewCategoryForm } from "../app/lib/panel-feedback";

describe("formulario de nueva categoría en /panel-admin/categorias", () => {
  it("resetea solo tras un create exitoso", () => {
    expect(shouldResetNewCategoryForm({ ok: true, intent: "create", code: "category-created" })).toBe(
      true,
    );
  });

  it("no resetea con éxitos de update, delete o reorder del fetcher compartido", () => {
    expect(shouldResetNewCategoryForm({ ok: true, intent: "update", code: "category-updated" }))
      .toBe(false);
    expect(shouldResetNewCategoryForm({ ok: true, intent: "delete", code: "category-deleted" }))
      .toBe(false);
    expect(shouldResetNewCategoryForm({ ok: true, intent: "reorder", code: "category-reordered" }))
      .toBe(false);
  });

  it("no resetea en fallos ni sin respuesta", () => {
    expect(
      shouldResetNewCategoryForm({
        ok: false,
        intent: "create",
        code: "CONFLICT",
        reason: "CATEGORY_SLUG_TAKEN",
        status: 409,
      }),
    ).toBe(false);
    expect(shouldResetNewCategoryForm(undefined)).toBe(false);
  });

  it("conecta el reset al estado controlado del formulario", () => {
    expect(categoriesSource).toContain("useEffect");
    expect(categoriesSource).toContain("shouldResetNewCategoryForm(fetcher.data)");
    expect(categoriesSource).toContain('setNewName("")');
    expect(categoriesSource).toContain('setNewSlug("")');
    expect(categoriesSource).toContain("setSlugTouched(false)");
    expect(categoriesSource).toContain('name="intent" value="create"');
    expect(categoriesSource).toContain("value={newName}");
    expect(categoriesSource).toContain("value={effectiveNewSlug}");
  });
});
