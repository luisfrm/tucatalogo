import type { Currency } from "@tucatalogo/types";
import { Input } from "@tucatalogo/ui";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";

import { categoryChipVariants } from "~/lib/category-chips";
import {
  categoryFilterOptions,
  effectiveMaxPrice,
  isMaxPricePreservingTarget,
  maxPriceInputMatchesApplied,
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
 * la URL en unidad mínima (`42` → `?maxPrice=4200`). Se aplica con Enter y al
 * perder el foco (blur) solo si el valor difiere del ya aplicado; un valor
 * inválido muestra error accesible y no navega.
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
  const [pendingMaxPrice, setPendingMaxPrice] = useState<number | null | undefined>(
    undefined,
  );
  const options = categoryFilterOptions(categories);
  const maxPriceInput =
    currency && query.maxPrice !== null ? minorToMajorInput(query.maxPrice, currency) : "";
  const linkMaxPrice = effectiveMaxPrice(pendingMaxPrice, query.maxPrice);

  // Cualquier cambio de URL del catálogo (categoría, búsqueda, precio…) limpia el error.
  useEffect(() => {
    setMaxPriceError(null);
  }, [location.key]);
  useEffect(() => {
    setPendingMaxPrice(undefined);
  }, [location.key]);

  function applyMaxPrice(raw: string, deferNavigation = false) {
    if (!currency) return;
    if (maxPriceInputMatchesApplied(raw, query.maxPrice, currency)) {
      setMaxPriceError(null);
      setPendingMaxPrice(undefined);
      return;
    }
    const result = validateMaxPriceInput(raw, currency);
    if (!result.ok) {
      setMaxPriceError(result.error);
      setPendingMaxPrice(undefined);
      return;
    }
    setMaxPriceError(null);
    if (deferNavigation) {
      // Solo los chips del sidebar conservan el pendiente en su href; para el
      // resto de objetivos el blur navega con el valor validado.
      setPendingMaxPrice(result.value);
      return;
    }
    setPendingMaxPrice(undefined);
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

  function handleMaxPriceSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    applyMaxPrice(String(data.get("maxPriceMajor") ?? ""));
  }

  return (
    <aside
      aria-label="Filtros de producto"
      className="sticky top-24 hidden self-start rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border bg-surface-2 p-6 lg:flex lg:flex-col lg:gap-6"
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
        <ul className="flex flex-wrap gap-1">
          {options.map((option) => {
            const selected = option.value === query.category;
            return (
              <li key={option.value ?? "todos"}>
                <Link
                  to={catalogHref({
                    category: option.value,
                    q: query.q,
                    maxPrice: linkMaxPrice,
                    sort: query.sort,
                    siteId,
                  })}
                  preventScrollReset
                  aria-current={selected ? "page" : undefined}
                  data-preserves-pending-max-price=""
                  className={categoryChipVariants(selected)}
                >
                  {option.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {currency ? (
        <section
          aria-label="Precio máximo"
          className="flex flex-col gap-3 border-t-[length:var(--border-width)] border-border pt-6"
        >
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
            <Input
              key={query.maxPrice ?? "sin-precio"}
              id="filtro-precio-maximo"
              name="maxPriceMajor"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              defaultValue={maxPriceInput}
              placeholder="Ej. 50"
              label={`Precio máximo (${currency})`}
              variant="subtle"
              size="md"
              invalid={Boolean(maxPriceError)}
              error={maxPriceError}
              className="tabular-nums"
              onInput={() => {
                if (maxPriceError) setMaxPriceError(null);
                setPendingMaxPrice(undefined);
              }}
              onBlur={(event) => {
                applyMaxPrice(
                  event.currentTarget.value,
                  isMaxPricePreservingTarget(event.relatedTarget),
                );
              }}
            />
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
