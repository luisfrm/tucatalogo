import { useState } from "react";

import { cn } from "./cn";
import { Input, type InputProps } from "./input";

export interface PasswordInputProps
  extends Omit<
    InputProps,
    | "type"
    | "label"
    | "hint"
    | "error"
    | "leftIcon"
    | "rightElement"
    | "wrapperClassName"
  > {
  /** Optional controlled visibility state. */
  visible?: boolean;
  /** Callback fired when visibility changes via the eye toggle button. */
  onVisibleChange?: (visible: boolean) => void;
}

/**
 * Password input with an accessible eye/eye-off visibility toggle button.
 */
export function PasswordInput({
  className,
  disabled,
  visible: controlledVisible,
  onVisibleChange,
  ...props
}: PasswordInputProps) {
  const [uncontrolledVisible, setUncontrolledVisible] = useState(false);
  const isControlled = controlledVisible !== undefined;
  const isVisible = isControlled ? controlledVisible : uncontrolledVisible;

  function toggleVisibility() {
    const next = !isVisible;
    if (!isControlled) {
      setUncontrolledVisible(next);
    }
    onVisibleChange?.(next);
  }

  return (
    <div className="relative w-full">
      <Input
        type={isVisible ? "text" : "password"}
        disabled={disabled}
        className={cn("pr-11", className)}
        {...props}
      />
      <button
        type="button"
        onClick={toggleVisibility}
        disabled={disabled}
        aria-label={isVisible ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-pressed={isVisible}
        className={cn(
          "absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border-2 border-transparent text-[var(--color-text-muted)] transition-colors",
          "hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]",
          "focus-visible:border-[var(--color-primary)] focus-visible:outline-none",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        {isVisible ? (
          <svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            focusable="false"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
            <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
            <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
            <path d="m2 2 20 20" />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            focusable="false"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}
