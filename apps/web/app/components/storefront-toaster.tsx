import { useEffect, useState, type CSSProperties } from "react";
import { Toaster } from "sonner";

/** Por encima del FAB (`z-40`), la hoja (`Dialog` `z-50`) y `NavigationProgress` `z-[60]`. */
export const STOREFRONT_TOASTER_Z_INDEX = 70;

const toasterStyle = {
  zIndex: STOREFRONT_TOASTER_Z_INDEX,
  pointerEvents: "auto",
  "--normal-bg": "var(--color-surface)",
  "--normal-text": "var(--color-text)",
  "--normal-border": "var(--color-border)",
  "--border-radius": "var(--radius-card)",
  "--success-bg": "var(--color-surface)",
  "--success-border": "var(--color-success)",
  "--success-text": "var(--color-text)",
} as CSSProperties;

/**
 * Toaster de Sonner del storefront: avisa «Producto agregado al
 * carrito.» al agregar desde la card o la ficha. Se monta solo en `root.tsx`
 * en la rama storefront con tienda (también en `/`); `/panel-admin` tiene su
 * propio toaster en el marco del panel. SSR-safe como el del panel: estado inicial `false` +
 * `useEffect`, sin APIs de navegador en render ni markup en el HTML del
 * servidor. Los tokens del tema de la tienda se heredan del `<html>`.
 */
export function StorefrontToaster() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  return (
    <Toaster
      position="top-right"
      visibleToasts={1}
      richColors
      containerAriaLabel="Notificaciones"
      customAriaLabel="Notificaciones"
      className="pointer-events-auto z-[70]"
      style={toasterStyle}
      toastOptions={{
        className:
          "font-body text-sm text-text motion-reduce:transition-none motion-reduce:animate-none",
        closeButtonAriaLabel: "Cerrar notificación",
        classNames: {
          toast:
            "rounded-[var(--radius-card)] border-[length:var(--border-width)] font-body text-sm text-text motion-reduce:transition-none motion-reduce:animate-none",
          success: "border-[var(--color-success)]",
          title: "text-text",
          description: "text-text-muted",
          closeButton: "text-text",
        },
      }}
    />
  );
}
