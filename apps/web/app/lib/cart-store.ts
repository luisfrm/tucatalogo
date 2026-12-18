import { CURRENCIES, type Currency } from "@tucatalogo/types";
import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Estado cliente del carrito del storefront (issue #93, E04).
 *
 * - 100 % cliente: persiste en `localStorage` con una clave por tienda
 *   (`tucatalogo:cart:<slug>`).
 * - SSR-safe: el servidor y la primera pintura ven el carrito vacío
 *   (`getServerSnapshot`); tras montar, un `useEffect` hidrata desde
 *   `localStorage` y notifica a los suscriptores.
 * - Sin Zustand: `useSyncExternalStore` con un snapshot estable.
 * - Totales en enteros (unidad mínima), sin matemática flotante.
 * - Sin UI ni reconciliación con el catálogo (#92/#94/#95).
 */

export const CART_STORAGE_PREFIX = "tucatalogo:cart:";
export const CART_QTY_MIN = 1;
export const CART_QTY_MAX = 99;

export interface CartItem {
  id: string;
  slug: string;
  name: string;
  /** Precio unitario en unidad mínima entera (>= 0). */
  priceMinor: number;
  currency: Currency;
  /** Thumb de la imagen; `null` si el producto no tiene imagen. */
  image: string | null;
  /** Cantidad en [1, 99]. */
  qty: number;
}

export type CartItemInput = Omit<CartItem, "qty">;

/** Fresh catalog fields applied to an active cart item during reconciliation. */
export interface CartItemRefresh {
  id: string;
  name: string;
  priceMinor: number;
  currency: Currency;
  image: string | null;
}

export interface CartTotals {
  totalUnits: number;
  totalMinor: number;
}

export interface CartSnapshot extends CartTotals {
  readonly items: readonly CartItem[];
}

export interface CartStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ParsedStoredCart {
  items: CartItem[];
  corrupted: boolean;
}

export interface CartStore {
  readonly slug: string;
  readonly storageKey: string;
  subscribe(listener: () => void): () => void;
  getSnapshot(): CartSnapshot;
  getServerSnapshot(): CartSnapshot;
  hydrate(): void;
  addItem(input: CartItemInput, qty?: number): void;
  increment(id: string): void;
  decrement(id: string): void;
  removeItem(id: string): void;
  refreshItems(updates: readonly CartItemRefresh[]): void;
  clear(): void;
}

const EMPTY_ITEMS: readonly CartItem[] = Object.freeze([]);

const EMPTY_CART_SNAPSHOT: CartSnapshot = Object.freeze({
  items: EMPTY_ITEMS,
  totalUnits: 0,
  totalMinor: 0,
});

export function cartStorageKey(slug: string): string {
  return `${CART_STORAGE_PREFIX}${slug}`;
}

export function clampCartQty(qty: number): number {
  if (qty < CART_QTY_MIN) return CART_QTY_MIN;
  if (qty > CART_QTY_MAX) return CART_QTY_MAX;
  return qty;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCurrency(value: unknown): value is Currency {
  return typeof value === "string" && (CURRENCIES as readonly string[]).includes(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Valida un item hidratado con las mismas reglas que el resto del proyecto
 * (equivalente estricto al schema Zod del contrato):
 * `priceMinor` entero >= 0, `qty` entero (luego se clampa a [1, 99]),
 * `currency` de `CURRENCIES`. Cualquier otro item se descarta.
 */
function normalizeStoredItem(value: unknown): CartItem | null {
  if (!isRecord(value)) return null;

  const { id, slug, name, priceMinor, currency, image, qty } = value;
  if (!isNonEmptyString(id)) return null;
  if (!isNonEmptyString(slug)) return null;
  if (!isNonEmptyString(name)) return null;
  if (typeof priceMinor !== "number" || !Number.isSafeInteger(priceMinor) || priceMinor < 0) {
    return null;
  }
  if (!isCurrency(currency)) return null;
  if (image !== null && typeof image !== "string") return null;
  if (typeof qty !== "number" || !Number.isSafeInteger(qty)) return null;

  return {
    id,
    slug,
    name,
    priceMinor,
    currency,
    image,
    qty: clampCartQty(qty),
  };
}

/**
 * Decodifica el contenido de `localStorage` de una tienda.
 * - Ausente (`null`) o lista vacía → carrito vacío válido.
 * - JSON corrupto, forma inválida, item inválido o ids duplicados → `corrupted`.
 * - `qty` fuera de [1, 99] se clampa (no invalida el item).
 */
export function parseStoredCart(raw: string | null): ParsedStoredCart {
  if (raw === null) return { items: [], corrupted: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { items: [], corrupted: true };
  }
  if (!Array.isArray(parsed)) return { items: [], corrupted: true };

  const items: CartItem[] = [];
  const seenIds = new Set<string>();
  for (const entry of parsed) {
    const item = normalizeStoredItem(entry);
    if (!item || seenIds.has(item.id)) return { items: [], corrupted: true };
    seenIds.add(item.id);
    items.push(item);
  }
  return { items, corrupted: false };
}

export function selectTotalUnits(items: readonly CartItem[]): number {
  let totalUnits = 0;
  for (const item of items) totalUnits += item.qty;
  return totalUnits;
}

export function selectTotalMinor(items: readonly CartItem[]): number {
  let totalMinor = 0;
  for (const item of items) totalMinor += item.priceMinor * item.qty;
  return totalMinor;
}

export function selectCartTotals(items: readonly CartItem[]): CartTotals {
  return {
    totalUnits: selectTotalUnits(items),
    totalMinor: selectTotalMinor(items),
  };
}

function createSnapshot(items: readonly CartItem[]): CartSnapshot {
  return {
    items,
    totalUnits: selectTotalUnits(items),
    totalMinor: selectTotalMinor(items),
  };
}

function normalizeAddQty(qty: number | undefined): number {
  if (qty === undefined || !Number.isFinite(qty)) return 1;
  return clampCartQty(Math.trunc(qty));
}

export function addItemToCart(
  items: readonly CartItem[],
  input: CartItemInput,
  qty: number = 1,
): readonly CartItem[] {
  const units = normalizeAddQty(qty);
  const existing = items.find((item) => item.id === input.id);
  if (existing) {
    if (existing.qty >= CART_QTY_MAX) return items;
    const nextQty = Math.min(CART_QTY_MAX, existing.qty + units);
    if (nextQty === existing.qty) return items;
    return items.map((item) =>
      item.id === input.id ? { ...item, qty: nextQty } : item,
    );
  }
  return [...items, { ...input, qty: units }];
}

export function incrementCartItem(
  items: readonly CartItem[],
  id: string,
): readonly CartItem[] {
  const existing = items.find((item) => item.id === id);
  if (!existing || existing.qty >= CART_QTY_MAX) return items;
  return items.map((item) => (item.id === id ? { ...item, qty: item.qty + 1 } : item));
}

export function decrementCartItem(
  items: readonly CartItem[],
  id: string,
): readonly CartItem[] {
  const existing = items.find((item) => item.id === id);
  if (!existing || existing.qty <= CART_QTY_MIN) return items;
  return items.map((item) => (item.id === id ? { ...item, qty: item.qty - 1 } : item));
}

export function removeCartItem(
  items: readonly CartItem[],
  id: string,
): readonly CartItem[] {
  if (!items.some((item) => item.id === id)) return items;
  const next = items.filter((item) => item.id !== id);
  return next.length === 0 ? EMPTY_ITEMS : next;
}

function normalizeRefreshEntry(entry: CartItemRefresh): CartItemRefresh | null {
  if (!isNonEmptyString(entry.id)) return null;
  if (!isNonEmptyString(entry.name)) return null;
  if (
    typeof entry.priceMinor !== "number" ||
    !Number.isSafeInteger(entry.priceMinor) ||
    entry.priceMinor < 0
  ) {
    return null;
  }
  if (!isCurrency(entry.currency)) return null;
  if (entry.image !== null && typeof entry.image !== "string") return null;

  return {
    id: entry.id,
    name: entry.name,
    priceMinor: entry.priceMinor,
    currency: entry.currency,
    image: entry.image,
  };
}

/**
 * Applies fresh catalog snapshots to matching active items while preserving `id`,
 * `slug`, and `qty`. Returns the original array reference if nothing changed.
 */
export function refreshCartItems(
  items: readonly CartItem[],
  updates: readonly CartItemRefresh[],
): readonly CartItem[] {
  if (items.length === 0 || updates.length === 0) return items;

  const updatesById = new Map<string, CartItemRefresh>();
  for (const raw of updates) {
    const valid = normalizeRefreshEntry(raw);
    if (valid) updatesById.set(valid.id, valid);
  }
  if (updatesById.size === 0) return items;

  let changed = false;
  const next = items.map((item) => {
    const fresh = updatesById.get(item.id);
    if (!fresh) return item;
    if (
      item.name === fresh.name &&
      item.priceMinor === fresh.priceMinor &&
      item.currency === fresh.currency &&
      item.image === fresh.image
    ) {
      return item;
    }
    changed = true;
    return {
      ...item,
      name: fresh.name,
      priceMinor: fresh.priceMinor,
      currency: fresh.currency,
      image: fresh.image,
    };
  });

  return changed ? next : items;
}

function getBrowserStorage(): CartStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function createCartStore(
  slug: string,
  options: { storage?: CartStorage | null } = {},
): CartStore {
  const storageKey = cartStorageKey(slug);
  const resolveStorage = (): CartStorage | null =>
    "storage" in options ? (options.storage ?? null) : getBrowserStorage();

  const listeners = new Set<() => void>();
  let items: readonly CartItem[] = EMPTY_ITEMS;
  let snapshot: CartSnapshot = EMPTY_CART_SNAPSHOT;
  let hydrated = false;

  function emit(): void {
    for (const listener of [...listeners]) listener();
  }

  function persistItems(next: readonly CartItem[]): void {
    const storage = resolveStorage();
    if (!storage) return;
    try {
      if (next.length === 0) storage.removeItem(storageKey);
      else storage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Almacenamiento no disponible (modo privado/cuota): el carrito sigue en memoria.
    }
  }

  function updateItems(next: readonly CartItem[], persist: boolean): void {
    if (next === items) return;
    items = next;
    snapshot = next === EMPTY_ITEMS ? EMPTY_CART_SNAPSHOT : createSnapshot(next);
    if (persist) persistItems(next);
    emit();
  }

  function hydrate(): void {
    if (hydrated) return;
    hydrated = true;

    const storage = resolveStorage();
    if (!storage) return;

    let raw: string | null;
    try {
      raw = storage.getItem(storageKey);
    } catch {
      return;
    }
    if (raw === null) return;

    const parsed = parseStoredCart(raw);
    if (parsed.corrupted) {
      try {
        storage.removeItem(storageKey);
      } catch {
        // Almacenamiento no disponible: se ignora y se arranca vacío.
      }
      updateItems(EMPTY_ITEMS, false);
      return;
    }

    if (parsed.items.length === 0) return;

    const normalized = parsed.items;
    updateItems(normalized, false);
    const serialized = JSON.stringify(normalized);
    if (serialized !== raw) {
      try {
        storage.setItem(storageKey, serialized);
      } catch {
        // Almacenamiento no disponible: se conserva la versión normalizada en memoria.
      }
    }
  }

  const store: CartStore = {
    slug,
    storageKey,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return snapshot;
    },
    getServerSnapshot() {
      return EMPTY_CART_SNAPSHOT;
    },
    hydrate,
    addItem(input, qty) {
      updateItems(addItemToCart(items, input, qty ?? 1), true);
    },
    increment(id) {
      updateItems(incrementCartItem(items, id), true);
    },
    decrement(id) {
      updateItems(decrementCartItem(items, id), true);
    },
    removeItem(id) {
      updateItems(removeCartItem(items, id), true);
    },
    refreshItems(updates) {
      updateItems(refreshCartItems(items, updates), true);
    },
    clear() {
      if (items === EMPTY_ITEMS) {
        persistItems(EMPTY_ITEMS);
        return;
      }
      updateItems(EMPTY_ITEMS, true);
    },
  };

  return store;
}

/**
 * Un store por tienda compartido entre todos los componentes que consumen el
 * carrito del storefront (FAB, hoja, cards, ficha). No se crea durante el
 * render de servidor: solo al suscribirse (cliente) o hidratar tras montar.
 */
const defaultStores = new Map<string, CartStore>();

function getDefaultCartStore(slug: string): CartStore {
  let store = defaultStores.get(slug);
  if (!store) {
    store = createCartStore(slug);
    defaultStores.set(slug, store);
  }
  return store;
}

function peekDefaultCartSnapshot(slug: string): CartSnapshot {
  return defaultStores.get(slug)?.getSnapshot() ?? EMPTY_CART_SNAPSHOT;
}

function getServerCartSnapshot(): CartSnapshot {
  return EMPTY_CART_SNAPSHOT;
}

export interface UseCartResult extends CartSnapshot {
  addItem(input: CartItemInput, qty?: number): void;
  increment(id: string): void;
  decrement(id: string): void;
  removeItem(id: string): void;
  refreshItems(updates: readonly CartItemRefresh[]): void;
  clear(): void;
}

/**
 * Hook del carrito de la tienda `slug`.
 * Servidor y primera pintura: snapshot vacío (`getServerSnapshot`), sin tocar
 * `window`/`localStorage`. Tras montar, hidrata desde la clave de la tienda.
 */
export function useCart(slug: string): UseCartResult {
  const subscribe = useCallback(
    (listener: () => void) => getDefaultCartStore(slug).subscribe(listener),
    [slug],
  );
  const getSnapshot = useCallback(() => peekDefaultCartSnapshot(slug), [slug]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerCartSnapshot);

  useEffect(() => {
    getDefaultCartStore(slug).hydrate();
  }, [slug]);

  const addItem = useCallback(
    (input: CartItemInput, qty?: number) => getDefaultCartStore(slug).addItem(input, qty),
    [slug],
  );
  const increment = useCallback(
    (id: string) => getDefaultCartStore(slug).increment(id),
    [slug],
  );
  const decrement = useCallback(
    (id: string) => getDefaultCartStore(slug).decrement(id),
    [slug],
  );
  const removeItem = useCallback(
    (id: string) => getDefaultCartStore(slug).removeItem(id),
    [slug],
  );
  const refreshItems = useCallback(
    (updates: readonly CartItemRefresh[]) => getDefaultCartStore(slug).refreshItems(updates),
    [slug],
  );
  const clear = useCallback(() => getDefaultCartStore(slug).clear(), [slug]);

  return {
    items: snapshot.items,
    totalUnits: snapshot.totalUnits,
    totalMinor: snapshot.totalMinor,
    addItem,
    increment,
    decrement,
    removeItem,
    refreshItems,
    clear,
  };
}
