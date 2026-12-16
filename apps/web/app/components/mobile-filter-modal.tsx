import type { Currency } from "@tucatalogo/types";
import {
  Button,
  cn,
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalTrigger,
} from "@tucatalogo/ui";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import type { CatalogCategoryData } from "./catalog-filters-sidebar";
import {
  activeFilterCount,
  categoryFilterOptions,
  maxPriceMajorLimit,
  minorToMajorInput,
  validateMaxPriceInput,
} from "~/lib/catalog-filters";
import type { CatalogQuery } from "~/lib/urls";
import { catalogHref } from "~/lib/urls";

/**
 * Modal de filtros en móvil (<1024px): bottom sheet (`height="full"`, 90dvh)
 * con estado borrador sobre la categoría y el precio máximo aplicados en la
 * URL. `Limpiar` vacía el borrador, `Cancelar` (o `Escape`) descarta y
 * `Aplicar` navega a `/catalogo` con la query. El badge del botón cuenta solo
 * filtros aplicados en la URL, nunca el borrador.
 */
export function MobileFilterModal({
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
  const [open, setOpen] = useState(false);
  const [draftCategory, setDraftCategory] = useState<string | null>(query.category);
  const appliedMaxPriceInput =
    currency && query.maxPrice !== null ? minorToMajorInput(query.maxPrice, currency) : "";
  const [draftMaxPrice, setDraftMaxPrice] = useState(appliedMaxPriceInput);
  const [maxPriceError, setMaxPriceError] = useState<string | null>(null);

  const options = categoryFilterOptions(categories);
  const appliedCount = activeFilterCount({
    category: query.category,
    maxPrice: query.maxPrice,
  });

  // Cualquier cambio de URL del catálogo (categoría, búsqueda, precio…) limpia el error.
  useEffect(() => {
    setMaxPriceError(null);
  }, [location.key]);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraftCategory(query.category);
      setDraftMaxPrice(appliedMaxPriceInput);
      setMaxPriceError(null);
    }
    setOpen(nextOpen);
  }

  function handleApply() {
    let maxPrice: number | null = null;
    if (currency) {
      const result = validateMaxPriceInput(draftMaxPrice, currency);
      if (!result.ok) {
        setMaxPriceError(result.error);
        return;
      }
      maxPrice = result.value;
    }
    setMaxPriceError(null);
    navigate(
      catalogHref({
        category: draftCategory,
        q: query.q,
        maxPrice,
        sort: query.sort,
        siteId,
      }),
      { preventScrollReset: true },
    );
    setOpen(false);
  }

  return (
    <ResponsiveModal open={open} onOpenChange={handleOpenChange}>
      <ResponsiveModalTrigger className="inline-flex min-h-10 cursor-pointer items-center rounded-full border-[length:var(--border-width)] border-border-strong bg-surface px-4 text-sm font-medium text-text hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:outline-none lg:hidden">
        <span className="inline-flex items-center gap-1.5">
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          <span>Filtros</span>
          {appliedCount > 0 ? (
            <span
              aria-hidden="true"
              className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-xs font-semibold text-on-primary tabular-nums"
            >
              {appliedCount}
            </span>
          ) : null}
        </span>
      </ResponsiveModalTrigger>

      <ResponsiveModalContent
        title="Filtros"
        subtitle="Categoría y precio máximo"
        height="full"
        closeLabel="Cerrar"
        bodyClassName="px-4 py-4 sm:px-5"
        footer={
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="md"
              className="px-2 text-primary underline"
              onClick={() => {
                setDraftCategory(null);
                setDraftMaxPrice("");
                setMaxPriceError(null);
              }}
            >
              Limpiar
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="md" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="button" variant="primary" size="md" onClick={handleApply}>
                Aplicar
              </Button>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold text-text">Categoría</legend>
            <div className="flex flex-wrap gap-2">
              {options.map((option) => {
                const selected = draftCategory === option.value;
                return (
                  <label
                    key={option.value ?? "todas"}
                    className={cn(
                      "relative inline-flex min-h-10 cursor-pointer items-center rounded-full border-[length:var(--border-width)] px-4 text-sm font-medium transition-colors",
                      "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-ring)] has-[:focus-visible]:ring-offset-2",
                      selected
                        ? "border-primary bg-primary text-on-primary"
                        : "border-border bg-surface text-text hover:bg-surface-2",
                    )}
                  >
                    <input
                      type="radio"
                      name="mobile-filter-category"
                      value={option.value ?? "todas"}
                      checked={selected}
                      onChange={() => setDraftCategory(option.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                    {option.label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {currency ? (
            <div className="flex flex-col gap-2">
              <label
                htmlFor="mobile-filtro-precio-maximo"
                className="text-sm font-semibold text-text"
              >
                Precio máximo ({currency})
              </label>
              <input
                id="mobile-filtro-precio-maximo"
                type="number"
                min={0}
                max={maxPriceMajorLimit(currency)}
                step="0.01"
                inputMode="decimal"
                value={draftMaxPrice}
                aria-invalid={maxPriceError ? true : undefined}
                aria-describedby={maxPriceError ? "mobile-filtro-precio-maximo-error" : undefined}
                onChange={(event) => {
                  setDraftMaxPrice(event.target.value);
                  if (maxPriceError) setMaxPriceError(null);
                }}
                className="h-11 w-full min-w-0 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 text-base tabular-nums text-text focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] aria-invalid:border-danger"
              />
              {maxPriceError ? (
                <p
                  id="mobile-filtro-precio-maximo-error"
                  role="alert"
                  className="text-xs font-medium text-danger"
                >
                  {maxPriceError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}
