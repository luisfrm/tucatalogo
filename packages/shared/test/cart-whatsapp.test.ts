import { describe, expect, it } from "vitest";

import {
  buildCartWhatsappMessage,
  buildCartWhatsappUrl,
  calculateCartTotalMinor,
} from "../src/libs/cart-whatsapp";
import { formatPriceMinor } from "../src/libs/price";

describe("calculateCartTotalMinor", () => {
  it("calculates exact integer totals without floating-point arithmetic", () => {
    expect(
      calculateCartTotalMinor([
        { qty: 2, name: "Sandalia", priceMinor: 1999, currency: "USD" },
        { qty: 3, name: "Media", priceMinor: 333, currency: "USD" },
      ]),
    ).toBe(4997);

    expect(
      calculateCartTotalMinor([
        { qty: 1, name: "Muestra", priceMinor: 0, currency: "USD" },
      ]),
    ).toBe(0);

    expect(
      calculateCartTotalMinor([
        { qty: 3, name: "Accesorio", priceMinor: 33, currency: "USD" },
      ]),
    ).toBe(99);

    expect(
      calculateCartTotalMinor([
        { qty: 1, name: "A", priceMinor: 10, currency: "USD" },
        { qty: 1, name: "B", priceMinor: 20, currency: "USD" },
      ]),
    ).toBe(30);
  });

  it("returns null for empty carts, invalid numbers, mixed currencies, or overflow", () => {
    expect(calculateCartTotalMinor([])).toBeNull();
    expect(
      calculateCartTotalMinor([{ qty: 0, name: "A", priceMinor: 100, currency: "USD" }]),
    ).toBeNull();
    expect(
      calculateCartTotalMinor([{ qty: -1, name: "A", priceMinor: 100, currency: "USD" }]),
    ).toBeNull();
    expect(
      calculateCartTotalMinor([{ qty: 1.5, name: "A", priceMinor: 100, currency: "USD" }]),
    ).toBeNull();
    expect(
      calculateCartTotalMinor([{ qty: 1, name: "A", priceMinor: -10, currency: "USD" }]),
    ).toBeNull();
    expect(
      calculateCartTotalMinor([{ qty: 1, name: "A", priceMinor: 10.5, currency: "USD" }]),
    ).toBeNull();
    expect(
      calculateCartTotalMinor([
        { qty: 1, name: "A", priceMinor: 100, currency: "USD" },
        { qty: 1, name: "B", priceMinor: 100, currency: "EUR" },
      ]),
    ).toBeNull();
    expect(
      calculateCartTotalMinor([
        { qty: Number.MAX_SAFE_INTEGER, name: "A", priceMinor: 2, currency: "USD" },
      ]),
    ).toBeNull();
  });
});

describe("buildCartWhatsappMessage", () => {
  it("formats the Spanish cart order message with unit prices and integer total", () => {
    const message = buildCartWhatsappMessage({
      storeName: "Zapatería Luna",
      items: [
        { qty: 2, name: "Sandalia roja", priceMinor: 2500, currency: "USD" },
        { qty: 1, name: "Bota negra", priceMinor: 4200, currency: "USD" },
      ],
    });

    expect(message).toBe(
      [
        "Hola Zapatería Luna, quiero hacer este pedido:",
        `2 × Sandalia roja — ${formatPriceMinor(2500, "USD")}`,
        `1 × Bota negra — ${formatPriceMinor(4200, "USD")}`,
        `Total: ${formatPriceMinor(9200, "USD")}`,
      ].join("\n"),
    );
  });

  it("supports COP, EUR, and custom locale formatting", () => {
    const copMessage = buildCartWhatsappMessage({
      storeName: "  Tienda Sol  ",
      items: [{ qty: 3, name: "  Labial  ", priceMinor: 150000, currency: "COP" }],
      locale: "es-CO",
    });

    expect(copMessage).toBe(
      [
        "Hola Tienda Sol, quiero hacer este pedido:",
        `3 × Labial — ${formatPriceMinor(150000, "COP", "es-CO")}`,
        `Total: ${formatPriceMinor(450000, "COP", "es-CO")}`,
      ].join("\n"),
    );

    const eurMessage = buildCartWhatsappMessage({
      storeName: "Boutique",
      items: [{ qty: 2, name: "Crema", priceMinor: 1299, currency: "EUR" }],
      locale: "es-ES",
    });

    expect(eurMessage).toBe(
      [
        "Hola Boutique, quiero hacer este pedido:",
        `2 × Crema — ${formatPriceMinor(1299, "EUR", "es-ES")}`,
        `Total: ${formatPriceMinor(2598, "EUR", "es-ES")}`,
      ].join("\n"),
    );
  });

  it("returns null for empty items, blank storeName, blank item name, or invalid quantities", () => {
    expect(buildCartWhatsappMessage({ storeName: "Luna", items: [] })).toBeNull();
    expect(
      buildCartWhatsappMessage({
        storeName: "   ",
        items: [{ qty: 1, name: "Sandalia", priceMinor: 1000, currency: "USD" }],
      }),
    ).toBeNull();
    expect(
      buildCartWhatsappMessage({
        storeName: "Luna",
        items: [{ qty: 1, name: "   ", priceMinor: 1000, currency: "USD" }],
      }),
    ).toBeNull();
    expect(
      buildCartWhatsappMessage({
        storeName: "Luna",
        items: [{ qty: 0, name: "Sandalia", priceMinor: 1000, currency: "USD" }],
      }),
    ).toBeNull();
  });
});

describe("buildCartWhatsappUrl", () => {
  it("builds a wa.me URL with normalized digits and encodeURIComponent message", () => {
    const input = {
      whatsappNumber: "+58 412-1234567",
      storeName: "Tienda A&B? #1 100% Café",
      items: [
        { qty: 2, name: "Sandalia & Tacón", priceMinor: 2500, currency: "USD" as const },
      ],
    };

    const expectedMessage = buildCartWhatsappMessage(input)!;
    const url = buildCartWhatsappUrl(input);

    expect(url).toBe(`https://wa.me/584121234567?text=${encodeURIComponent(expectedMessage)}`);
    expect(decodeURIComponent(url!.split("?text=")[1]!)).toBe(expectedMessage);
  });

  it("returns null when whatsappNumber is missing or empty, or cart is empty", () => {
    const items = [{ qty: 1, name: "Sandalia", priceMinor: 2500, currency: "USD" as const }];

    expect(buildCartWhatsappUrl({ whatsappNumber: null, storeName: "Luna", items })).toBeNull();
    expect(buildCartWhatsappUrl({ whatsappNumber: undefined, storeName: "Luna", items })).toBeNull();
    expect(buildCartWhatsappUrl({ whatsappNumber: "", storeName: "Luna", items })).toBeNull();
    expect(buildCartWhatsappUrl({ whatsappNumber: "   ", storeName: "Luna", items })).toBeNull();
    expect(buildCartWhatsappUrl({ whatsappNumber: "+++", storeName: "Luna", items })).toBeNull();
    expect(
      buildCartWhatsappUrl({ whatsappNumber: "584121234567", storeName: "Luna", items: [] }),
    ).toBeNull();
  });
});
