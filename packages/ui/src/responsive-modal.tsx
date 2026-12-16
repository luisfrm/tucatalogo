import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react";

import { cn } from "./cn";
import { isActiveDragPointer } from "./responsive-modal-drag";

/**
 * Modal responsive sobre `@radix-ui/react-dialog`:
 * - Móvil (<1024px): bottom sheet de ancho completo anclado abajo, con handle
 *   de arrastre y drag-to-close (umbral ~120px, snap-back si no se supera).
 * - Escritorio (≥1024px): diálogo centrado con `desktopMaxWidth`.
 *
 * La variante se resuelve con CSS (`lg:`), sin `window` en el render inicial
 * (SSR-safe). Radix gestiona foco atrapado, `Escape` y devolución del foco al
 * trigger; el contenido declara `aria-modal="true"` y su título accesible con
 * `DialogTitle` (o `aria-label` si no se pasa `title`).
 */
const DESKTOP_MAX_WIDTHS = {
  "max-w-sm": "lg:max-w-sm",
  "max-w-md": "lg:max-w-md",
  "max-w-lg": "lg:max-w-lg",
  "max-w-xl": "lg:max-w-xl",
  "max-w-2xl": "lg:max-w-2xl",
  "max-w-3xl": "lg:max-w-3xl",
  "max-w-4xl": "lg:max-w-4xl",
  "max-w-full": "lg:max-w-full",
} as const;

export type ResponsiveModalDesktopMaxWidth = keyof typeof DESKTOP_MAX_WIDTHS;

export interface ResponsiveModalProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

interface ResponsiveModalContextValue {
  open: boolean;
  close: () => void;
}

const ResponsiveModalContext = createContext<ResponsiveModalContextValue>({
  open: false,
  close: () => {},
});

export function ResponsiveModal({
  open,
  defaultOpen = false,
  onOpenChange,
  children,
}: ResponsiveModalProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const resolvedOpen = isControlled ? open : uncontrolledOpen;

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const close = useCallback(() => handleOpenChange(false), [handleOpenChange]);

  const value = useMemo<ResponsiveModalContextValue>(
    () => ({ open: resolvedOpen, close }),
    [resolvedOpen, close],
  );

  return (
    <DialogPrimitive.Root open={resolvedOpen} onOpenChange={handleOpenChange}>
      <ResponsiveModalContext.Provider value={value}>
        {children}
      </ResponsiveModalContext.Provider>
    </DialogPrimitive.Root>
  );
}

