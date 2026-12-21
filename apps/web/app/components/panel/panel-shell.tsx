import { canRead, canWrite, type PermissionModule } from "@tucatalogo/shared";
import type { ColorMode, StoreRole } from "@tucatalogo/types";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  NavigationPendingContent,
  cn,
  useNavigationPendingView,
} from "@tucatalogo/ui";
import { useState, type ReactNode } from "react";
import { Form, Link, NavLink } from "react-router";

import { ColorModeToggle } from "~/components/color-mode-toggle";
import { storeRoleLabel } from "~/lib/panel";
import type { PanelStoreSummary } from "~/lib/panel.server";
import { resolveSkeletonKind } from "~/lib/skeleton-routes";
import { homeHref, panelHref } from "~/lib/urls";

import { PanelToaster } from "./panel-toaster";
import { PanelAlert, StatusBadge } from "./panel-ui";

/**
 * Marco del panel del dueño: navegación lateral en escritorio, colapsable en
 * móvil, banner de suspensión persistente y acciones de sesión/modo.
 *
 * La suspensión no bloquea el panel (PLAN §4.5 G): el dueño solo puede
 * reactivar cuando `suspendedBy = owner`; si suspendió el console se muestra el
 * motivo y no se ofrece reactivar.
 */
export interface PanelShellProps {
  store: PanelStoreSummary;
  user: { name: string; email: string };
  role: StoreRole;
  mode: ColorMode;
  siteId: string | null;
  children: ReactNode;
}

const NAV_ITEMS = [
  { to: "", label: "Dashboard", end: true },
  { to: "productos", label: "Productos" },
  { to: "categorias", label: "Categorías" },
  { to: "hero", label: "Hero" },
  { to: "enlaces", label: "Enlaces" },
  { to: "miembros", label: "Miembros" },
  { to: "settings", label: "Ajustes" },
] as const;

const NAV_ITEM_MODULE: Record<(typeof NAV_ITEMS)[number]["to"], PermissionModule> = {
  "": "dashboard",
  productos: "products",
  categorias: "categories",
  hero: "hero",
  enlaces: "links",
  miembros: "members",
  settings: "settings",
};

function navLinkClasses({ isActive }: { isActive: boolean }): string {
  return cn(
    "flex min-h-11 items-center rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
    isActive
      ? "bg-[var(--color-primary-subtle)] text-text"
      : "text-text-muted hover:bg-surface-2 hover:text-text",
  );
}

