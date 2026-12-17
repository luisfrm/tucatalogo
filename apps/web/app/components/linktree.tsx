import type { PublicStoreLink } from "@tucatalogo/types";
import { Button } from "@tucatalogo/ui";
import { Link } from "react-router";

import { EmptyState } from "~/components/empty-state";
import { orderStoreLinks, resolveLinktreeHref } from "~/lib/home";
import { catalogHref } from "~/lib/urls";

/**
 * Home tipo linktree (#10): logo (si hay), nombre, bio (si hay) y botones
 * apilados de ancho completo en el orden recibido. El fondo es el gradiente
 * `--bg-home` del tema activo (ExtraVar del emisor de `packages/themes`), que
 * llega en el `<style data-theme-tokens>` del `<head>` antes del primer pintado.
 *
 * Desde #17 la home no usa el shell del storefront: el `<main>` es el landmark
 * y ocupa el viewport. Desde #26 el contenido fluye de arriba a abajo (tipo
 * Linktree), sin centrado vertical, con el padding superior del bloque
 * interior. Desde #28 la home es una pantalla fija sin scroll vertical ni
 * horizontal (`h-dvh max-h-dvh overflow-hidden`): si el contenido excede la
 * pantalla queda recortado, no desplazable. Solo afecta a `/`; `/catalogo` y
 * `/producto` conservan su scroll normal.
 *
 * Desde #77, si no hay enlaces que mostrar (0 o todos descartados por
 * `resolveLinktreeHref`), en lugar del `<nav>` se pinta un `EmptyState` en
 * español que indica que la página está a la espera de configuración, con un
 * CTA «Ver catálogo» (`Link` de react-router a `catalogHref`, conservando
 * `?siteId` en dev/local). Se conservan logo (si existe), nombre y bio; no se
 * redirige `/`.
 */
export interface LinktreeStore {
  name: string;
  logoUrl: string | null;
  bio: string | null;
}

export interface LinktreeProps {
  store: LinktreeStore;
  links: readonly PublicStoreLink[];
  siteId: string | null;
}

const BUTTON_CLASSES =
  "flex min-h-12 w-full items-center justify-center break-words rounded-[var(--radius-button)] border-[length:var(--border-width)] border-border-strong bg-surface px-4 py-3 text-center font-body text-base font-medium text-text shadow-[var(--shadow-sm)] transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]";

export function Linktree({ store, links, siteId }: LinktreeProps) {
  const bio = store.bio?.trim() || null;
  const resolvedLinks = orderStoreLinks(links)
    .map((link) => ({ link, target: resolveLinktreeHref(link.url, siteId) }))
    .filter((entry): entry is { link: PublicStoreLink; target: NonNullable<typeof entry.target> } =>
      entry.target !== null,
    );

  return (
    <main
      className="flex h-dvh max-h-dvh w-full flex-col items-center justify-start overflow-hidden bg-bg"
      style={{ backgroundImage: "var(--bg-home)" }}
    >
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-6 px-4 py-10 sm:px-6 sm:py-14">
        {store.logoUrl ? (
          <img
            src={store.logoUrl}
            alt=""
            width={96}
            height={96}
            className="size-24 shrink-0 rounded-full object-cover shadow-[var(--shadow-md)]"
          />
        ) : null}

        <h1
          id="home-title"
          className="text-center font-heading text-2xl font-semibold leading-tight tracking-[var(--tracking-heading,normal)] text-text [font-weight:var(--font-heading-weight,600)] sm:text-3xl"
        >
          {store.name}
        </h1>

        {bio ? (
          <p className="max-w-prose whitespace-pre-line text-center font-body text-base text-text">
            {bio}
          </p>
        ) : null}

        {resolvedLinks.length > 0 ? (
          <nav aria-label="Enlaces de la tienda" className="w-full">
            <ul className="flex w-full flex-col gap-3">
              {resolvedLinks.map(({ link, target }) => (
                <li key={link.id} className="w-full">
                  {target.external ? (
                    <a
                      href={target.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={BUTTON_CLASSES}
                    >
                      {link.label}
                    </a>
                  ) : (
                    <a href={target.href} className={BUTTON_CLASSES}>
                      {link.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ) : (
          <div className="w-full">
            <EmptyState
              title="Esta página está a la espera de configuración"
              description="La tienda todavía no ha publicado sus enlaces. Puedes ver su catálogo de productos."
              action={
                <Button asChild variant="primary" size="md">
                  <Link to={catalogHref({ siteId })}>Ver catálogo</Link>
                </Button>
              }
            />
          </div>
        )}
      </div>
    </main>
  );
}
