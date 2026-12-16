import { cn } from "@tucatalogo/ui";

import { useNavigationPending } from "~/lib/navigation-pending";

import { useNavigationPendingState } from "./navigation-pending-context";

export interface NavigationProgressProps {
  /**
   * Modo controlado: permite compartir el timer anti-flicker del Layout de
   * `root` con el skeleton de los shells. Si se omite, usa el hook propio.
   */
  showPending?: boolean;
}

function NavigationProgressBar({ showPending }: { showPending: boolean }) {
  return (
    <div
      role="progressbar"
      aria-label="Cargando página"
      aria-hidden={!showPending || undefined}
      data-state={showPending ? "loading" : "idle"}
      className={cn(
        "pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 transition-opacity duration-150 motion-reduce:transition-none",
        showPending ? "opacity-100" : "opacity-0",
      )}
    >
      <div className="absolute inset-0 overflow-hidden bg-primary/20">
        <div className="h-full w-1/3 bg-primary animate-[navigation-progress-shimmer_1.2s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function UncontrolledNavigationProgress() {
  const shared = useNavigationPendingState();
  if (shared) {
    return <NavigationProgressBar showPending={shared.showPending} />;
  }
  return <OwnNavigationProgress />;
}

function OwnNavigationProgress() {
  const { showPending } = useNavigationPending();
  return <NavigationProgressBar showPending={showPending} />;
}

/**
 * Barra superior de navegación (#32): `z-[60]` por encima de los overlays
 * (`z-50`), `role=progressbar` sin `aria-live` (el anuncio único lo da el
 * `RouteLoadingSkeleton` con `role=status`), shimmer por tokens semánticos y
 * estado estático con `prefers-reduced-motion`.
 */
export function NavigationProgress(props: NavigationProgressProps) {
  const { showPending } = props ?? {};
  if (showPending !== undefined) {
    return <NavigationProgressBar showPending={showPending} />;
  }
  return <UncontrolledNavigationProgress />;
}
