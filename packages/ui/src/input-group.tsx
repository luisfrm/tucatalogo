import { cva } from "class-variance-authority";
import { forwardRef, type HTMLAttributes } from "react";

import { cn } from "./cn";

/**
 * `[input][button]` group with an accessible focus-within border outline: shares
 * `--radius-input` on opposite ends and uniform control height.
 */
export const inputGroupVariants = cva(
  [
    "flex w-full items-stretch",
    "rounded-[var(--radius-input)]",
    "focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-[var(--color-primary)]",
    "has-[[aria-invalid=true]]:focus-within:outline-[var(--color-danger)]",
    "[&_input]:rounded-l-[var(--radius-input)] [&_input]:rounded-r-none",
    "[&_input]:focus-visible:border-[length:var(--border-width)] [&_input]:focus-visible:border-[var(--color-border-strong)]",
    "[&_button]:rounded-l-none [&_button]:rounded-r-[var(--radius-input)]",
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
