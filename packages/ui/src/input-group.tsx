import { cva } from "class-variance-authority";
import { forwardRef, type HTMLAttributes } from "react";

import { cn } from "./cn";

/**
 * Grupo `[input][button]` con un solo wrapper accesible: comparte radio
 * `--radius-input` (8px en Rosé) en extremos opuestos, altura y un anillo de
 * foco `focus-within` en el contenedor para no duplicar estilos entre piezas.
 */
export const inputGroupVariants = cva(
  [
    "flex w-full items-stretch",
    "rounded-[var(--radius-input,var(--radius-md))]",
    "focus-within:ring-2 focus-within:ring-[var(--color-ring)]",
    "focus-within:ring-offset-2 focus-within:ring-offset-[var(--color-bg)]",
    "[&_input]:rounded-l-[var(--radius-input,var(--radius-md))] [&_input]:rounded-r-none",
    "[&_input]:focus-visible:ring-0 [&_input]:focus-visible:ring-offset-0",
    "[&_button]:rounded-l-none [&_button]:rounded-r-[var(--radius-input,var(--radius-md))]",
    "[&_button]:focus-visible:ring-0 [&_button]:focus-visible:ring-offset-0",
    "[&_input]:h-11 [&_button]:h-11 sm:[&_input]:h-10 sm:[&_button]:h-10",
  ].join(" "),
);

export interface InputGroupProps extends HTMLAttributes<HTMLDivElement> {
  /** Rol accesible del grupo (por defecto `group`). */
  role?: string;
}

export const InputGroup = forwardRef<HTMLDivElement, InputGroupProps>(function InputGroup(
  { className, role = "group", ...props },
  ref,
) {
  return (
    <div ref={ref} role={role} className={cn(inputGroupVariants(), className)} {...props} />
  );
});

InputGroup.displayName = "InputGroup";
