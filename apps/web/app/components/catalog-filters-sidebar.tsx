import type { Currency } from "@tucatalogo/types";
import { Button, cn } from "@tucatalogo/ui";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";

import {
  categoryFilterOptions,
  maxPriceMajorLimit,
  minorToMajorInput,
  validateMaxPriceInput,
} from "~/lib/catalog-filters";
import type { CatalogQuery } from "~/lib/urls";
import { catalogHref } from "~/lib/urls";

export interface CatalogCategoryData {
  slug: string;
  label: string;
  productCount: number;
}

/**
 * Sidebar de filtros en escritorio (≥1024px). En móvil no se muestra: los
 * filtros viven en el modal responsive de `MobileFilterModal`.
 *
 * `Precio máximo` se escribe en unidades de la moneda de la tienda y viaja a
 * la URL en unidad mínima (`42` → `?maxPrice=4200`).
 */
export function CatalogFiltersSidebar({
  categories,
  query,
  siteId,
  currency,
}: {
  categories: CatalogCategoryData[];
  query: CatalogQuery;
  siteId: string | null;
  currency: Currency | null;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [maxPriceError, setMaxPriceError] = useState<string | null>(null);
  const options = categoryFilterOptions(categories);
  const maxPriceInput =
    currency && query.maxPrice !== null ? minorToMajorInput(query.maxPrice, currency) : "";

  // Cualquier cambio de URL del catálogo (categoría, búsqueda, precio…) limpia el error.
  useEffect(() => {
    setMaxPriceError(null);
  }, [location.key]);

  function handleMaxPriceSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currency) return;
    const data = new FormData(event.currentTarget);
    const result = validateMaxPriceInput(String(data.get("maxPriceMajor") ?? ""), currency);
    if (!result.ok) {
      setMaxPriceError(result.error);
      return;
    }
    setMaxPriceError(null);
    navigate(
      catalogHref({
        category: query.category,
        q: query.q,
        maxPrice: result.value,
        sort: query.sort,
        siteId,
      }),
      { preventScrollReset: true },
    );
  }

  return (
    <aside
      aria-label="Filtros de producto"
      className="sticky top-24 hidden self-start rounded-[var(--radius-card,var(--radius-md))] border-[length:var(--border-width)] border-border bg-surface-2 p-5 lg:flex lg:flex-col lg:gap-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-body text-lg font-semibold text-text">Filtros</h2>
        <Link
          to={catalogHref({ siteId })}
          preventScrollReset
          className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2"
        >
          Limpiar
        </Link>
      </div>

      <section aria-labelledby="filtro-categoria-titulo" className="flex flex-col gap-3">
        <h3 id="filtro-categoria-titulo" className="text-sm font-semibold text-text">
          Categoría
        </h3>
        <ul className="flex flex-wrap gap-2">
          {options.map((option) => {
            const selected = option.value === query.category;
            return (
              <li key={option.value ?? "todas"}>
                <Link
                  to={catalogHref({
                    category: option.value,
                    q: query.q,
                    maxPrice: query.maxPrice,
                    sort: query.sort,
                    siteId,
                  })}
                  preventScrollReset
                  aria-current={selected ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-10 items-center rounded-full border-[length:var(--border-width)] px-4 text-sm font-medium transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
                    selected
                      ? "border-primary bg-primary text-on-primary"
                      : "border-border bg-surface text-text hover:border-border-strong hover:bg-surface-2",
                  )}
                >
                  {option.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {currency ? (
        <section aria-labelledby="filtro-precio-titulo" className="flex flex-col gap-3">
          <h3 id="filtro-precio-titulo" className="text-sm font-semibold text-text">
            Precio máximo
          </h3>
          <form
            method="get"
            action="/catalogo"
            noValidate
            onSubmit={handleMaxPriceSubmit}
            className="flex flex-col gap-2"
          >
            {siteId ? <input type="hidden" name="siteId" value={siteId} /> : null}
            {query.category ? <input type="hidden" name="category" value={query.category} /> : null}
            {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
            {query.sort !== "default" ? (
              <input type="hidden" name="sort" value={query.sort} />
            ) : null}
            <label htmlFor="filtro-precio-maximo" className="text-xs font-medium text-text-muted">
              Precio máximo ({currency})
            </label>
            <div className="flex items-center gap-2">
              <input
                key={query.maxPrice ?? "sin-precio"}
                id="filtro-precio-maximo"
                name="maxPriceMajor"
                type="number"
                min={0}
                max={maxPriceMajorLimit(currency)}
                step="0.01"
                inputMode="decimal"
                defaultValue={maxPriceInput}
                aria-invalid={maxPriceError ? true : undefined}
                aria-describedby={maxPriceError ? "filtro-precio-maximo-error" : undefined}
                onInput={() => {
                  if (maxPriceError) setMaxPriceError(null);
                }}
                className="h-10 w-full min-w-0 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 text-sm tabular-nums text-text focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] aria-invalid:border-danger"
              />
              <Button type="submit" variant="secondary" size="md">
                Aplicar
              </Button>
            </div>
            {maxPriceError ? (
              <p id="filtro-precio-maximo-error" role="alert" className="text-xs font-medium text-danger">
                {maxPriceError}
              </p>
            ) : null}
            <noscript>
              <p className="text-xs text-text-muted">
                Precio máximo requiere JavaScript para aplicarse.
              </p>
            </noscript>
          </form>
        </section>
      ) : null}
    </aside>
  );
}
