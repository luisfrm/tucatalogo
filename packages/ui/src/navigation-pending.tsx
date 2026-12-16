import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigation } from "react-router";

import {
  DEFAULT_NAVIGATION_DELAY_MS,
  resolveNavigationFlags,
  scheduleNavigationPending,
  type NavigationFlags,
} from "@tucatalogo/shared";

export {
  DEFAULT_NAVIGATION_DELAY_MS,
  resolveNavigationFlags,
  scheduleNavigationPending,
};
export type { NavigationFlags };

export interface NavigationPendingView {
  showPending: boolean;
  showRouteSkeleton: boolean;
  targetPathname: string | null;
}

const NavigationPendingContext = createContext<NavigationFlags | null>(null);

/**
 * Deriva lo que pintan los shells a partir del estado de navegación compartido:
 * el skeleton solo aparece en cross-route cuando el anti-flicker ya venció.
 */
export function resolveNavigationPendingView(
  pending: NavigationFlags | null,
): NavigationPendingView {
  const showPending = pending?.showPending ?? false;
  const targetPathname = pending?.targetPathname ?? null;
  const showRouteSkeleton = showPending && Boolean(pending?.isRouteChange && targetPathname);
  return { showPending, showRouteSkeleton, targetPathname };
}

/**
 * Hook compartido por el Layout de `root`, `NavigationProgress` y los shells.
 * SSR-safe: estado inicial `false` y `useEffect`, sin APIs de navegador.
 * El timer depende solo de `isNavigating`/`delayMs`; cambiar de destino a mitad
 * no lo reinicia. `useFetcher` no mueve `useNavigation` y no lo dispara.
 */
export function useNavigationPending(
  delayMs: number = DEFAULT_NAVIGATION_DELAY_MS,
): NavigationFlags {
  const navigation = useNavigation();
  const location = useLocation();
  const [delayElapsed, setDelayElapsed] = useState(false);

  const flags = resolveNavigationFlags({
    state: navigation.state,
    targetPathname: navigation.location?.pathname ?? null,
    formMethod: navigation.formMethod,
    currentPathname: location.pathname,
  });

  useEffect(() => {
    return scheduleNavigationPending(flags.isNavigating, delayMs, setDelayElapsed);
  }, [flags.isNavigating, delayMs]);

  return {
    ...flags,
    showPending: flags.isNavigating && (delayMs <= 0 || delayElapsed),
  };
}

/**
 * Comparte el estado de navegación calculado una sola vez en el Layout de
 * `root`: barra y shells usan el mismo timer anti-flicker. En tests o render
 * aislado sin provider los shells quedan idle.
 */
export function NavigationPendingProvider({
  value,
  children,
}: {
  value: NavigationFlags;
  children: ReactNode;
}) {
  return (
    <NavigationPendingContext.Provider value={value}>
      {children}
    </NavigationPendingContext.Provider>
  );
}

export function useNavigationPendingState(): NavigationFlags | null {
  return useContext(NavigationPendingContext);
}

export function useNavigationPendingView(): NavigationPendingView {
  return resolveNavigationPendingView(useNavigationPendingState());
}
