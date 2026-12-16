import { Skeleton } from "./skeleton";

export type SkeletonKind =
  | "catalog"
  | "product"
  | "panel-list"
  | "panel-form"
  | "panel-dashboard"
  | "generic";

export interface SkeletonRouteRule {
  kind: Exclude<SkeletonKind, "generic">;
  match: (normalizedPathname: string) => boolean;
}

export type SkeletonKindResolver = (pathname: string) => SkeletonKind;

export function normalizeSkeletonPathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : "/";
}

/**
 * Crea el mapper de rutas de una app sin que `packages/ui` conozca sus rutas:
 * cada app declara sus reglas (`match` recibe el pathname normalizado sin barra
 * final) y cualquier ruta no mapeada cae a `generic`.
 */
export function createSkeletonKindResolver(
  rules: readonly SkeletonRouteRule[],
): SkeletonKindResolver {
  return (pathname: string) => {
    const normalized = normalizeSkeletonPathname(pathname);
    for (const rule of rules) {
      if (rule.match(normalized)) return rule.kind;
    }
    return "generic";
  };
}

export function resolveSkeletonKind(
  pathname: string,
  rules: readonly SkeletonRouteRule[] = [],
): SkeletonKind {
  return createSkeletonKindResolver(rules)(pathname);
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

export interface RouteLoadingSkeletonProps {
  pathname?: string;
  kind?: SkeletonKind;
  resolveKind?: SkeletonKindResolver;
}

/**
 * Skeleton de ruta: wrapper accesible único (`role=status` + `sr-only`) y
 * bloques `Skeleton` de `@tucatalogo/ui` (ya `aria-hidden`, tokens semánticos
 * y `motion-reduce:animate-none`). El mapper de rutas es de cada app o cae a
 * `generic`.
 */
export function RouteLoadingSkeleton({
  pathname = "/",
  kind,
  resolveKind,
}: RouteLoadingSkeletonProps) {
  const resolvedKind =
    kind ?? (resolveKind ? resolveKind(pathname) : resolveSkeletonKind(pathname));

  return (
    <div role="status" aria-live="polite" data-skeleton-kind={resolvedKind}>
      <span className="sr-only">Cargando pantalla…</span>
      {resolvedKind === "catalog" ? (
        <CatalogSkeleton />
      ) : resolvedKind === "product" ? (
        <ProductSkeleton />
      ) : resolvedKind === "panel-list" ? (
        <PanelListSkeleton />
      ) : resolvedKind === "panel-form" ? (
        <PanelFormSkeleton />
      ) : resolvedKind === "panel-dashboard" ? (
        <PanelDashboardSkeleton />
      ) : (
        <GenericSkeleton />
      )}
    </div>
  );
}
