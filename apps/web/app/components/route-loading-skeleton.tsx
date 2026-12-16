import { Skeleton } from "@tucatalogo/ui";

export type SkeletonKind =
  | "catalog"
  | "product"
  | "panel-list"
  | "panel-form"
  | "panel-dashboard"
  | "generic";

function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : "/";
}

/**
 * Elige la forma visual aproximada del skeleton de ruta (#32) a partir del
 * pathname destino. Normaliza la barra final; cualquier ruta no mapeada cae a
 * genérico.
 */
export function resolveSkeletonKind(pathname: string): SkeletonKind {
  const normalized = normalizePathname(pathname);

  if (normalized === "/catalogo") return "catalog";
  if (normalized.startsWith("/producto/") && normalized.length > "/producto/".length) {
    return "product";
  }

  if (normalized === "/panel-admin") return "panel-dashboard";
  if (normalized === "/panel-admin/productos") return "panel-list";
  if (normalized === "/panel-admin/productos/nuevo") return "panel-form";
  if (/^\/panel-admin\/productos\/[^/]+$/.test(normalized)) return "panel-form";
  if (
    normalized === "/panel-admin/categorias" ||
    normalized === "/panel-admin/hero" ||
    normalized === "/panel-admin/enlaces"
  ) {
    return "panel-list";
  }
  if (normalized === "/panel-admin/settings") return "panel-form";

  return "generic";
}

function CatalogSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6">
      <Skeleton className="h-9 w-44" />
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="hidden flex-col gap-3 lg:flex">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-4/5" />
          <Skeleton className="h-8 w-3/5" />
          <Skeleton className="mt-2 h-5 w-32" />
          <Skeleton className="h-11 w-full" />
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex gap-2 lg:hidden">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-24" />
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 lg:gap-6">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="flex flex-col gap-2">
                <Skeleton className="aspect-square w-full rounded-[var(--radius-md)]" />
                <Skeleton className="h-3.5 w-1/3" />
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-4 w-2/5" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProductSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-6 sm:px-6 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <Skeleton className="aspect-square w-full rounded-[var(--radius-lg)]" />
        <div className="flex gap-2">
          <Skeleton className="size-16" />
          <Skeleton className="size-16" />
          <Skeleton className="size-16" />
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-4/5" />
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="mt-2 h-11 w-44 rounded-[var(--radius-button,var(--radius-md))]" />
      </div>
    </div>
  );
}

function PanelListSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-11 w-32" />
      </div>
      <Skeleton className="h-11 w-full max-w-md" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="grid grid-cols-[1fr_96px_88px] items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-3"
          >
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PanelFormSkeleton() {
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-3/4" />
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-11 w-full" />
        </div>
      ))}
      <Skeleton className="h-11 w-36 rounded-[var(--radius-button,var(--radius-md))]" />
    </div>
  );
}

function PanelDashboardSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <Skeleton className="h-8 w-52" />
      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-28 w-full rounded-[var(--radius-lg)]" />
        <Skeleton className="h-28 w-full rounded-[var(--radius-lg)]" />
        <Skeleton className="h-28 w-full rounded-[var(--radius-lg)]" />
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  );
}

function GenericSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-40 w-full rounded-[var(--radius-lg)]" />
    </div>
  );
}

/**
 * Skeleton de ruta (#32): wrapper accesible único (`role=status` + `sr-only`)
 * y bloques `Skeleton` de `@tucatalogo/ui` (ya `aria-hidden`, tokens
 * semánticos y `motion-reduce:animate-none`).
 */
export function RouteLoadingSkeleton({ pathname }: { pathname: string }) {
  const kind = resolveSkeletonKind(pathname);

  return (
    <div role="status" aria-live="polite" data-skeleton-kind={kind}>
      <span className="sr-only">Cargando pantalla…</span>
      {kind === "catalog" ? (
        <CatalogSkeleton />
      ) : kind === "product" ? (
        <ProductSkeleton />
      ) : kind === "panel-list" ? (
        <PanelListSkeleton />
      ) : kind === "panel-form" ? (
        <PanelFormSkeleton />
      ) : kind === "panel-dashboard" ? (
        <PanelDashboardSkeleton />
      ) : (
        <GenericSkeleton />
      )}
    </div>
  );
}
