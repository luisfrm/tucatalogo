import { useRef, useState } from "react";
import { Form, Link, useLocation, useNavigate } from "react-router";

import type { ColorMode, PublicCategory } from "@tucatalogo/types";
import { cn, Input } from "@tucatalogo/ui";

import { ColorModeToggle } from "./color-mode-toggle";
import { RouteLoadingSkeleton } from "./route-loading-skeleton";
import { useNavigationPendingState } from "./navigation-pending-context";
import type { StoreSummary } from "~/lib/store-context";
import {
  catalogHref,
  clearCatalogSearchHref,
  homeHref,
  parseMaxPriceParam,
} from "~/lib/urls";

/**
 * Storefront shell (layout vitrina): barra de contacto opcional, header sólido
 * con marca, buscador global y modo claro/oscuro; footer con marca, contacto,
 * categorías, copyright y moneda. Sin nav de Inicio/Catálogo ni hamburguesa
 * (#24). La barra de contacto no se renderiza si la tienda no tiene dirección
 * ni teléfono.
 */
export interface StorefrontShellProps {
  store: StoreSummary;
  categories: PublicCategory[];
  mode: ColorMode;
  siteId: string | null;
  children: React.ReactNode;
}

function LocationIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className="size-3.5 shrink-0 text-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 10c0 4.5-8 12-8 12s-8-7.5-8-12a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className="size-3.5 shrink-0 text-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function ClearIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function StorefrontShell({
  store,
  categories,
  mode,
  siteId,
  children,
}: StorefrontShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const home = homeHref({ siteId });
  const year = new Date().getFullYear();
  const onCatalogPage = location.pathname === "/catalogo";
  const currentQuery = new URLSearchParams(location.search).get("q") ?? "";
  const currentMaxPrice = parseMaxPriceParam(
    new URLSearchParams(location.search).get("maxPrice"),
  );

  const [searchValue, setSearchValue] = useState(currentQuery);
  const [syncedQuery, setSyncedQuery] = useState(currentQuery);
  const searchInputRef = useRef<HTMLInputElement>(null);
  if (syncedQuery !== currentQuery) {
    setSyncedQuery(currentQuery);
    setSearchValue(currentQuery);
  }

  function handleClearSearch() {
    setSearchValue("");
    searchInputRef.current?.focus();
    if (!onCatalogPage) return;
    const href = clearCatalogSearchHref(location.search, { siteId });
    if (href === `${location.pathname}${location.search}`) return;
    navigate(href, { preventScrollReset: true });
  }

  const address = store.address?.trim() || null;
  const phone = store.phone?.trim() || null;
  const bio = store.bio?.trim() || null;
  const hasContact = Boolean(address || phone);

  const pending = useNavigationPendingState();
  const showPending = pending?.showPending ?? false;
  const targetPathname = pending?.targetPathname ?? null;
  const showRouteSkeleton = showPending && Boolean(pending?.isRouteChange && targetPathname);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-primary"
      >
        Saltar al contenido
      </a>

      {hasContact ? (
        <div
          role="region"
          aria-label="Contacto de la tienda"
          className="border-b-[length:var(--border-width)] border-border bg-surface-2"
        >
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 py-1.5 text-xs text-text-muted sm:px-6">
            {address ? (
              <span className="inline-flex items-center gap-1.5">
                <LocationIcon />
                <span>{address}</span>
              </span>
            ) : (
              <span />
            )}
            {phone ? (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <PhoneIcon />
                <span>{phone}</span>
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <header className="sticky top-0 z-30 border-b-[length:var(--border-width)] border-border bg-bg">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center md:flex-none">
            <Link
              to={home}
              className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
            >
              {store.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt=""
                  width={40}
                  height={40}
                  className="size-9 shrink-0 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border object-cover sm:size-10"
                />
              ) : null}
              <span className="truncate font-heading text-lg font-semibold leading-tight tracking-[var(--tracking-heading,normal)]">
                {store.name}
              </span>
            </Link>
          </div>

          <Form
            method="get"
            action="/catalogo"
            role="search"
            aria-label="Buscar productos"
            preventScrollReset={onCatalogPage}
            className="order-3 w-full md:order-none md:max-w-md md:flex-1"
          >
            {siteId ? <input type="hidden" name="siteId" value={siteId} /> : null}
            {currentMaxPrice !== null ? (
              <input type="hidden" name="maxPrice" value={currentMaxPrice} />
            ) : null}
            <label htmlFor="storefront-search" className="sr-only">
              Buscar productos en el catálogo
            </label>
            <Input
              ref={searchInputRef}
              id="storefront-search"
              type="search"
              name="q"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Buscar productos..."
              autoComplete="off"
              maxLength={80}
              variant="search"
              size="md"
              leftIcon={<SearchIcon />}
              rightElement={
                searchValue.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Limpiar búsqueda"
                    className={cn(
                      "inline-flex size-10 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] transition-colors",
                      "hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]",
                      "focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:outline-none",
                    )}
                  >
                    <ClearIcon />
                  </button>
                ) : null
              }
              className="pr-12"
            />
          </Form>

          <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
            <ColorModeToggle mode={mode} />
          </div>
        </div>
      </header>

      <main id="contenido" className="flex-1" aria-busy={showPending || undefined}>
        {showRouteSkeleton && targetPathname ? (
          <RouteLoadingSkeleton pathname={targetPathname} />
        ) : null}
        <div
          hidden={showRouteSkeleton || undefined}
          aria-hidden={showRouteSkeleton || undefined}
          className={cn(
            "transition-opacity duration-150 motion-reduce:transition-none",
            showPending && !showRouteSkeleton ? "opacity-60" : "opacity-100",
          )}
        >
          {children}
        </div>
      </main>

      <footer className="border-t-[length:var(--border-width)] border-border bg-surface-2">
        <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 sm:px-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              {store.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt=""
                  width={40}
                  height={40}
                  className="size-10 shrink-0 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border object-cover"
                />
              ) : null}
              <p className="font-heading text-base font-semibold text-text">{store.name}</p>
            </div>
            {bio ? <p className="max-w-md text-sm text-text-muted">{bio}</p> : null}
            {hasContact ? (
              <div className="flex flex-col gap-1 text-sm text-text-muted">
                {address ? (
                  <p className="inline-flex items-center gap-1.5">
                    <LocationIcon />
                    <span>{address}</span>
                  </p>
                ) : null}
                {phone ? (
                  <p className="inline-flex items-center gap-1.5 tabular-nums">
                    <PhoneIcon />
                    <span>{phone}</span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <nav aria-label="Catálogo" className="flex flex-col gap-2 text-sm">
            <p className="font-body text-sm font-semibold text-text">Catálogo</p>
            {categories.length > 0 ? (
              <ul className="flex flex-col gap-1 text-text-muted">
                {categories.map((category) => (
                  <li key={category.id}>
                    <Link
                      to={catalogHref({ category: category.slug, siteId })}
                      className="inline-flex min-h-10 items-center hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                    >
                      {category.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </nav>
        </div>
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 border-t-[length:var(--border-width)] border-border px-4 py-4 text-xs text-text-muted sm:px-6">
          <p>
            © {year} {store.name}
          </p>
          <p>Precios en {store.currency}</p>
        </div>
      </footer>
    </div>
  );
}