export function ResponsiveModalTrigger({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Trigger>) {
  return (
    <DialogPrimitive.Trigger className={cn(className)} {...props}>
      {children}
    </DialogPrimitive.Trigger>
  );
}

export function ResponsiveModalClose({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close className={cn(className)} {...props} />;
}

/** Distancia mínima (px) que debe arrastrarse la hoja hacia abajo para cerrarla. */
const DRAG_CLOSE_THRESHOLD = 120;
/** Controles del header que no inician drag-to-close (siguen siendo clicables). */
const DRAG_EXCLUDED_SELECTOR =
  'button, a, input, textarea, select, label, [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"])';

export interface ResponsiveModalContentProps
  extends Omit<ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, "title" | "children"> {
  icon?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  subHeader?: ReactNode;
  subHeaderClassName?: string;
  bodyRef?: Ref<HTMLDivElement>;
  bodyClassName?: string;
  footer?: ReactNode;
  desktopMaxWidth?: ResponsiveModalDesktopMaxWidth;
  /** `full` = 90dvh de alto (bottom sheet); `auto` = crece hasta 90dvh. */
  height?: "auto" | "full";
  /** Override del botón X (por defecto cierra el modal). */
  onClose?: () => void;
  closeLabel?: string;
}

export function ResponsiveModalContent({
  icon,
  title,
  subtitle,
  children,
  subHeader,
  subHeaderClassName,
  bodyRef,
  bodyClassName,
  footer,
  desktopMaxWidth = "max-w-md",
  height = "auto",
  onClose,
  closeLabel = "Cerrar",
  className,
  ...props
}: ResponsiveModalContentProps) {
  const context = useContext(ResponsiveModalContext);
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const dragStartY = useRef<number | null>(null);
  const dragOffsetRef = useRef(0);
  const dragPointerId = useRef<number | null>(null);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (event.isPrimary === false) return;
    const target = event.target as Element | null;
    if (target?.closest?.(DRAG_EXCLUDED_SELECTOR)) return;
    dragStartY.current = event.clientY;
    dragOffsetRef.current = 0;
    dragPointerId.current = event.pointerId;
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return;
    if (!isActiveDragPointer(dragPointerId.current, event.pointerId)) return;
    const delta = Math.max(0, event.clientY - dragStartY.current);
    dragOffsetRef.current = delta;
    setDragOffset(delta);
  };

  const finishDrag = (allowClose: boolean, finalClientY?: number) => {
    if (dragStartY.current === null) return;
    if (finalClientY !== undefined) {
      const finalDelta = Math.max(0, finalClientY - dragStartY.current);
      dragOffsetRef.current = Math.max(dragOffsetRef.current, finalDelta);
    }
    const delta = dragOffsetRef.current;
    dragStartY.current = null;
    dragPointerId.current = null;
    dragOffsetRef.current = 0;
    setDragging(false);
    setDragOffset(0);
    if (allowClose && delta >= DRAG_CLOSE_THRESHOLD) {
      context.close();
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isActiveDragPointer(dragPointerId.current, event.pointerId)) return;
    finishDrag(true, event.clientY);
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isActiveDragPointer(dragPointerId.current, event.pointerId)) return;
    finishDrag(false);
  };

  const handleLostPointerCapture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isActiveDragPointer(dragPointerId.current, event.pointerId)) return;
    finishDrag(false);
  };

  const transformStyle =
    dragOffset > 0 || dragging ? `translateY(${dragOffset}px)` : undefined;

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        className={cn(
          "fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]",
          "data-[state=open]:animate-modal-overlay-in data-[state=closed]:animate-modal-overlay-out motion-reduce:animate-none!",
        )}
      />
      <DialogPrimitive.Content
        aria-modal="true"
        {...props}
        className={cn(
          "fixed z-50 flex w-full flex-col overflow-hidden text-[var(--color-text)] focus-visible:outline-none",
          "inset-x-0 bottom-0 rounded-t-[var(--radius-lg)] border-t-[length:var(--border-width)] border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-lg)]",
          "lg:inset-x-auto lg:bottom-auto lg:top-1/2 lg:left-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[var(--radius-lg)] lg:border-[length:var(--border-width)]",
          // Sheet desde abajo solo en móvil; en escritorio diálogo con fade+scale.
          "max-lg:data-[state=open]:animate-modal-sheet-in max-lg:data-[state=closed]:animate-modal-sheet-out lg:data-[state=open]:animate-modal-dialog-in lg:data-[state=closed]:animate-modal-dialog-out motion-reduce:animate-none!",
          height === "full" ? "h-[90dvh] max-h-[90dvh]" : "max-h-[90dvh]",
          DESKTOP_MAX_WIDTHS[desktopMaxWidth],
          !dragging && "transition-transform duration-200 ease-out motion-reduce:transition-none",
          className,
        )}
        style={{ transform: transformStyle }}
      >
        <div
          className="touch-none select-none lg:pointer-events-none lg:touch-auto lg:select-auto"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handleLostPointerCapture}
        >
          <div
            aria-hidden="true"
            data-responsive-modal-handle=""
            className="flex min-h-8 cursor-grab touch-none items-center justify-center pt-2 pb-1 select-none lg:hidden"
          >
            <span className="h-1.5 w-10 rounded-full bg-[var(--color-border-strong)]" />
          </div>

          <div className="flex items-start gap-3 border-b-[length:var(--border-width)] border-[var(--color-border)] px-4 pt-4 pb-3 sm:px-5">
            {icon ? (
              <span
                aria-hidden="true"
                className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]"
              >
                {icon}
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              {title ? (
                <DialogPrimitive.Title className="font-body text-lg leading-snug font-semibold text-[var(--color-text)]">
                  {title}
                </DialogPrimitive.Title>
              ) : null}
              {subtitle ? (
                <DialogPrimitive.Description className="mt-0.5 text-sm text-[var(--color-text-muted)]">
                  {subtitle}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            <button
              type="button"
              aria-label={closeLabel}
              onClick={onClose ?? context.close}
              className="pointer-events-auto inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)] focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:outline-none"
            >
              <svg
                aria-hidden="true"
                focusable="false"
                viewBox="0 0 24 24"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {subHeader ? (
          <div className={cn("px-4 pt-3 sm:px-5", subHeaderClassName)}>{subHeader}</div>
        ) : null}

        <div
          ref={bodyRef}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5",
            bodyClassName,
          )}
        >
          {children}
        </div>

        {footer ? (
          <div className="border-t-[length:var(--border-width)] border-[var(--color-border)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
            {footer}
          </div>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
