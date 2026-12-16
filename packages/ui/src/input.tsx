import { cva, type VariantProps } from "class-variance-authority";
import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

import { cn } from "./cn";

/**
 * Input con tokens semánticos y estados completos:
 * reposo, hover, foco (`--color-ring`), inválido (`--color-danger`) y
 * deshabilitado. 44px de alto mínimo en móvil y 16px de tipografía para evitar
 * el auto-zoom de iOS.
 *
 * `variant="search"` usa `--radius-search` (buscador del navbar y Filtros);
 * el resto y los grupos `[input][button]` usan `--radius-input`.
 */
export const inputVariants = cva(
  [
    "block w-full",
    "border-[length:var(--border-width)]",
    "bg-[var(--color-surface)] text-[var(--color-text)]",
    "placeholder:text-[var(--color-text-muted)]",
    "transition-[border-color,box-shadow] duration-150 ease-out",
    "hover:border-[var(--color-text-muted)]",
    "focus-visible:outline-none focus-visible:ring-2",
    "disabled:cursor-not-allowed disabled:bg-[var(--color-surface-2)] disabled:opacity-60",
    "aria-[invalid=true]:border-[var(--color-danger)]",
    "aria-[invalid=true]:focus-visible:border-[var(--color-danger)]",
    "aria-[invalid=true]:focus-visible:ring-[var(--color-danger)]",
  ].join(" "),
  {
    variants: {
      // Radio y borde van juntos por variante para que el output crudo no
      // mezcle utilidades en conflicto (p. ej. `subtle` no arrastra border-strong).
      variant: {
        default:
          "rounded-[var(--radius-input,var(--radius-md))] border-[var(--color-border-strong)]",
        search:
          "rounded-[var(--radius-search,var(--radius-md))] border-[var(--color-border-strong)]",
        subtle:
          "rounded-[var(--radius-input,var(--radius-md))] border-[var(--color-border)]",
      },
      size: {
        // 16px en móvil: iOS hace zoom al enfocar un control con `font-size`
        // menor de 16px. Desde 640px vuelve a la escala de escritorio.
        sm: "h-11 px-3 text-base sm:h-9 sm:text-sm",
        md: "h-11 px-3 text-base sm:h-10 sm:text-sm",
        lg: "h-12 px-4 text-base",
      },
      state: {
        default:
          "focus-visible:border-[var(--color-ring)] focus-visible:ring-[var(--color-ring)]",
        invalid:
          "focus-visible:border-[var(--color-danger)] focus-visible:ring-[var(--color-danger)]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
      state: "default",
    },
  },
);

export const inputWrapperVariants = cva("flex w-full flex-col gap-1.5");

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size">,
    VariantProps<typeof inputVariants> {
  /** Marca el campo como inválido (`aria-invalid` + estilos de error). */
  invalid?: boolean;
  /** Etiqueta visible asociada al input por `htmlFor`/`id`. */
  label?: ReactNode;
  /** Texto de ayuda; se asocia con `aria-describedby`. */
  hint?: ReactNode;
  /** Error accesible (`role="alert"`); implica `aria-invalid`. */
  error?: ReactNode;
  /** Icono a la izquierda del input (SVG/ReactNode). */
  leftIcon?: ReactNode;
  /** Elemento a la derecha dentro del campo (botón, unidad, etc.). */
  rightElement?: ReactNode;
  /** Clases del wrapper (label + campo + hint/error); `className` va al input. */
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    className,
    wrapperClassName,
    invalid = false,
    label,
    hint,
    error,
    leftIcon,
    rightElement,
    variant,
    size,
    state,
    id,
    "aria-describedby": ariaDescribedBy,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const hasFieldChrome = Boolean(
    label || hint || error || leftIcon || rightElement || wrapperClassName,
  );
  const inputId = id ?? (hasFieldChrome ? generatedId : undefined);
  const describedBase = inputId ?? generatedId;
  const isInvalid = invalid || state === "invalid" || Boolean(error);
  const describedBy = [
    ariaDescribedBy,
    hint ? `${describedBase}-hint` : null,
    error ? `${describedBase}-error` : null,
  ]
    .filter(Boolean)
    .join(" ");

  const input = (
    <input
      ref={ref}
      aria-invalid={isInvalid || undefined}
      id={inputId}
      aria-describedby={describedBy || undefined}
      className={cn(
        inputVariants({ variant, size, state: isInvalid ? "invalid" : state }),
        leftIcon ? "pl-9" : null,
        rightElement ? "pr-10" : null,
        className,
      )}
      {...props}
    />
  );

  if (!hasFieldChrome) {
    return input;
  }

  return (
    <div className={cn(inputWrapperVariants(), wrapperClassName)}>
      {label ? (
        <label htmlFor={inputId} className="text-sm font-medium text-[var(--color-text)]">
          {label}
        </label>
      ) : null}
      <div className="relative flex w-full items-center">
        {leftIcon ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 flex items-center text-[var(--color-text-muted)]"
          >
            {leftIcon}
          </span>
        ) : null}
        {input}
        {rightElement ? (
          <span className="absolute right-1.5 flex items-center">{rightElement}</span>
        ) : null}
      </div>
      {hint ? (
        <p id={`${describedBase}-hint`} className="text-xs text-[var(--color-text-muted)]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={`${describedBase}-error`}
          role="alert"
          className="text-xs font-medium text-[var(--color-danger)]"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
});

Input.displayName = "Input";
