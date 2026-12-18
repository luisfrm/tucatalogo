import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  CART_QTY_MAX,
  CART_QTY_MIN,
  addItemToCart,
  cartStorageKey,
  clampCartQty,
  createCartStore,
  decrementCartItem,
  incrementCartItem,
  parseStoredCart,
  refreshCartItems,
  removeCartItem,
  selectCartTotals,
  selectTotalMinor,
  selectTotalUnits,
  useCart,
  type CartItem,
  type CartItemInput,
  type CartStorage,
} from "../app/lib/cart-store";

function createMemoryStorage(seed: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(seed));
  const calls = { getItem: 0, setItem: 0, removeItem: 0 };
  const storage: CartStorage = {
    getItem(key) {
      calls.getItem += 1;
      return data.has(key) ? (data.get(key) as string) : null;
    },
    setItem(key, value) {
      calls.setItem += 1;
      data.set(key, value);
    },
    removeItem(key) {
      calls.removeItem += 1;
      data.delete(key);
    },
  };
  return { storage, data, calls };
}

const shoeInput: CartItemInput = {
  id: "prod-shoe",
  slug: "zapato-rojo",
  name: "Zapato rojo",
  priceMinor: 1200,
  currency: "USD",
  image: "https://bucket.example/media/thumb.webp",
};

const bagInput: CartItemInput = {
  id: "prod-bag",
  slug: "bolso-negro",
  name: "Bolso negro",
  priceMinor: 500,
  currency: "USD",
  image: null,
};

function seedItem(overrides: Partial<CartItem> = {}): CartItem {
  return { ...shoeInput, qty: 1, ...overrides };
}

describe("clave de localStorage por tienda", () => {
  it("deriva la clave del slug", () => {
    expect(cartStorageKey("lushop")).toBe("tucatalogo:cart:lushop");
    expect(cartStorageKey("otra-tienda")).toBe("tucatalogo:cart:otra-tienda");
    expect(cartStorageKey("lushop")).not.toBe(cartStorageKey("otra-tienda"));
  });

  it("al cambiar de tienda nunca lee items ajenos", () => {
    const { storage, data } = createMemoryStorage();
    data.set(cartStorageKey("tienda-a"), JSON.stringify([seedItem({ qty: 2 })]));

    const storeA = createCartStore("tienda-a", { storage });
    const storeB = createCartStore("tienda-b", { storage });

    storeB.hydrate();
    expect(storeB.getSnapshot().items).toEqual([]);
    expect(storeB.getSnapshot().totalUnits).toBe(0);

    storeA.hydrate();
    expect(storeA.getSnapshot().items).toEqual([seedItem({ qty: 2 })]);
    expect(storeA.getSnapshot().totalUnits).toBe(2);

    storeB.addItem(bagInput);
    expect(storeB.getSnapshot().items).toEqual([{ ...bagInput, qty: 1 }]);
    // La clave de la tienda A queda intacta.
    expect(data.get(cartStorageKey("tienda-a"))).toBe(JSON.stringify([seedItem({ qty: 2 })]));
    expect(JSON.parse(data.get(cartStorageKey("tienda-b")) ?? "[]")).toEqual([
      { ...bagInput, qty: 1 },
    ]);
  });
});