function NavList({
  role,
  siteId,
  onNavigate,
}: {
  role: StoreRole;
  siteId: string | null;
  onNavigate?: () => void;
}) {
  const visibleItems = NAV_ITEMS.filter((item) => canRead(role, NAV_ITEM_MODULE[item.to]));
  return (
    <ul className="flex flex-col gap-0.5">
      {visibleItems.map((item) => (
        <li key={item.to}>
          <NavLink
            to={panelHref(item.to, { siteId })}
            end={"end" in item ? item.end : undefined}
            className={navLinkClasses}
            onClick={onNavigate}
          >
            {item.label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

const sidebarActionClasses = cn(
  "flex min-h-11 w-full items-center rounded-[var(--radius-md)] px-3 text-sm font-medium",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
);

function SidebarSessionActions({
  siteId,
  onNavigate,
}: {
  siteId: string | null;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <Link
        to={homeHref({ siteId })}
        onClick={onNavigate}
        className={cn(sidebarActionClasses, "text-text-muted hover:bg-surface-2 hover:text-text")}
      >
        Ver tienda
      </Link>
      <Form method="post" action={panelHref("logout", { siteId })}>
        <Button
          type="submit"
          variant="ghost"
          className={cn(
            sidebarActionClasses,
            "h-auto justify-start text-text-muted hover:bg-surface-2 hover:text-text",
          )}
        >
          Cerrar sesión
        </Button>
      </Form>
    </div>
  );
}

export function PanelShell({ store, user, role, mode, siteId, children }: PanelShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const suspended = store.status === "suspended";
  const suspendedByAdmin = suspended && store.suspendedBy === "admin";
  const suspendedByOwner = suspended && store.suspendedBy === "owner";
  const canManageStatus = canWrite(role, "store_status");
  const canViewSettings = canRead(role, "settings");
  const { showPending } = useNavigationPendingView();

  return (
    <div className="min-h-screen bg-bg text-text">
      <a
        href="#panel-contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-primary"
      >
        Saltar al contenido
      </a>

      <div className="mx-auto flex w-full max-w-7xl flex-col lg:flex-row">
        <aside className="border-b-[length:var(--border-width)] border-border bg-surface lg:min-h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-3 px-4 py-3 lg:block lg:px-5 lg:py-5">
            <Link
              to={panelHref("", { siteId })}
              className="flex min-w-0 items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
            >
              {store.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt=""
                  width={36}
                  height={36}
                  className="size-9 shrink-0 rounded-full object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--color-primary-subtle)] font-heading text-sm font-semibold"
                >
                  {store.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-heading text-base font-semibold leading-tight">
                  {store.name}
                </span>
              </span>
            </Link>

            <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
              <DialogTrigger asChild>
                <button
                  type="button"
                  aria-label="Abrir menú del panel"
                  className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] lg:hidden"
                >
                  <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <line x1="4" y1="6" x2="20" y2="6" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <line x1="4" y1="18" x2="20" y2="18" />
                  </svg>
                  <span>Menú</span>
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>{store.name}</DialogTitle>
                  <DialogDescription>Navegación del panel de administración</DialogDescription>
                </DialogHeader>
                <div className="mt-2">
                  <NavList role={role} siteId={siteId} onNavigate={() => setMenuOpen(false)} />
                  <div className="mt-3 border-t border-border pt-3">
                    <SidebarSessionActions
                      siteId={siteId}
                      onNavigate={() => setMenuOpen(false)}
                    />
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <div className="hidden px-3 pb-5 lg:block">
            <NavList role={role} siteId={siteId} />
            <div className="mt-4 border-t border-border pt-4">
              <SidebarSessionActions siteId={siteId} />
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b-[length:var(--border-width)] border-border bg-bg/95 px-4 py-2.5 backdrop-blur sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <StatusBadge
                  tone={
                    store.status === "active"
                      ? "success"
                      : store.status === "suspended"
                        ? "danger"
                        : "warning"
                  }
                >
                  {store.status === "active"
                    ? "Activa"
                    : store.status === "suspended"
                      ? "Suspendida"
                      : "Pendiente"}
                </StatusBadge>
                <StatusBadge tone="neutral">{storeRoleLabel(role)}</StatusBadge>
                <span className="hidden truncate text-xs text-text-muted sm:inline">{user.email}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <ColorModeToggle mode={mode} action={panelHref("mode", { siteId })} />
              </div>
            </div>
          </header>

          <main
            id="panel-contenido"
            className="flex-1 px-4 py-5 sm:px-6 sm:py-7"
            aria-busy={showPending || undefined}
          >
            <div className="flex flex-col gap-4">
              {suspended ? (
                <PanelAlert
                  tone={suspendedByAdmin ? "danger" : "warning"}
                  title={
                    suspendedByAdmin
                      ? "Tu tienda está suspendida por el equipo de TuCatálogo"
                      : "Tu tienda está suspendida"
                  }
                  action={
                    suspendedByOwner && canManageStatus ? (
                      <Button asChild variant="secondary" size="sm">
                        <Link to={panelHref("settings", { siteId })}>Reactivar</Link>
                      </Button>
                    ) : null
                  }
                >
                  {suspendedByAdmin ? (
                    <>
                      <p>El catálogo público responde 404. Puedes seguir consultando el panel, pero no reactivar la tienda desde aquí.</p>
                      {store.suspendedReason ? (
                        <p className="mt-1">
                          Motivo indicado: <strong>{store.suspendedReason}</strong>
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p>
                      {canManageStatus
                        ? "El catálogo público responde 404. Reactívala desde Ajustes cuando quieras volver a publicar."
                        : "El catálogo público responde 404 mientras la tienda permanezca suspendida."}
                    </p>
                  )}
                </PanelAlert>
              ) : null}

              {store.status === "pending" ? (
                <PanelAlert tone="warning" title="Tienda pendiente">
                  <p>
                    {canViewSettings
                      ? "La tienda aún no está publicada. Revisa los datos en Ajustes."
                      : "La tienda aún no está publicada."}
                  </p>
                </PanelAlert>
              ) : null}

              <NavigationPendingContent resolveKind={resolveSkeletonKind}>
                {children}
              </NavigationPendingContent>
            </div>
          </main>
        </div>
      </div>
      <PanelToaster />
    </div>
  );
}
