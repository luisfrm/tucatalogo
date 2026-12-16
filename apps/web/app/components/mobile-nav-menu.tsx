import type { PublicCategory } from "@tucatalogo/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@tucatalogo/ui";
import { Link } from "react-router";

import { catalogHref, homeHref } from "~/lib/urls";

/**
 * Menú de navegación móvil (hamburguesa + `Dialog` de Radix).
 *
 * No está montado en el shell: la decisión #24 elimina la hamburguesa del
 * storefront. Se conserva como patrón aislado para uso futuro (p. ej. si se
 * recupera navegación móvil en otra superficie). Usa `Link` de react-router y
 * no muestra contadores de producto (como los chips de #24).
 */
export interface MobileNavMenuProps {
  storeName: string;
  categories: PublicCategory[];
  siteId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MobileNavMenu({
  storeName,
  categories,
  siteId,
  open,
  onOpenChange,
}: MobileNavMenuProps) {
  const home = homeHref({ siteId });
  const catalog = catalogHref({ siteId });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
          <DialogTitle>{storeName}</DialogTitle>
          <DialogDescription>Explora el catálogo y sus categorías.</DialogDescription>
        </DialogHeader>

        <nav aria-label="Menú móvil" className="mt-4 flex flex-col gap-1">
          <Link
            to={home}
            onClick={() => onOpenChange(false)}
            className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-text hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
          >
            Inicio
          </Link>
          <Link
            to={catalog}
            onClick={() => onOpenChange(false)}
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
                  onClick={() => onOpenChange(false)}
                  className="flex min-h-11 items-center rounded-md px-3 text-sm text-text-muted hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                >
                  {cat.name}
                </Link>
              ))}
            </div>
          ) : null}
        </nav>
      </DialogContent>
    </Dialog>
  );
}
