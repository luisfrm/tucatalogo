import { Button, Select } from "@tucatalogo/ui";
import { useRef } from "react";
import { Form, useSubmit } from "react-router";

import { sortFilterOptions } from "~/lib/catalog-filters";
import type { CatalogQuery } from "~/lib/urls";

/** Selector de orden del catálogo: GET compartible que conserva filtros y siteId. */
export function CatalogSort({
  query,
  siteId,
}: {
  query: CatalogQuery;
  siteId: string | null;
}) {
  const submit = useSubmit();
  const formRef = useRef<HTMLFormElement>(null);

  function handleSortChange(nextSort: string) {
    if (!formRef.current) return;
    const formData = new FormData(formRef.current);
    formData.set("sort", nextSort);
    submit(formData, { method: "get", action: "/catalogo", preventScrollReset: true });
  }

  return (
    <Form
      ref={formRef}
      method="get"
      action="/catalogo"
      preventScrollReset
      className="flex items-center gap-2"
    >
      {siteId ? <input type="hidden" name="siteId" value={siteId} /> : null}
      {query.category ? <input type="hidden" name="category" value={query.category} /> : null}
      {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
      {query.maxPrice !== null ? (
        <input type="hidden" name="maxPrice" value={query.maxPrice} />
      ) : null}
      <label htmlFor="catalog-sort" className="text-xs font-medium text-text-muted">
        Ordenar:
      </label>
      <Select
        id="catalog-sort"
        name="sort"
        size="md"
        className="w-44 rounded-full"
        value={query.sort}
        onValueChange={handleSortChange}
        items={sortFilterOptions.map((option) => ({
          value: option.value,
          label: option.label,
        }))}
      />
      <noscript>
        <Button type="submit" size="sm" variant="secondary">
          Aplicar
        </Button>
      </noscript>
    </Form>
  );
}
