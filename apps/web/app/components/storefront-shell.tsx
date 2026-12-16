import { useState } from "react";
import { Form, Link, useLocation } from "react-router";

import type { ColorMode, PublicCategory } from "@tucatalogo/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@tucatalogo/ui";

import { ColorModeToggle } from "./color-mode-toggle";
import type { StoreSummary } from "~/lib/store-context";
import { catalogHref, homeHref, parseMaxPriceParam } from "~/lib/urls";

/**
 * Storefront shell (layout vitrina): barra de contacto opcional, header sticky
 * con marca, nav Inicio/Catálogo, buscador global y modo claro/oscuro; footer
 * sin newsletter ni redes. La barra de contacto no se renderiza si la tienda
 * no tiene dirección ni teléfono.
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
      className="size-4 shrink-0 text-accent"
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
      className="size-4 shrink-0 text-accent"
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

export function StorefrontShell({
  store,
  categories,
  mode,
  siteId,
  children,
}: StorefrontShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const home = homeHref({ siteId });
  const catalog = catalogHref({ siteId });
  const year = new Date().getFullYear();
  const isCatalogPage =
    location.pathname.startsWith("/catalogo") || location.pathname.startsWith("/producto");
  const onCatalogPage = location.pathname === "/catalogo";
  const currentQuery = new URLSearchParams(location.search).get("q") ?? "";
  const currentMaxPrice = parseMaxPriceParam(
    new URLSearchParams(location.search).get("maxPrice"),
  );

  const address = store.address?.trim() || null;
  const phone = store.phone?.trim() || null;
  const hasContact = Boolean(address || phone);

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
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-1.5 text-xs text-text-muted sm:px-6">
            {address ? (
              <span className="inline-flex items-center gap-1.5">
                <LocationIcon />
                <span>{address}</span>
              </span>
            ) : null}
            {phone ? (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <PhoneIcon />
                <span>{phone}</span>
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <header className="sticky top-0 z-30 border-b-[length:var(--border-width)] border-border bg-bg/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-5 md:flex-none">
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

            <nav aria-label="Navegación principal" className="hidden items-center gap-1 md:flex">
              <Link
                to={home}
                aria-current={!isCatalogPage ? "page" : undefined}
                className={[
                  "inline-flex min-h-10 items-center rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
                  !isCatalogPage
                    ? "bg-primary-subtle text-primary"
                    : "text-text-muted hover:bg-surface-2 hover:text-text",
                ].join(" ")}
              >
                Inicio
              </Link>
              <Link
                to={catalog}
                aria-current={isCatalogPage ? "page" : undefined}
                className={[
                  "inline-flex min-h-10 items-center rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
                  isCatalogPage
                    ? "bg-primary-subtle text-primary"
                    : "text-text-muted hover:bg-surface-2 hover:text-text",
                ].join(" ")}
              >
                Catálogo
              </Link>
            </nav>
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
            <div className="relative flex items-center">
              <svg
                aria-hidden="true"
                focusable="false"
                viewBox="0 0 24 24"
                className="pointer-events-none absolute left-3 size-4 text-text-muted"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                key={currentQuery}
                id="storefront-search"
                type="search"
                name="q"
                defaultValue={currentQuery}
                placeholder="Buscar productos..."
                autoComplete="off"
                maxLength={80}
                className="h-11 w-full rounded-full border-[length:var(--border-width)] border-border-strong bg-surface pl-9 pr-12 text-base text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] sm:text-sm"
              />
              <button
                type="submit"
                aria-label="Buscar"
                className="absolute right-1.5 inline-flex size-10 items-center justify-center rounded-full bg-primary text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2"
              >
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
              </button>
            </div>
          </Form>

          <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
            <ColorModeToggle mode={mode} />

            <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
              <DialogTrigger asChild>
                <button
                  type="button"
                  aria-label="Abrir menú de navegación"
                  className="inline-flex size-11 items-center justify-center rounded-full border-[length:var(--border-width)] border-border-strong bg-surface text-text hover:bg-surface-2 md:hidden"
                >
                  <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <line x1="4" y1="6" x2="20" y2="6" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <line x1="4" y1="18" x2="20" y2="18" />
                  </svg>
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>{store.name}</DialogTitle>
                  <DialogDescription>Explora el catálogo y sus categorías.</DialogDescription>
                </DialogHeader>

                <nav aria-label="Menú móvil" className="mt-4 flex flex-col gap-1">
                  <Link
                    to={home}
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-text hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                  >
                    Inicio
                  </Link>
                  <Link
                    to={catalog}
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-text hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                  >
                    Catálogo
                  </Link>
                  {categories.length > 0 ? (
                    <div className="mt-2 border-t border-border pt-2">
                      <p className="px-3 py-1 text-xs font-semibold tracking-wider text-text-muted uppercase">
                        Categorías
                      </p>
                      {categories.map((cat) => (
                        <Link
                          key={cat.id}
                          to={catalogHref({ category: cat.slug, siteId })}
                          onClick={() => setMenuOpen(false)}
                          className="flex min-h-11 items-center justify-between rounded-md px-3 text-sm text-text-muted hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                        >
                          <span>{cat.name}</span>
                          <span className="text-xs tabular-nums">{cat.productCount}</span>
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </nav>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </header>

      <main id="contenido" className="flex-1">
        {children}
      </main>

      <footer className="mt-14 border-t-[length:var(--border-width)] border-border bg-surface-2">
        <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 sm:px-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-2">
            <p className="font-heading text-base font-semibold text-text">{store.name}</p>
          </div>

          <nav aria-label="Enlaces del pie" className="flex flex-col gap-1 text-sm font-medium">
            <Link
              to={home}
              className="inline-flex min-h-10 w-fit items-center hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
            >
              Inicio
            </Link>
            <Link
              to={catalog}
              className="inline-flex min-h-10 w-fit items-center hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
            >
              Catálogo
            </Link>
            {categories.slice(0, 4).map((cat) => (
              <Link
                key={cat.id}
                to={catalogHref({ category: cat.slug, siteId })}
                className="inline-flex min-h-10 w-fit items-center hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
              >
                {cat.name}
              </Link>
            ))}
          </nav>
        </div>
        <div className="mx-auto w-full max-w-7xl border-t-[length:var(--border-width)] border-border px-4 py-4 text-xs text-text-muted sm:px-6">
          <p>© {year} {store.name}</p>
        </div>
      </footer>
    </div>
  );
}
