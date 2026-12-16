import { NavigationPendingContent, useNavigationPendingView } from "@tucatalogo/ui";
import type { ReactNode } from "react";

import { resolveSkeletonKind } from "~/lib/skeleton-routes";

/**
 * `main` de las páginas de `commercial` con el loading de navegación
 * compartido: skeleton del destino y contenido oculto en cross-route,
 * atenuación y `aria-busy` en same-route. La barra vive en el Layout de root.
 */
export function PendingMain({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const { showPending } = useNavigationPendingView();

  return (
    <main id={id} className={className} aria-busy={showPending || undefined}>
      <NavigationPendingContent resolveKind={resolveSkeletonKind}>
        {children}
      </NavigationPendingContent>
    </main>
  );
}
