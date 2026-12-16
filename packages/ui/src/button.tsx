import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";

import { cn } from "./cn";

/**
 * Variantes con tokens semánticos (PLAN §10.2 / §10.8). Ninguna variante usa
 * un hex: el tema las reescribe vía CSS variables.
 *
 * Accesibilidad:
 * - 44px de alto mínimo en móvil (`h-11`) y densidad reducida desde `sm`.
 * - Foco visible con `--color-ring` (3:1 sobre el fondo en los 5 temas).
 * - Hover, active y disabled explícitos; `cursor-pointer` en lo clicable.
 * - `size="icon"` exige siempre un `aria-label` en el consumidor.
 * - `loading` fuerza `disabled`, marca `aria-busy` y muestra un spinner como
 *   right icon: conserva el texto, el `leftIcon` y las dimensiones del botón
 *   (spinner `absolute` en el padding derecho del botón, o centrado en
 *   `size="icon"`; si había `rightIcon`, el spinner ocupa su slot).
 * - `rounded` resuelve el radio por tokens (`--radius-button` por defecto,
 *   `full` solo para pill); nunca hay radios literales.
 */
export const buttonVariants = cva(
  [
    "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap",
    "font-body font-medium select-none",
    "border-[length:var(--border-width)] border-transparent",
    "transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.98]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]",
    "focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]",
    "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60",
  ].join(" "),
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--color-primary)] text-[var(--color-on-primary)] hover:bg-[var(--color-primary-hover)] active:bg-[var(--color-primary-hover)]",
        secondary:
          "border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-2)] active:bg-[var(--color-surface-2)]",
        subtle:
          "bg-[var(--color-primary-subtle)] text-[var(--color-primary)] hover:bg-[var(--color-surface-2)] active:bg-[var(--color-surface-2)]",
        ghost:
          "bg-transparent text-[var(--color-text)] hover:bg-[var(--color-surface-2)] active:bg-[var(--color-surface-2)]",
        danger:
          "bg-[var(--color-danger)] text-[var(--color-text-inverse)] hover:opacity-90 active:opacity-95",
        whatsapp:
          "bg-[var(--color-whatsapp)] text-[var(--color-on-whatsapp)] hover:opacity-90 active:opacity-95",
        link: "border-transparent bg-transparent text-[var(--color-primary)] underline underline-offset-4 hover:text-[var(--color-primary-hover)]",
      },
      size: {
        sm: "h-11 px-3 text-sm sm:h-9",
        md: "h-11 px-4 text-sm sm:h-10",
        lg: "h-12 px-6 text-base",
        icon: "size-11 p-0 sm:size-10",
      },
      rounded: {
        default: "rounded-[var(--radius-button,var(--radius-md))]",
        full: "rounded-full",
        md: "rounded-[var(--radius-md)]",
        lg: "rounded-[var(--radius-lg)]",
      },
      fullWidth: {
        true: "w-full",
        false: "",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
      rounded: "default",
      fullWidth: false,
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /**
   * Renderiza el hijo (p. ej. un `<Link>`) como elemento interactivo. Con
   * `asChild` se delega en el hijo: `leftIcon`/`rightIcon` y el spinner de
   * `loading` no se renderizan y `loading`/`disabled` se comunican con
   * `aria-busy`/`aria-disabled` (nunca con el atributo nativo `disabled`, que
   * no aplica a enlaces).
   */
  asChild?: boolean;
  /** Icono a la izquierda del texto (SVG/ReactNode, sin dependencias de iconos). */
  leftIcon?: ReactNode;
  /** Icono a la derecha del texto. */
  rightIcon?: ReactNode;
  /** Estado de carga: deshabilita el botón, marca `aria-busy` y muestra spinner. */
  loading?: boolean;
}

type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

/**
 * El spinner se pinta `absolute` dentro del padding horizontal existente del
 * botón (no se añade padding ni gap, así no cambia el ancho ni se mueve el
 * texto). Cada tamaño tiene su hueco exacto sin tapar el label; en `icon`
 * (`p-0`) se centra sobre el contenido porque no hay padding lateral.
 */
const SPINNER_POSITION: Record<ButtonSize, string> = {
  sm: "right-0.5 size-2.5",
  md: "right-1 size-3",
  lg: "right-2 size-4",
  icon: "inset-0 m-auto size-4",
};

function SpinnerIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className={cn("shrink-0 animate-spin motion-reduce:animate-none", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant,
    size,
    rounded,
    fullWidth,
    asChild = false,
    leftIcon,
    rightIcon,
    loading = false,
    type,
    disabled,
    children,
    ...props
  },
  ref,
) {
  const spinnerAsOverlay = loading && !rightIcon;
  const classes = cn(
    buttonVariants({ variant, size, rounded, fullWidth }),
    spinnerAsOverlay && "relative",
    className,
  );
  const isDisabled = disabled || loading;

  if (asChild) {
    const slotProps: ComponentPropsWithoutRef<typeof Slot> = {
      ...(props as ComponentPropsWithoutRef<typeof Slot>),
      className: classes,
      "aria-busy": loading || undefined,
      "aria-disabled": isDisabled || undefined,
    };
    return (
      <Slot ref={ref} {...slotProps}>
        {children}
      </Slot>
    );
  }

  return (
    <button
      ref={ref}
      className={classes}
      type={type ?? "button"}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      {...props}
    >
      {leftIcon}
      {children}
      {loading ? (
        rightIcon ? (
          <SpinnerIcon className="size-4" />
        ) : (
          <SpinnerIcon
            className={cn("pointer-events-none absolute", SPINNER_POSITION[size ?? "md"])}
          />
        )
      ) : (
        rightIcon
      )}
    </button>
  );
});

Button.displayName = "Button";
