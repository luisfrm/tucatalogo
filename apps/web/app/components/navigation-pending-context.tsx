import { createContext, useContext, type ReactNode } from "react";

import type { NavigationFlags } from "~/lib/navigation-pending";

const NavigationPendingContext = createContext<NavigationFlags | null>(null);

/**
 * Comparte el estado de navegación calculado una sola vez en el Layout de
 * `root` (#32): barra, `StorefrontShell` y `PanelShell` usan el mismo timer
 * anti-flicker. En tests o render aislado sin provider los shells quedan idle.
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
