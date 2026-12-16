import type { ReactNode } from "react";

import { cn } from "./cn";
import { useNavigationPendingView } from "./navigation-pending";
import {
  RouteLoadingSkeleton,
  type SkeletonKindResolver,
} from "./route-loading-skeleton";

export interface NavigationPendingContentProps {
  resolveKind?: SkeletonKindResolver;
  className?: string;
  children: ReactNode;
}

/**
 * Contenido de un shell con loading de navegación: en cross-route muestra el
 * skeleton del destino y oculta el contenido saliente (`hidden` + `aria-hidden`)
 * manteniendo el chrome del shell; en same-route atenúa el contenido sin
 * skeleton y respeta `prefers-reduced-motion`. Idle (o tras ErrorBoundary) no
 * envuelve ni marca nada.
 */
export function NavigationPendingContent({
  resolveKind,
  className,
  children,
}: NavigationPendingContentProps) {
  const { showPending, showRouteSkeleton, targetPathname } = useNavigationPendingView();

  return (
    <>
      {showRouteSkeleton && targetPathname ? (
        <RouteLoadingSkeleton pathname={targetPathname} resolveKind={resolveKind} />
      ) : null}
      <div
        hidden={showRouteSkeleton || undefined}
        aria-hidden={showRouteSkeleton || undefined}
        className={cn(
          "transition-opacity duration-150 motion-reduce:transition-none",
          showPending && !showRouteSkeleton ? "opacity-60" : "opacity-100",
          className,
        )}
      >
        {children}
      </div>
    </>
  );
}