describe("hidratación SSR-safe y suscripción", () => {
  it("no toca el storage antes de hidratar y notifica al hidratar", () => {
    const { storage, calls, data } = createMemoryStorage({
      [cartStorageKey("lushop")]: JSON.stringify([seedItem({ qty: 2 })]),
    });
    const store = createCartStore("lushop", { storage });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    // Snapshot inicial (servidor y primera pintura): vacío y sin leer storage.
    expect(store.getSnapshot().items).toEqual([]);
    expect(store.getSnapshot().totalUnits).toBe(0);
    expect(store.getSnapshot().totalMinor).toBe(0);
    expect(calls.getItem).toBe(0);
    expect(listener).not.toHaveBeenCalled();

    // El snapshot es estable entre lecturas si nada cambia.
    expect(store.getSnapshot()).toBe(store.getSnapshot());

    store.hydrate();
    expect(calls.getItem).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().items).toEqual([seedItem({ qty: 2 })]);
    expect(store.getSnapshot().totalUnits).toBe(2);
    expect(store.getSnapshot().totalMinor).toBe(2400);

    // El snapshot cambia cuando cambian los items y se mantiene estable si no.
    const hydratedSnapshot = store.getSnapshot();
    expect(store.getSnapshot()).toBe(hydratedSnapshot);

    // Hidratar de nuevo no relee ni vuelve a notificar.
    store.hydrate();
    expect(calls.getItem).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(data.get(cartStorageKey("lushop"))).toBe(JSON.stringify([seedItem({ qty: 2 })]));

    unsubscribe();
    store.clear();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("getServerSnapshot siempre devuelve el carrito vacío", () => {
    const { storage } = createMemoryStorage({
      [cartStorageKey("lushop")]: JSON.stringify([seedItem({ qty: 2 })]),
    });
    const store = createCartStore("lushop", { storage });
    store.hydrate();

    expect(store.getSnapshot().totalUnits).toBe(2);
    expect(store.getServerSnapshot()).toEqual({
      items: [],
      totalUnits: 0,
      totalMinor: 0,
    });
    expect(store.getServerSnapshot()).toBe(store.getServerSnapshot());
  });

  it("sin storage disponible arranca vacío y no lanza", () => {
    const store = createCartStore("lushop", { storage: null });
    expect(() => store.hydrate()).not.toThrow();
    expect(store.getSnapshot().items).toEqual([]);
    expect(() => store.addItem(shoeInput)).not.toThrow();
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 1 }]);
  });

  it("un storage que lanza no rompe la hidratación ni las mutaciones", () => {
    const throwingStorage: CartStorage = {
      getItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
      removeItem() {
        throw new Error("SecurityError");
      },
    };
    const store = createCartStore("lushop", { storage: throwingStorage });
    expect(() => store.hydrate()).not.toThrow();
    expect(store.getSnapshot().items).toEqual([]);
    expect(() => store.addItem(shoeInput)).not.toThrow();
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 1 }]);
  });
});

describe("storage corrupto o inválido", () => {
  it("JSON corrupto se descarta, se limpia la clave y se arranca vacío", () => {
    const { storage, data } = createMemoryStorage({
      [cartStorageKey("lushop")]: "{no-es-json",
    });
    const store = createCartStore("lushop", { storage });

    expect(() => store.hydrate()).not.toThrow();
    expect(store.getSnapshot().items).toEqual([]);
    expect(store.getSnapshot().totalUnits).toBe(0);
    expect(data.has(cartStorageKey("lushop"))).toBe(false);
  });

  it("un JSON que no es una lista se descarta y se limpia la clave", () => {
    const { storage, data } = createMemoryStorage({
      [cartStorageKey("lushop")]: JSON.stringify({ items: [seedItem()] }),
    });
    const store = createCartStore("lushop", { storage });

    store.hydrate();
    expect(store.getSnapshot().items).toEqual([]);
    expect(data.has(cartStorageKey("lushop"))).toBe(false);
  });

  it("items que no pasan la validación se descartan por completo", () => {
    const invalidItems: unknown[] = [
      { ...seedItem(), priceMinor: -5 },
      { ...seedItem(), priceMinor: 10.5 },
      { ...seedItem(), currency: "GBP" },
      { ...seedItem(), qty: 1.5 },
      { ...seedItem(), qty: "2" },
      { ...seedItem(), id: "" },
      { ...seedItem(), name: "" },
      { ...seedItem(), image: 42 },
      { ...seedItem(), slug: null },
      null,
      "item",
      [seedItem()],
    ];

    for (const invalid of invalidItems) {
      const { storage, data } = createMemoryStorage({
        [cartStorageKey("lushop")]: JSON.stringify([invalid]),
      });
      const store = createCartStore("lushop", { storage });

      expect(() => store.hydrate(), JSON.stringify(invalid)).not.toThrow();
      expect(store.getSnapshot().items, JSON.stringify(invalid)).toEqual([]);
      expect(data.has(cartStorageKey("lushop")), JSON.stringify(invalid)).toBe(false);
    }
  });

  it("un item válido junto a uno inválido invalida el storage entero", () => {
    const { storage, data } = createMemoryStorage({
      [cartStorageKey("lushop")]: JSON.stringify([
        seedItem(),
        { ...bagInput, qty: 0, priceMinor: -1 },
      ]),
    });
    const store = createCartStore("lushop", { storage });

    store.hydrate();
    expect(store.getSnapshot().items).toEqual([]);
    expect(data.has(cartStorageKey("lushop"))).toBe(false);
  });

  it("parseStoredCart distingue ausencia, vacío válido y corrupto", () => {
    expect(parseStoredCart(null)).toEqual({ items: [], corrupted: false });
    expect(parseStoredCart("[]")).toEqual({ items: [], corrupted: false });
    expect(parseStoredCart(JSON.stringify([seedItem()]))).toEqual({
      items: [seedItem()],
      corrupted: false,
    });
    expect(parseStoredCart("{").corrupted).toBe(true);
    expect(parseStoredCart(JSON.stringify([{ id: "x" }])).corrupted).toBe(true);
  });
});

