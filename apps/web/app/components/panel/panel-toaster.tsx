import { useEffect, useState, type CSSProperties } from "react";
import { Toaster } from "sonner";

/** Por encima de overlays `z-50` (Dialog) y de `NavigationProgress` `z-[60]`. */
export const PANEL_TOASTER_Z_INDEX = 70;

const toasterStyle = {
  zIndex: PANEL_TOASTER_Z_INDEX,
  pointerEvents: "auto",
  "--normal-bg": "var(--color-surface)",
  "--normal-text": "var(--color-text)",
  "--normal-border": "var(--color-border)",
  "--border-radius": "var(--radius-md)",
  "--success-bg": "var(--color-surface)",
  "--success-border": "var(--color-success)",
  "--success-text": "var(--color-text)",
  "--error-bg": "var(--color-surface)",
  "--error-border": "var(--color-danger)",
  "--error-text": "var(--color-text)",
} as CSSProperties;

/**
 * Único Toaster de Sonner para el panel (#101). SSR-safe: el patrón del repo
 * es estado inicial `false` + `useEffect` (sin APIs de navegador en render),
 * así el HTML sin JS y la primera pasada de hidratación no cambian.
 * Los tokens del panel viven en `<html data-surface="panel-admin">` y se
 * heredan por el DOM; Sonner ya respeta `prefers-reduced-motion` y app.css lo
 * refuerza con `transition/animation: none`.
 */
export function PanelToaster() {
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
      containerAriaLabel="Notificaciones del panel"
      customAriaLabel="Notificaciones del panel"
      className="pointer-events-auto z-[70]"
      style={toasterStyle}
      toastOptions={{
        className:
          "font-body text-sm text-text motion-reduce:transition-none motion-reduce:animate-none",
        closeButtonAriaLabel: "Cerrar notificación",
        classNames: {
          toast:
            "rounded-[var(--radius-md)] border-[length:var(--border-width)] font-body text-sm text-text shadow-[var(--shadow-lg)] motion-reduce:transition-none motion-reduce:animate-none",
          success: "border-[var(--color-success)]",
          error: "border-[var(--color-danger)]",
          title: "text-text",
          description: "text-text-muted",
          closeButton: "text-text",
        },
      }}
    />
  );
}
