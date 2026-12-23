import {
  IconBrandWhatsapp,
  IconMinus,
  IconPlus,
  IconShoppingBag,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { buildCartWhatsappUrl, formatPriceMinor } from "@tucatalogo/shared";
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@tucatalogo/ui";
import type { PublicProductStatusItem } from "@tucatalogo/types";
import { Link, useFetcher } from "react-router";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  applyCartReconciliation,
  cartItemStatusLabel,
  isCartItemAvailable,
  mergeCartCheckBatch,
  planCartCheckBatches,
  selectAvailableCartItems,
  type CartAvailabilityMap,
  type CartReconcileStatus,
} from "~/lib/cart-reconcile";
import {
  CART_QTY_MAX,
  CART_QTY_MIN,
  selectTotalMinor,
  selectTotalUnits,
  useCart,
  type CartItem,
  type UseCartResult,
} from "~/lib/cart-store";
import { closeCartSheet, setCartSheetOpen, useCartSheetOpen } from "~/lib/cart-ui";
import type { StoreSummary } from "~/lib/store-context";
import { trackWhatsappOrder } from "~/lib/store-events";
import { cartCheckHref, catalogHref } from "~/lib/urls";

import { CartFabButton } from "./cart-fab";

/**
 * Hoja lateral del carrito del storefront (issue #94, drawer lateral).
 *
 * Usa el `Dialog side="right"` de `@tucatalogo/ui` (Radix: focus trap, Esc,
 * devolución del foco al trigger) y tokens del tema activo. Entra y sale
 * deslizándose desde el borde derecho (`animate-drawer-in/out`, 250 ms) y
 * mide `w-[88%] max-w-[22rem]`. Solo pinta el contenido del mockup de
 * cabecera, lista y footer (sin secciones fuera de fase).
 */