describe("clamp de cantidad al hidratar", () => {
  it("clampa qty fuera de [1, 99] y corrige el storage", () => {
    const cases: Array<[number, number]> = [
      [150, 99],
      [100, 99],
      [99, 99],
      [42, 42],
      [1, 1],
      [0, 1],
      [-7, 1],
    ];

    for (const [storedQty, expectedQty] of cases) {
      const { storage, data } = createMemoryStorage({
        [cartStorageKey("lushop")]: JSON.stringify([seedItem({ qty: storedQty })]),
      });
      const store = createCartStore("lushop", { storage });

      store.hydrate();
      expect(store.getSnapshot().items, String(storedQty)).toEqual([
        seedItem({ qty: expectedQty }),
      ]);
      expect(JSON.parse(data.get(cartStorageKey("lushop")) ?? "[]"), String(storedQty)).toEqual([
        seedItem({ qty: expectedQty }),
      ]);
    }
  });

  it("clampCartQty acota al rango [1, 99]", () => {
    expect(CART_QTY_MIN).toBe(1);
    expect(CART_QTY_MAX).toBe(99);
    expect(clampCartQty(0)).toBe(1);
    expect(clampCartQty(1)).toBe(1);
    expect(clampCartQty(99)).toBe(99);
    expect(clampCartQty(100)).toBe(99);
  });
});

