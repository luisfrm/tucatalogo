import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CartFabButton, cartFabLabel } from "../app/components/cart-fab";
import { StorefrontCart } from "../app/components/cart-sheet";
import type { StoreSummary } from "../app/lib/store-context";

import webPackageSource from "../package.json?raw";
import cartFabSource from "../app/components/cart-fab.tsx?raw";
import cartSheetSource from "../app/components/cart-sheet.tsx?raw";
import rootSource from "../app/root.tsx?raw";

const outsideWebSources = import.meta.glob<string>(
  [
    "../../commercial/app/**/*.{ts,tsx}",
    "../../console/app/**/*.{ts,tsx}",
    "../../api/src/**/*.ts",
    "../../../packages/*/src/**/*.{ts,tsx}",
    "../../../packages/*/package.json",
  ],
  { query: "?raw", import: "default", eager: true },
);

const uiPackageSource =
  Object.entries(outsideWebSources).find(([file]) =>
    file.endsWith("packages/ui/package.json"),
  )?.[1] ?? "";

const uiButtonSource =
  Object.entries(outsideWebSources).find(([file]) =>
    file.endsWith("packages/ui/src/button.tsx"),
  )?.[1] ?? "";

const lockfileSource =
  Object.values(
    import.meta.glob<string>("../../../pnpm-lock.yaml", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  )[0] ?? "";

const baseStore: StoreSummary = {
  slug: "luna",
  name: "Luna",
  logoUrl: null,
  faviconUrl: null,
  appleTouchIconUrl: null,
  currency: "USD",
  hasWhatsapp: false,
  whatsappNumber: null,
  address: null,
  phone: null,
  bio: null,
};

describe("dependencia de iconos Tabler en apps/web (#94)", () => {
  it("fija @tabler/icons-react con versión exacta y lockfile actualizado, sin imports fuera de apps/web", () => {
    const webPackage = JSON.parse(webPackageSource) as {
      dependencies: Record<string, string>;
    };
    const version = webPackage.dependencies["@tabler/icons-react"];

    expect(version).toBeDefined();
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(version).not.toBe("latest");

    expect(uiPackageSource).not.toContain("@tabler/icons-react");
    expect(lockfileSource).toContain("@tabler/icons-react");
    expect(lockfileSource).toContain(`@tabler/icons-react@${version}`);

    expect(Object.keys(outsideWebSources).some((file) => file.includes("packages/ui/src"))).toBe(
      true,
    );
    for (const [file, source] of Object.entries(outsideWebSources)) {
      if (file.endsWith(".json")) continue;
      expect(source, file).not.toContain("@tabler/icons-react");
    }

    // Los iconos siguen siendo ReactNode en packages/ui (sin dependencia de iconos).
    expect(uiButtonSource).toContain("ReactNode");
    expect(uiButtonSource).not.toContain("@tabler/icons-react");
  });

  it("usa iconos de Tabler en el FAB y la hoja (bolsa, X, stepper, papelera y WhatsApp)", () => {
    for (const icon of [
      "IconShoppingBag",
      "IconX",
      "IconPlus",
      "IconMinus",
      "IconTrash",
      "IconBrandWhatsapp",
    ]) {
      expect(cartFabSource + cartSheetSource, icon).toContain(icon);
    }
    expect(cartFabSource + cartSheetSource).toContain('from "@tabler/icons-react"');
  });
});

describe("FAB del carrito (#94)", () => {
  it("construye el aria-label con la cantidad solo cuando hay unidades", () => {
    expect(cartFabLabel(0)).toBe("Ver carrito");
    expect(cartFabLabel(1)).toBe("Ver carrito, 1 artículo");
    expect(cartFabLabel(5)).toBe("Ver carrito, 5 artículos");
  });

  it("con N unidades pinta el badge sobre --color-danger y el aria-label con cantidad", () => {
    const html = renderToStaticMarkup(createElement(CartFabButton, { totalUnits: 5 }));

    expect(html).toContain('aria-label="Ver carrito, 5 artículos"');
    expect(html).toContain("fixed");
    expect(html).toContain("right-4");
    expect(html).toContain("bottom-4");
    expect(html).toContain("z-40");
    expect(html).toContain("size-14");
    expect(html).toContain("bg-[var(--color-danger)]");
    expect(html).toContain("text-[var(--color-text-inverse)]");
    expect(html).toContain(">5</span>");
    expect(html).toContain("tabler-icon-shopping-bag");
    expect(html).not.toContain("z-50");
    expect(html).not.toContain("z-[60]");
  });

  it("lleva el ribete sutil border-border del tema sobre el borde de Button (#121)", () => {
    const html = renderToStaticMarkup(createElement(CartFabButton, { totalUnits: 2 }));
    const tag = html.match(/<button[^>]*aria-label="Ver carrito, 2 artículos"[^>]*>/)?.[0] ?? "";

    expect(tag).toContain("border-border");
    expect(tag).toContain("border-[length:var(--border-width)]");
    expect(tag).not.toContain("border-transparent");
    expect(tag).toContain("rounded-full");
    expect(tag).toContain("size-14");
    expect(tag).toContain("shadow-[var(--shadow-lg)]");
    expect(cartFabSource).toContain("border-border");
    // El borde se resuelve en el className del FAB, sin tocar packages/ui.
    expect(uiButtonSource).toContain("border-transparent");
  });

  it("con 0 unidades no pinta badge y el aria-label no anuncia cantidades", () => {
    const html = renderToStaticMarkup(createElement(CartFabButton, { totalUnits: 0 }));

    expect(html).toContain('aria-label="Ver carrito"');
    expect(html).not.toContain("artículo");
    expect(html).not.toContain("bg-[var(--color-danger)]");
    expect(html).not.toContain("data-cart-badge");
  });

  it("la primera pintura SSR del storefront no depende del carrito (sin badge ni hoja)", () => {
    const html = renderToStaticMarkup(
      createElement(StorefrontCart, { store: baseStore, siteId: null }),
    );

    expect(html).toContain('aria-label="Ver carrito"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("artículo");
    expect(html).not.toContain("Mi carrito");
  });
});

describe("montaje del FAB en root y mecanismo de apertura reutilizable (#94)", () => {
  it("root monta StorefrontCart solo en la rama storefront con tienda", () => {
    expect(rootSource).toContain('from "~/components/cart-sheet"');
    expect(rootSource).toContain("<StorefrontCart");
    expect(rootSource).toContain('data.surface === "panel-admin"');
  });

  it("la hoja se abre con Dialog side=right y trigger Radix para devolver el foco al FAB", () => {
    expect(cartSheetSource).toContain("useCartSheetOpen");
    expect(cartSheetSource).toContain("setCartSheetOpen");
    expect(cartSheetSource).toContain("<Dialog");
    expect(cartSheetSource).toContain("DialogTrigger");
    expect(cartSheetSource).toContain('side="right"');
    expect(cartSheetSource).toContain("w-[88%] max-w-[22rem]");
    expect(cartSheetSource).not.toContain("w-full max-w-sm");
    expect(cartSheetSource).toContain("data-[state=open]:animate-drawer-in");
    expect(cartSheetSource).toContain("data-[state=closed]:animate-drawer-out");
    expect(cartSheetSource).not.toContain("animate-modal-dialog");
    expect(cartSheetSource).toContain("motion-reduce:animate-none!");
    expect(cartSheetSource).not.toMatch(/motion-reduce:animate-none(?![\w!])/);
    expect(cartSheetSource).toContain("useCart(");
    expect(cartSheetSource).toContain("closeCartSheet");
  });
});
