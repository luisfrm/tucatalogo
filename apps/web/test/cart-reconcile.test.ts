import { describe, expect, it } from "vitest";

import {
  applyCartReconciliation,
  cartItemStatusLabel,
  isCartItemAvailable,
  parseCartCheckResponse,
  selectAvailableCartItems,
} from "../app/lib/cart-reconcile";
import type { CartItem } from "../app/lib/cart-store";
import { cartCheckHref } from "../app/lib/urls";

const shoe: CartItem = {
  id: "prod-shoe",
  slug: "zapato-rojo",
  name: "Zapato rojo",
  priceMinor: 1200,
  currency: "USD",
  image: "https://bucket.example/media/shoe-thumb.webp",
  qty: 2,
};

const bag: CartItem = {
  id: "prod-bag",
  slug: "bolso-negro",
  name: "Bolso negro",
  priceMinor: 500,
  currency: "USD",
  image: null,
  qty: 1,
};

const missing: CartItem = {
  id: "prod-missing",
  slug: "viejo",
  name: "Producto viejo",
  priceMinor: 800,
  currency: "USD",
  image: null,
  qty: 1,
};

describe("parseCartCheckResponse (#95)", () => {
  it("accepts valid active, inactive, and deleted status items", () => {
    const payload = {
      items: [
        {
          id: "prod-shoe",
          status: "active",
          name: "Zapato rojo",
          priceMinor: 1500,
          currency: "USD",
          image: {
            id: "img-1",
            alt: "Zapato",
            width: 800,
            height: 1000,
            sortOrder: 0,
            fullUrl: "https://bucket.example/media/full.webp",
            thumbUrl: "https://bucket.example/media/thumb.webp",
          },
        },
        { id: "prod-bag", status: "inactive" },
        { id: "prod-missing", status: "deleted" },
      ],
    };

    expect(parseCartCheckResponse(payload)).toEqual(payload);
  });

  it("rejects null, error envelopes, non-arrays, and malformed items", () => {
    const invalidPayloads: unknown[] = [
      null,
      undefined,
      "ok",
      { error: { code: "SERVICE_UNAVAILABLE" } },
      { items: "not-an-array" },
      { items: [{ id: "", status: "deleted" }] },
      { items: [{ id: "p1", status: "unknown" }] },
      { items: [{ id: "p1", status: "active" }] },
      {
        items: [
          {
            id: "p1",
            status: "active",
            name: "",
            priceMinor: 100,
            currency: "USD",
            image: null,
          },
        ],
      },
      {
        items: [
          {
            id: "p1",
            status: "active",
            name: "Producto",
            priceMinor: -1,
            currency: "USD",
            image: null,
          },
        ],
      },
      {
        items: [
          {
            id: "p1",
            status: "active",
            name: "Producto",
            priceMinor: 100,
            currency: "XYZ",
            image: null,
          },
        ],
      },
      {
        items: [
          {
            id: "p1",
            status: "active",
            name: "Producto",
            priceMinor: 100,
            currency: "USD",
            image: { thumbUrl: 123 },
          },
        ],
      },
    ];

    for (const payload of invalidPayloads) {
      expect(parseCartCheckResponse(payload), JSON.stringify(payload)).toBeNull();
    }
  });
});

describe("applyCartReconciliation & availability selectors (#95)", () => {
  it("maps statuses and produces refreshes only for changed active items", () => {
    const response = parseCartCheckResponse({
      items: [
        {
          id: "prod-shoe",
          status: "active",
          name: "Zapato rojo v2",
          priceMinor: 1400,
          currency: "USD",
          image: {
            id: "img-2",
            alt: "Zapato v2",
            width: 800,
            height: 1000,
            sortOrder: 0,
            fullUrl: "https://bucket.example/media/full-v2.webp",
            thumbUrl: "https://bucket.example/media/thumb-v2.webp",
          },
        },
        { id: "prod-bag", status: "inactive" },
        { id: "prod-missing", status: "deleted" },
      ],
    });

    expect(response).not.toBeNull();
    const outcome = applyCartReconciliation([shoe, bag, missing], response!);

    expect(outcome.availability).toEqual({
      "prod-shoe": "active",
      "prod-bag": "inactive",
      "prod-missing": "deleted",
    });
    expect(outcome.refreshes).toEqual([
      {
        id: "prod-shoe",
        name: "Zapato rojo v2",
        priceMinor: 1400,
        currency: "USD",
        image: "https://bucket.example/media/thumb-v2.webp",
      },
    ]);
  });

  it("emits no refreshes when active item snapshot already matches", () => {
    const response = parseCartCheckResponse({
      items: [
        {
          id: "prod-shoe",
          status: "active",
          name: shoe.name,
          priceMinor: shoe.priceMinor,
          currency: shoe.currency,
          image: {
            id: "img-1",
            alt: "Zapato",
            width: 800,
            height: 1000,
            sortOrder: 0,
            fullUrl: "https://bucket.example/media/shoe-full.webp",
            thumbUrl: shoe.image!,
          },
        },
      ],
    });

    const outcome = applyCartReconciliation([shoe], response!);
    expect(outcome.availability).toEqual({ "prod-shoe": "active" });
    expect(outcome.refreshes).toEqual([]);
  });

  it("excludes inactive and deleted items from available items while keeping unchecked items usable", () => {
    const availability = {
      "prod-shoe": "active",
      "prod-bag": "inactive",
      "prod-missing": "deleted",
    } as const;

    expect(isCartItemAvailable("prod-shoe", availability)).toBe(true);
    expect(isCartItemAvailable("prod-bag", availability)).toBe(false);
    expect(isCartItemAvailable("prod-missing", availability)).toBe(false);
    expect(isCartItemAvailable("prod-unchecked", availability)).toBe(true);

    expect(selectAvailableCartItems([shoe, bag, missing], availability)).toEqual([shoe]);
    expect(selectAvailableCartItems([shoe, bag, missing], {})).toEqual([shoe, bag, missing]);
  });

  it("formats status labels in Spanish", () => {
    expect(cartItemStatusLabel("inactive")).toBe("No disponible");
    expect(cartItemStatusLabel("deleted")).toBe("Producto eliminado");
    expect(cartItemStatusLabel("active")).toBeNull();
    expect(cartItemStatusLabel(undefined)).toBeNull();
  });
});

describe("cartCheckHref (#95)", () => {
  it("builds same-origin /cart-check URL with ids and optional dev siteId", () => {
    expect(cartCheckHref(["p1", "p2"])).toBe("/cart-check?ids=p1%2Cp2");
    expect(cartCheckHref(["p1", "p2"], { siteId: "luna" })).toBe(
      "/cart-check?ids=p1%2Cp2&siteId=luna",
    );
  });
});