describe("operaciones del carrito", () => {
  it("addItem crea con qty 1 y si ya existe suma 1", () => {
    const { storage, data } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });
    const listener = vi.fn();
    store.subscribe(listener);

    store.addItem(shoeInput);
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 1 }]);
    expect(JSON.parse(data.get(cartStorageKey("lushop")) ?? "[]")).toEqual([
      { ...shoeInput, qty: 1 },
    ]);

    store.addItem(shoeInput);
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 2 }]);
    expect(listener).toHaveBeenCalledTimes(2);

    store.addItem(bagInput);
    expect(store.getSnapshot().items).toEqual([
      { ...shoeInput, qty: 2 },
      { ...bagInput, qty: 1 },
    ]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("increment suma 1 y decrement baja hasta 1 sin llegar a 0", () => {
    const { storage } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });
    store.addItem(shoeInput);

    store.increment(shoeInput.id);
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 2 }]);

    store.decrement(shoeInput.id);
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 1 }]);

    const snapshotAtOne = store.getSnapshot();
    const listener = vi.fn();
    store.subscribe(listener);
    store.decrement(shoeInput.id);
    // qty=1 es no-op: ni cambia el snapshot ni se notifica.
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 1 }]);
    expect(store.getSnapshot()).toBe(snapshotAtOne);
    expect(listener).not.toHaveBeenCalled();
  });

  it("increment/decrement con id inexistente son no-op", () => {
    const { storage } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });
    store.addItem(shoeInput);
    const before = store.getSnapshot();

    store.increment("desconocido");
    store.decrement("desconocido");
    expect(store.getSnapshot()).toBe(before);
  });

  it("removeItem quita el item y clear vacía el carrito y el storage", () => {
    const { storage, data } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });
    store.addItem(shoeInput);
    store.addItem(bagInput);

    store.removeItem(shoeInput.id);
    expect(store.getSnapshot().items).toEqual([{ ...bagInput, qty: 1 }]);
    expect(JSON.parse(data.get(cartStorageKey("lushop")) ?? "[]")).toEqual([
      { ...bagInput, qty: 1 },
    ]);

    const before = store.getSnapshot();
    store.removeItem("desconocido");
    expect(store.getSnapshot()).toBe(before);

    store.clear();
    expect(store.getSnapshot().items).toEqual([]);
    expect(store.getSnapshot().totalUnits).toBe(0);
    expect(store.getSnapshot().totalMinor).toBe(0);
    expect(data.has(cartStorageKey("lushop"))).toBe(false);
  });

  it("las funciones puras no mutan la lista original", () => {
    const original: CartItem[] = [{ ...shoeInput, qty: 1 }];

    expect(addItemToCart(original, shoeInput)).toEqual([{ ...shoeInput, qty: 2 }]);
    expect(incrementCartItem(original, shoeInput.id)).toEqual([{ ...shoeInput, qty: 2 }]);
    expect(incrementCartItem(original, "desconocido")).toBe(original);
    expect(decrementCartItem(original, shoeInput.id)).toBe(original);
    expect(removeCartItem(original, shoeInput.id)).toEqual([]);
    expect(removeCartItem(original, "desconocido")).toBe(original);
    expect(original).toEqual([{ ...shoeInput, qty: 1 }]);
  });
});

describe("tope de cantidad 99", () => {
  it("increment en 99 es no-op y desde 98 llega a 99", () => {
    const { storage } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });
    store.hydrate();
    store.clear();

    // Construye un carrito con qty 98 sin pasar por el tope.
    const store98 = createCartStore("lushop", {
      storage: createMemoryStorage({
        [cartStorageKey("lushop")]: JSON.stringify([seedItem({ qty: 98 })]),
      }).storage,
    });
    store98.hydrate();
    store98.increment(shoeInput.id);
    expect(store98.getSnapshot().items).toEqual([seedItem({ qty: 99 })]);

    const snapshotAtMax = store98.getSnapshot();
    const listener = vi.fn();
    store98.subscribe(listener);
    store98.increment(shoeInput.id);
    store98.addItem(shoeInput);
    expect(store98.getSnapshot()).toBe(snapshotAtMax);
    expect(store98.getSnapshot().items).toEqual([seedItem({ qty: 99 })]);
    expect(listener).not.toHaveBeenCalled();
  });

  it("addItem en 99 es no-op y no duplica el item", () => {
    const { storage, data } = createMemoryStorage({
      [cartStorageKey("lushop")]: JSON.stringify([seedItem({ qty: 99 })]),
    });
    const store = createCartStore("lushop", { storage });
    store.hydrate();

    store.addItem(shoeInput);
    expect(store.getSnapshot().items).toEqual([seedItem({ qty: 99 })]);
    expect(JSON.parse(data.get(cartStorageKey("lushop")) ?? "[]")).toEqual([
      seedItem({ qty: 99 }),
    ]);
  });

  it("addItem con qty agrega varias unidades, respeta el tope 99 y persiste una vez", () => {
    const { storage, data } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });
    const listener = vi.fn();
    store.subscribe(listener);

    store.addItem(shoeInput, 5);
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 5 }]);
    expect(listener).toHaveBeenCalledTimes(1);

    store.addItem(shoeInput, 4);
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 9 }]);

    store.addItem(shoeInput, 95);
    expect(store.getSnapshot().items).toEqual([{ ...shoeInput, qty: 99 }]);
    expect(JSON.parse(data.get(cartStorageKey("lushop")) ?? "[]")).toEqual([
      { ...shoeInput, qty: 99 },
    ]);

    const snapshotAtMax = store.getSnapshot();
    const beforeMaxCalls = listener.mock.calls.length;
    store.addItem(shoeInput, 10);
    expect(store.getSnapshot()).toBe(snapshotAtMax);
    expect(listener.mock.calls.length).toBe(beforeMaxCalls);

    // Un item nuevo con qty fuera de rango se clampa a [1, 99].
    store.addItem(bagInput, 150);
    expect(store.getSnapshot().items).toEqual([
      { ...shoeInput, qty: 99 },
      { ...bagInput, qty: 99 },
    ]);
    store.addItem(shoeInput, 0);
    expect(store.getSnapshot().items[0]).toEqual({ ...shoeInput, qty: 99 });
    expect(addItemToCart([], bagInput, 3)).toEqual([{ ...bagInput, qty: 3 }]);
  });
});