export interface CartSheetContentProps {
  items: readonly CartItem[];
  store: StoreSummary;
  siteId: string | null;
  availability?: CartAvailabilityMap;
  reconcileStatus?: CartReconcileStatus;
  onRetryReconcile?: () => void;
  onIncrement: (id: string) => void;
  onDecrement: (id: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

const STEPPER_BUTTON_CLASSES =
  "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40";

const STEPPER_ICON_CLASSES = "size-4";

/**
 * Contenido de la hoja (cabecera + lista con scroll + footer fijo).
 * Presentacional: el contenedor le pasa los items/operaciones del store.
 */
export function CartSheetContent({
  items,
  store,
  siteId,
  availability = {},
  reconcileStatus = "idle",
  onRetryReconcile,
  onIncrement,
  onDecrement,
  onRemove,
  onClose,
}: CartSheetContentProps) {
  const availableItems = selectAvailableCartItems(items, availability);
  const totalUnits = selectTotalUnits(availableItems);
  const totalMinor = selectTotalMinor(availableItems);
  const totalLabel = formatPriceMinor(totalMinor, store.currency, "es");
  const hasWhatsappNumber = Boolean(store.whatsappNumber?.replace(/\D/g, ""));

  // Analítica fire-and-forget (issue 154): beacon síncrono antes de que el
  // navegador abra wa.me; sin preventDefault ni espera. «Abrir en pestaña
  // nueva» del menú contextual no dispara eventos y no se puede contar.
  const handleWhatsappOrder = () => {
    try {
      trackWhatsappOrder(
        availableItems.map((item) => item.id),
        { siteId },
      );
    } catch {
      // El pedido se abre igual.
    }
  };

  const whatsappUrl = buildCartWhatsappUrl({
    storeName: store.name,
    whatsappNumber: store.whatsappNumber,
    items: availableItems.map((item) => ({
      qty: item.qty,
      name: item.name,
      priceMinor: item.priceMinor,
      currency: item.currency,
    })),
  });

  return (
    <>
      <header className="flex shrink-0 items-center gap-2 border-b-[length:var(--border-width)] border-border px-5 py-4">
        <IconShoppingBag aria-hidden="true" focusable="false" className="size-5 shrink-0 text-text" />
        <DialogTitle className="font-body text-base leading-snug font-semibold text-text">
          Mi carrito
        </DialogTitle>
        <span
          aria-hidden="true"
          className="inline-flex min-w-5 items-center justify-center rounded-full bg-surface-2 px-2 py-0.5 font-body text-xs leading-none font-medium text-text-muted"
        >
          {totalUnits}
        </span>
        <span className="sr-only">
          {totalUnits === 1 ? "1 artículo" : `${totalUnits} artículos`}
        </span>
        <DialogClose
          aria-label="Cerrar"
          className="ml-auto inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
        >
          <IconX aria-hidden="true" focusable="false" className="size-5" />
        </DialogClose>
      </header>
      <DialogDescription className="sr-only">
        Productos en tu carrito y total del pedido.
      </DialogDescription>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {items.length > 0 && reconcileStatus === "checking" ? (
          <p
            role="status"
            aria-live="polite"
            className="mb-3 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border bg-surface-2 px-3 py-2 font-body text-xs text-text-muted"
          >
            Comprobando disponibilidad…
          </p>
        ) : null}

        {items.length > 0 && reconcileStatus === "error" ? (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-2 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-[var(--color-warning)]/50 bg-surface-2 px-3 py-2 font-body text-xs text-text"
          >
            <span>No pudimos verificar la disponibilidad.</span>
            {onRetryReconcile ? (
              <button
                type="button"
                onClick={onRetryReconcile}
                className="shrink-0 cursor-pointer font-semibold text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
              >
                Reintentar
              </button>
            ) : null}
          </div>
        ) : null}

        {items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 py-8 text-center">
            <IconShoppingBag aria-hidden="true" focusable="false" className="size-10 text-text-muted" />
            <p className="font-body text-base font-semibold text-text">Tu carrito está vacío</p>
            <p className="max-w-xs font-body text-sm text-text-muted">
              Agrega productos del catálogo y pídelos por WhatsApp.
            </p>
            <Button asChild variant="primary" size="md">
              <Link to={catalogHref({ siteId })} onClick={onClose}>
                Ver catálogo
              </Link>
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((item) => {
              const linePrice = formatPriceMinor(item.priceMinor, item.currency, "es");
              const itemStatus = availability[item.id];
              const unavailable = !isCartItemAvailable(item.id, availability);
              const statusLabel = cartItemStatusLabel(itemStatus);

              return (
                <li
                  key={item.id}
                  className="flex gap-3 rounded-[var(--radius-lg)] border-[length:var(--border-width)] border-border bg-surface-2 p-3"
                >
                  <div
                    className={`size-16 shrink-0 overflow-hidden rounded-[var(--radius-md)] bg-surface-container ${unavailable ? "opacity-60" : ""}`}
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt=""
                        width={64}
                        height={64}
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover"
                      />
                    ) : (
                      <span className="flex size-full items-center justify-center px-1 text-center font-body text-[10px] leading-tight text-text-muted">
                        Sin imagen
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`line-clamp-2 font-body text-sm leading-snug font-semibold text-text ${unavailable ? "opacity-60" : ""}`}
                    >
                      {item.name}
                    </p>
                    {statusLabel ? (
                      <Badge
                        variant={itemStatus === "deleted" ? "danger" : "warning"}
                        data-cart-item-status={itemStatus}
                        className="mt-1"
                      >
                        {statusLabel}
                      </Badge>
                    ) : null}
                    <p
                      className={`mt-1 font-body text-sm font-semibold text-price tabular-nums ${unavailable ? "opacity-60" : ""}`}
                    >
                      {linePrice}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Disminuir cantidad de ${item.name}`}
                        disabled={unavailable || item.qty <= CART_QTY_MIN}
                        onClick={() => {
                          if (!unavailable) onDecrement(item.id);
                        }}
                        className={STEPPER_BUTTON_CLASSES}
                      >
                        <IconMinus
                          aria-hidden="true"
                          focusable="false"
                          className={STEPPER_ICON_CLASSES}
                        />
                      </button>
                      <span
                        aria-hidden="true"
                        className="min-w-6 text-center font-body text-sm font-semibold text-text tabular-nums"
                      >
                        {item.qty}
                      </span>
                      <span className="sr-only">
                        {`Cantidad de ${item.name}: ${item.qty}`}
                      </span>
                      <button
                        type="button"
                        aria-label={`Aumentar cantidad de ${item.name}`}
                        disabled={unavailable || item.qty >= CART_QTY_MAX}
                        onClick={() => {
                          if (!unavailable) onIncrement(item.id);
                        }}
                        className={STEPPER_BUTTON_CLASSES}
                      >
                        <IconPlus
                          aria-hidden="true"
                          focusable="false"
                          className={STEPPER_ICON_CLASSES}
                        />
                      </button>
                      <button
                        type="button"
                        aria-label={`Quitar ${item.name} del carrito`}
                        onClick={() => onRemove(item.id)}
                        className="ml-auto inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] text-text-muted transition-colors hover:bg-surface hover:text-[var(--color-danger)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                      >
                        <IconTrash
                          aria-hidden="true"
                          focusable="false"
                          className={STEPPER_ICON_CLASSES}
                        />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <footer className="shrink-0 border-t-[length:var(--border-width)] border-border px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {items.length > 0 ? (
          <>
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="font-body text-sm font-medium text-text-muted">Total</span>
              <span className="font-body text-xl font-semibold text-price tabular-nums">
                {totalLabel}
              </span>
            </div>
            {whatsappUrl ? (
              <Button asChild variant="whatsapp" size="lg" fullWidth>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleWhatsappOrder}
                  onAuxClick={(event) => {
                    // Clic central (botón 1): abre wa.me sin disparar `click`.
                    if (event.button === 1) handleWhatsappOrder();
                  }}
                >
                  <IconBrandWhatsapp
                    aria-hidden="true"
                    focusable="false"
                    className="size-5"
                  />
                  Continuar
                </a>
              </Button>
            ) : hasWhatsappNumber ? (
              <Button type="button" variant="whatsapp" size="lg" fullWidth disabled>
                <IconBrandWhatsapp
                  aria-hidden="true"
                  focusable="false"
                  className="size-5"
                />
                Continuar
              </Button>
            ) : null}
          </>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          size="md"
          fullWidth
          onClick={onClose}
          className={items.length > 0 ? "mt-2" : undefined}
        >
          Seguir comprando
        </Button>
      </footer>
    </>
  );
}

/**
 * Mounted only inside the open `DialogContent` so `useFetcher` is never
 * invoked during closed SSR renders (preserving router-less SSR compatibility).
 */
function OpenCartSheet({
  open,
  cart,
  store,
  siteId,
  onClose,
}: {
  open: boolean;
  cart: UseCartResult;
  store: StoreSummary;
  siteId: string | null;
  onClose: () => void;
}) {
  const fetcher = useFetcher<unknown>();
  const { load: fetcherLoad } = fetcher;
  const [availability, setAvailability] = useState<CartAvailabilityMap>({});
  const [reconcileStatus, setReconcileStatus] = useState<CartReconcileStatus>("idle");
  const cartItemsRef = useRef(cart.items);
  cartItemsRef.current = cart.items;
  const pendingCheckRef = useRef<"idle" | "queued" | "loading">("idle");
  const checkedOpenRef = useRef(false);
  // Sequential batches of at most PUBLIC_PRODUCT_STATUS_MAX_IDS ids per load.
  const remainingBatchesRef = useRef<string[][]>([]);
  const requestedBatchRef = useRef<string[]>([]);
  const collectedStatusesRef = useRef<PublicProductStatusItem[]>([]);

  const loadBatch = useCallback(
    (batch: string[]) => {
      requestedBatchRef.current = batch;
      pendingCheckRef.current = "queued";
      fetcherLoad(cartCheckHref(batch, { siteId }));
    },
    [fetcherLoad, siteId],
  );

  const loadReconciliation = useCallback(
    (ids: readonly string[]) => {
      const [firstBatch, ...restBatches] = planCartCheckBatches(ids);
      collectedStatusesRef.current = [];
      if (!firstBatch) {
        remainingBatchesRef.current = [];
        pendingCheckRef.current = "idle";
        setAvailability({});
        setReconcileStatus("idle");
        return;
      }
      remainingBatchesRef.current = restBatches;
      setReconcileStatus("checking");
      loadBatch(firstBatch);
    },
    [loadBatch],
  );

  // Trigger a single availability check each time the sheet transitions to open.
  useEffect(() => {
    if (!open) {
      checkedOpenRef.current = false;
      return;
    }
    if (checkedOpenRef.current) return;
    checkedOpenRef.current = true;
    loadReconciliation(cartItemsRef.current.map((item) => item.id));
  }, [open, loadReconciliation]);

  // Apply reconciliation results once the fetcher completes its in-flight load.
  useEffect(() => {
    if (fetcher.state === "loading") {
      if (pendingCheckRef.current === "queued") {
        pendingCheckRef.current = "loading";
      }
      return;
    }

    if (fetcher.state === "idle" && pendingCheckRef.current === "loading") {
      pendingCheckRef.current = "idle";
      // Error envelope, malformed payload, or a requested id missing from a
      // 200 response: report the failure without applying partial availability.
      const merged = mergeCartCheckBatch(
        collectedStatusesRef.current,
        requestedBatchRef.current,
        fetcher.data,
      );
      if (!merged) {
        remainingBatchesRef.current = [];
        collectedStatusesRef.current = [];
        setReconcileStatus("error");
        return;
      }

      const [nextBatch, ...restBatches] = remainingBatchesRef.current;
      if (nextBatch) {
        collectedStatusesRef.current = merged;
        remainingBatchesRef.current = restBatches;
        loadBatch(nextBatch);
        return;
      }

      collectedStatusesRef.current = [];
      const outcome = applyCartReconciliation(cartItemsRef.current, { items: merged });
      setAvailability(outcome.availability);
      if (outcome.refreshes.length > 0) {
        cart.refreshItems(outcome.refreshes);
      }
      setReconcileStatus("ready");
    }
  }, [fetcher.state, fetcher.data, cart.refreshItems, loadBatch]);

  const handleRetry = useCallback(() => {
    loadReconciliation(cartItemsRef.current.map((item) => item.id));
  }, [loadReconciliation]);

  return (
    <CartSheetContent
      items={cart.items}
      store={store}
      siteId={siteId}
      availability={availability}
      reconcileStatus={reconcileStatus}
      onRetryReconcile={handleRetry}
      onIncrement={cart.increment}
      onDecrement={cart.decrement}
      onRemove={cart.removeItem}
      onClose={onClose}
    />
  );
}

export interface StorefrontCartProps {
  store: StoreSummary;
  siteId: string | null;
}

/**
 * FAB + hoja del carrito montados en el storefront (`root.tsx`).
 * El estado abierto/cerrado vive en `~/lib/cart-ui`; solo el FAB abre la
 * hoja (la card y la ficha avisan con toast, issue 151). El `Dialog`
 * controlado mantiene el `DialogTrigger` en el FAB para devolver el foco.
 */
export function StorefrontCart({ store, siteId }: StorefrontCartProps) {
  const open = useCartSheetOpen();
  const cart = useCart(store.slug);

  const handleClose = useCallback(() => closeCartSheet(), []);

  return (
    <Dialog open={open} onOpenChange={setCartSheetOpen}>
      <DialogTrigger asChild>
        <CartFabButton totalUnits={cart.totalUnits} />
      </DialogTrigger>
      <DialogContent
        side="right"
        className="w-[88%] max-w-[22rem] gap-0 p-0 [&>button]:hidden data-[state=open]:animate-drawer-in data-[state=closed]:animate-drawer-out motion-reduce:animate-none!"
      >
        <OpenCartSheet
          key={store.slug}
          open={open}
          cart={cart}
          store={store}
          siteId={siteId}
          onClose={handleClose}
        />
      </DialogContent>
    </Dialog>
  );
}
