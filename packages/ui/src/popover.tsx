import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { ReactNode } from "react";

import { cn } from "./cn";

/**
 * Popover accesible (Radix) con un único componente parametrizado: el trigger
 * es un botón interno y el contenido se renderiza en portal con tokens
 * semánticos. Radix gestiona `aria-expanded`, `aria-haspopup="dialog"`,
 * foco inicial, `Escape` y devolución del foco al trigger.
 */
export interface PopoverProps {
  /** Contenido visible del botón que abre el popover. */
  trigger: ReactNode;
  triggerClassName?: string;
  triggerAriaLabel?: string;
  /** Nombre accesible del diálogo (`aria-label`). */
  contentLabel: string;
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  /** Modal atrapa el foco y oculta el resto del documento a lectores de pantalla. */
  modal?: boolean;
  /**
   * Por defecto no modal: el trigger sigue en el árbol de accesibilidad con
   * `aria-expanded`, el popover recibe el foco al abrir y `Escape` lo cierra
   * devolviendo el foco al trigger.
   */
}

export function Popover({
  trigger,
  triggerClassName,
  triggerAriaLabel,
  contentLabel,
  children,
  open,
  defaultOpen,
  onOpenChange,
  className,
  side = "bottom",
  align = "end",
  sideOffset = 8,
  modal = false,
}: PopoverProps) {
  return (
    <PopoverPrimitive.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      modal={modal}
    >
      <PopoverPrimitive.Trigger asChild>
        <button type="button" aria-label={triggerAriaLabel} className={triggerClassName}>
          {trigger}
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          aria-label={contentLabel}
          side={side}
          align={align}
          sideOffset={sideOffset}
          className={cn(
            "z-50 w-[min(92vw,20rem)] rounded-[var(--radius-card,var(--radius-md))]",
            "border-[length:var(--border-width)] border-[var(--color-border)]",
            "bg-[var(--color-surface)] p-4 text-[var(--color-text)] shadow-[var(--shadow-lg)]",
            "focus-visible:outline-none",
            className,
          )}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