describe("selectores y totales en unidad mínima", () => {
  it("suma unidades y precio con datos concretos sin flotantes", () => {
    const items: CartItem[] = [
      { ...shoeInput, qty: 2 }, // 2 × 1200 = 2400
      { ...bagInput, qty: 1 }, // 1 × 500 = 500
    ];

    expect(selectTotalUnits(items)).toBe(3);
    expect(selectTotalMinor(items)).toBe(2900);
    expect(selectCartTotals(items)).toEqual({ totalUnits: 3, totalMinor: 2900 });
    expect(Number.isInteger(selectTotalMinor(items))).toBe(true);
  });

  it("soporta precio 0 y mantiene enteros exactos", () => {
    const items: CartItem[] = [
      { ...shoeInput, priceMinor: 0, qty: 99 },
      { ...bagInput, priceMinor: 333, qty: 3 },
    ];
    expect(selectCartTotals(items)).toEqual({ totalUnits: 102, totalMinor: 999 });
  });

  it("vacío suma 0", () => {
    expect(selectCartTotals([])).toEqual({ totalUnits: 0, totalMinor: 0 });
  });

  it("el snapshot del store refleja los totales tras las operaciones", () => {
    const { storage } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });

    store.addItem(shoeInput);
    store.addItem(shoeInput);
    store.addItem(bagInput);

    expect(store.getSnapshot().totalUnits).toBe(3);
    expect(store.getSnapshot().totalMinor).toBe(2900);
  });
});

describe("SSR-safe: servidor y primera pintura sin carrito", () => {
  function CartProbe({ slug }: { slug: string }) {
    const cart = useCart(slug);
    return createElement(
      "span",
      { "data-cart-probe": "true" },
      `${cart.items.length}|${cart.totalUnits}|${cart.totalMinor}`,
    );
  }

  it("renderiza 0 items en servidor", () => {
    const html = renderToStaticMarkup(createElement(CartProbe, { slug: "lushop" }));
    expect(html).toContain("0|0|0");
  });

  it("no accede a window/localStorage durante el render de servidor aunque haya carrito guardado", () => {
    const seeded = createMemoryStorage({
      [cartStorageKey("lushop")]: JSON.stringify([seedItem({ qty: 2 })]),
    });
    const previousWindow = (globalThis as { window?: unknown }).window;
    let localStorageAccessed = false;
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        get localStorage() {
          localStorageAccessed = true;
          return seeded.storage;
        },
      },
    });

    try {
      const html = renderToStaticMarkup(createElement(CartProbe, { slug: "lushop" }));
      expect(html).toContain("0|0|0");
      expect(localStorageAccessed).toBe(false);
      expect(seeded.calls.getItem).toBe(0);
    } finally {
      if (previousWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = previousWindow;
      }
    }
  });
});

