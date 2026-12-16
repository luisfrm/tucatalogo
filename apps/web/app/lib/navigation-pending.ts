import { useEffect, useState } from "react";
import { useLocation, useNavigation } from "react-router";

/** Anti-flicker: una navegación que resuelve en menos de 120 ms no pinta pending. */
export const DEFAULT_NAVIGATION_DELAY_MS = 120;

export interface NavigationFlagsInput {
  state: string;
  targetPathname?: string | null;
  formMethod?: string | null;
  currentPathname?: string;
  delayElapsed?: boolean;
}

export interface NavigationFlags {
  isNavigating: boolean;
  isRouteChange: boolean;
  targetPathname: string | null;
  showPending: boolean;
}

/**
 * Decide si una navegación merece feedback (#32).
 *
 * - `submitting` y el POST same-route (revalidación) no disparan barra/skeleton:
 *   el feedback lo da el `Button loading`/`PanelToast`.
 * - GET (o Link/useNavigate sin formMethod) cross-route y same-route sí.
 * - POST que redirige a otra ruta también (isRouteChange).
 * - `showPending` solo se enciende cuando `isNavigating` y el delay venció;
 *   `targetPathname` solo es válido si se está navegando.
 */
export function resolveNavigationFlags({
  state,
  targetPathname = null,
  formMethod = null,
  currentPathname = "",
  delayElapsed = false,
}: NavigationFlagsInput): NavigationFlags {
  const isRouteChange =
    state === "loading" && targetPathname !== null && targetPathname !== currentPathname;
  const isNavigating =
    state === "loading" &&
    (!formMethod || formMethod.toLowerCase() === "get" || isRouteChange);

  return {
    isNavigating,
    isRouteChange: isNavigating && isRouteChange,
    targetPathname: isNavigating ? targetPathname : null,
    showPending: isNavigating && delayElapsed,
  };
}

/**
 * Programa la visibilidad del pending con anti-flicker. Se separa del hook para
 * probar el timer con fake timers sin DOM. Un delay <= 0 muestra al instante.
 */
export function scheduleNavigationPending(
  isNavigating: boolean,
  delayMs: number,
  onVisibleChange: (visible: boolean) => void,
): () => void {
  if (!isNavigating) {
    onVisibleChange(false);
    return () => {};
  }
  if (delayMs <= 0) {
    onVisibleChange(true);
    return () => {};
  }

  onVisibleChange(false);
  const timer = setTimeout(() => onVisibleChange(true), delayMs);
  return () => clearTimeout(timer);
}

/**
 * Hook compartido por `root` Layout, `NavigationProgress` y los shells (#32).
 * SSR-safe: estado inicial `false` y `useEffect`, sin `window`/`matchMedia`.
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