describe("snapshot refresh from reconciliation (#95)", () => {
  it("refreshCartItems updates name, priceMinor, currency, and image while preserving id, slug, and qty", () => {
    const items: CartItem[] = [
      { ...shoeInput, qty: 3 },
      { ...bagInput, qty: 2 },
    ];
    const updated = refreshCartItems(items, [
      {
        id: shoeInput.id,
        name: "Zapato rojo edición",
        priceMinor: 1500,
        currency: "EUR",
        image: "https://bucket.example/media/shoe-v2.webp",
      },
    ]);

    expect(updated).toEqual([
      {
        id: shoeInput.id,
        slug: shoeInput.slug,
        name: "Zapato rojo edición",
        priceMinor: 1500,
        currency: "EUR",
        image: "https://bucket.example/media/shoe-v2.webp",
        qty: 3,
      },
      { ...bagInput, qty: 2 },
    ]);
    expect(items[0]?.name).toBe("Zapato rojo");
  });

  it("store.refreshItems persists fresh snapshot, recalculates totalMinor, and notifies subscribers", () => {
    const { storage, data } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });
    store.addItem(shoeInput, 2); // 2 * 1200 = 2400
    store.addItem(bagInput, 1); // 1 * 500 = 500

    const listener = vi.fn();
    store.subscribe(listener);

    store.refreshItems([
      {
        id: shoeInput.id,
        name: "Zapato actualizado",
        priceMinor: 1800,
        currency: "USD",
        image: null,
      },
    ]);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().totalMinor).toBe(1800 * 2 + 500);
    expect(store.getSnapshot().items[0]).toEqual({
      id: shoeInput.id,
      slug: shoeInput.slug,
      name: "Zapato actualizado",
      priceMinor: 1800,
      currency: "USD",
      image: null,
      qty: 2,
    });
    expect(JSON.parse(data.get(cartStorageKey("lushop")) ?? "[]")[0]).toEqual({
      id: shoeInput.id,
      slug: shoeInput.slug,
      name: "Zapato actualizado",
      priceMinor: 1800,
      currency: "USD",
      image: null,
      qty: 2,
    });
  });

  it("returns the exact same reference and skips persist/notify when nothing changed", () => {
    const { storage, calls } = createMemoryStorage();
    const store = createCartStore("lushop", { storage });
    store.addItem(shoeInput, 2);
    const beforeSnapshot = store.getSnapshot();
    const callsBefore = calls.setItem;
    const listener = vi.fn();
    store.subscribe(listener);

    expect(
      refreshCartItems(beforeSnapshot.items, [
        {
          id: shoeInput.id,
          name: shoeInput.name,
          priceMinor: shoeInput.priceMinor,
          currency: shoeInput.currency,
          image: shoeInput.image,
        },
        {
          id: "unknown-id",
          name: "Otro",
          priceMinor: 999,
          currency: "USD",
          image: null,
        },
      ]),
    ).toBe(beforeSnapshot.items);

    store.refreshItems([
      {
        id: shoeInput.id,
        name: shoeInput.name,
        priceMinor: shoeInput.priceMinor,
        currency: shoeInput.currency,
        image: shoeInput.image,
      },
    ]);

    expect(store.getSnapshot()).toBe(beforeSnapshot);
    expect(calls.setItem).toBe(callsBefore);
    expect(listener).not.toHaveBeenCalled();
  });

  it("ignores invalid refresh entries without corrupting existing items", () => {
    const items: CartItem[] = [{ ...shoeInput, qty: 2 }];
    const result = refreshCartItems(items, [
      {
        id: shoeInput.id,
        name: " ",
        priceMinor: 1500,
        currency: "USD",
        image: null,
      },
      {
        id: shoeInput.id,
        name: "Zapato",
        priceMinor: -10,
        currency: "USD",
        image: null,
      },
      {
        id: shoeInput.id,
        name: "Zapato",
        priceMinor: 12.5,
        currency: "USD",
        image: null,
      },
      {
        id: shoeInput.id,
        name: "Zapato",
        priceMinor: 1500,
        currency: "GBP" as CartItem["currency"],
        image: null,
      },
    ]);

    expect(result).toBe(items);
  });
});
