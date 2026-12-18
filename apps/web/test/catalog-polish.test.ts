import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { PublicCategory } from "@tucatalogo/types";

import catalogoSource from "../app/routes/catalogo.tsx?raw";
import productSource from "../app/routes/product.tsx?raw";
import sidebarSource from "../app/components/catalog-filters-sidebar.tsx?raw";
import sortSource from "../app/components/catalog-sort.tsx?raw";
import modalSource from "../app/components/mobile-filter-modal.tsx?raw";
import shellSource from "../app/components/storefront-shell.tsx?raw";
import mobileNavSource from "../app/components/mobile-nav-menu.tsx?raw";
import emptyStateSource from "../app/components/empty-state.tsx?raw";
import productCardSource from "../app/components/product-card.tsx?raw";
import categoryChipsSource from "../app/lib/category-chips.ts?raw";

import { CatalogFiltersSidebar } from "../app/components/catalog-filters-sidebar";
import { ColorModeToggle } from "../app/components/color-mode-toggle";
import { CategoryChip, EmptyState } from "../app/components/empty-state";
import { MobileFilterModal } from "../app/components/mobile-filter-modal";
import { Pagination } from "../app/components/pagination";
import { ProductCard } from "../app/components/product-card";
import { StorefrontShell } from "../app/components/storefront-shell";
import type { StoreSummary } from "../app/lib/store-context";
import type { CatalogQuery } from "../app/lib/urls";

type RouterElement = ReactElement;

function renderRoute(path: string, element: RouterElement): string {
  const router = createMemoryRouter([{ path, element }], { initialEntries: [path] });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

const categories = [
  { slug: "ojos", label: "Ojos", productCount: 2 },
];
const publicCategories: PublicCategory[] = [
  { id: "cat-1", slug: "ojos", name: "Ojos", productCount: 2, sortOrder: 0 },
];

const baseQuery: CatalogQuery = {
  category: null,
  q: null,
  maxPrice: null,
  page: 1,
  sort: "default",
};

const baseStore: StoreSummary = {
  slug: "lushop",
  name: "LuShop",
  logoUrl: null,
  faviconUrl: null,
  appleTouchIconUrl: null,
  currency: "USD",
  hasWhatsapp: true,
  whatsappNumber: "584121234567",
  address: null,
  phone: null,
  bio: null,
};

function shellHtml(store: StoreSummary = baseStore): string {
  return renderRoute(
    "/catalogo",
    createElement(StorefrontShell, {
      store,
      categories: publicCategories,
      mode: "light",
      siteId: null,
      children: createElement("p", null, "Contenido"),
    }),
  );
}

function footerOf(html: string): string {
  const match = html.match(/<footer[\s\S]*<\/footer>/);
  return match?.[0] ?? "";
}

describe("cabecera y chips del catálogo (#24)", () => {
  it("el H1 es siempre Catálogo y el title SEO conserva categoría y tienda", () => {
    expect(catalogoSource).toMatch(/id="catalogo-titulo"[\s\S]{0,200}>\s*Catálogo\s*</);
    expect(catalogoSource).not.toContain("Catálogo de ${storeName}");
    expect(catalogoSource).not.toContain("{activeCategory ? activeCategory.label");
    // SEO sin cambios: mantiene categoría/tienda.
    expect(catalogoSource).toContain("`${activeCategory.label} · ${store.name}`");
    expect(catalogoSource).toContain("`${store.name} · Catálogo`");
  });

  it("chips unificados: min-h-8, borde border, activo sin borde, hover surface-container-high y label-md", () => {
    const inactive = renderRoute(
      "/catalogo",
      createElement(CategoryChip, {
        to: "/catalogo?category=ojos",
        active: false,
        children: "Ojos",
      }),
    );
    expect(inactive).toContain("min-h-8");
    expect(inactive).toContain("px-4");
    expect(inactive).toContain("py-1");
    expect(inactive).toContain("rounded-full");
    expect(inactive).toContain("border-border");
    expect(inactive).not.toContain("border-strong");
    expect(inactive).toContain("hover:bg-surface-container-high");
    expect(inactive).toContain("text-xs");
    expect(inactive).toContain("font-semibold");
    expect(inactive).toContain("tracking-[0.3px]");
    expect(inactive).toContain("focus-visible:ring-2");
    expect(inactive).not.toContain('aria-current="page"');

    const active = renderRoute(
      "/catalogo",
      createElement(CategoryChip, { to: "/catalogo", active: true, children: "Todos" }),
    );
    expect(active).toContain('aria-current="page"');
    expect(active).toContain("bg-primary");
    expect(active).toContain("text-on-primary");
    expect(active).not.toContain("border-border");
    expect(active).not.toContain("border-[length");
  });

  it("sidebar, chips móviles y radios del modal comparten la variante de chip y gap de 4px", () => {
    expect(categoryChipsSource).toContain("categoryChipVariants");
    expect(categoryChipsSource).toContain("min-h-8");
    expect(categoryChipsSource).toContain("hover:bg-surface-container-high");
    for (const source of [emptyStateSource, sidebarSource, modalSource]) {
      expect(source).toContain("categoryChipVariants");
      expect(source).toContain('from "~/lib/category-chips"');
    }
    expect(catalogoSource).toContain('aria-label="Categorías"');
    expect(catalogoSource).toMatch(/<ul className="flex gap-1[^"]*overflow-x-auto/);
    expect(sidebarSource).toMatch(/<ul className="flex flex-wrap gap-1"/);
    expect(modalSource).toMatch(/className="flex flex-wrap gap-1"/);
  });

  it("cabecera: H1 24/30 móvil y 34/42 sm, sin borde inferior y con gap de 16px", () => {
    expect(catalogoSource).toContain("text-[24px]");
    expect(catalogoSource).toContain("leading-[30px]");
    expect(catalogoSource).toContain("sm:text-[34px]");
    expect(catalogoSource).toContain("sm:leading-[42px]");
    expect(catalogoSource).not.toContain("border-b-[length:var(--border-width)] border-border pb-5");
    expect(catalogoSource).toContain("flex w-full max-w-7xl flex-col gap-4");
  });

  it("Filtros está en la fila del título a la derecha; badge, borde border y radio 12px", () => {
    expect(catalogoSource).toMatch(/flex items-end justify-between/);
    const html = renderRoute(
      "/catalogo",
      createElement(MobileFilterModal, {
        categories,
        query: { ...baseQuery, category: "ojos", maxPrice: 4200 },
        siteId: null,
        currency: "USD",
      }),
    );
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("lg:hidden");
    expect(html).toContain("min-h-10");
    expect(html).toContain("bg-surface-2");
    expect(html).toContain("border-border");
    expect(html).not.toContain("border-strong");
    expect(html).toContain("rounded-[var(--radius-search");
    expect(html).toContain("text-xs");
    expect(html).toContain("font-semibold");
    expect(html).toContain("tracking-[0.3px]");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain(">2</span>");
  });
});

describe("orden, toggle y navegación del shell (#24)", () => {
  it("Ordenar solo se muestra en escritorio y dentro del modal móvil conserva el borrador", () => {
    expect(catalogoSource).toMatch(/hidden lg:block[\s\S]{0,120}<CatalogSort/);
    expect(sortSource).toContain("preventScrollReset: true");
    expect(modalSource).toContain("draftSort");
    expect(modalSource).toContain("setDraftSort(query.sort)");
    expect(modalSource).toContain("sortFilterOptions");
    expect(modalSource).toContain("Categoría, precio máximo y orden");
    expect(modalSource).toContain("setDraftSort");
    expect(modalSource).toMatch(/handleApply[\s\S]*sort: draftSort/);
  });

  it("toggle de modo solo icono, conserva aria-label, POST y target >=40px", () => {
    const html = renderRoute(
      "/catalogo",
      createElement(ColorModeToggle, { mode: "light" }),
    );
    expect(html).toContain('aria-label="Activar modo oscuro"');
    expect(html).toContain('action="/color-mode"');
    expect(html).toContain('name="color_mode"');
    expect(html).toContain('name="redirectTo"');
    expect(html).toContain("size-11");
    expect(html).toContain("sm:size-10");
    expect(html).toContain("focus-visible:ring-2");
    expect(html).not.toContain(">Modo oscuro<");
    expect(html).not.toContain(">Modo claro<");

    // El mismo control sirve al panel con su propia action y cookie (#40).
    const panelHtml = renderRoute(
      "/panel-admin/productos",
      createElement(ColorModeToggle, { mode: "dark", action: "/panel-admin/mode" }),
    );
    expect(panelHtml).toContain('action="/panel-admin/mode"');
    expect(panelHtml).toContain('value="light"');
    expect(panelHtml).toContain('aria-label="Activar modo claro"');
    expect(panelHtml).toContain("size-11");
    expect(panelHtml).not.toContain(">Modo claro<");
  });

  it("sin hamburguesa en el shell y patrón extraído a mobile-nav-menu sin montar", () => {
    const html = shellHtml();
    expect(html).not.toContain("Abrir menú de navegación");
    expect(html).not.toContain("Menú móvil");
    expect(shellSource).not.toContain("Dialog");
    expect(shellSource).not.toContain("menuOpen");
    expect(mobileNavSource).toContain("Dialog");
    expect(mobileNavSource).toContain("Menú móvil");
    expect(mobileNavSource).toContain("Abrir menú de navegación");
    expect(mobileNavSource).toContain('import { Link } from "react-router"');
    expect(mobileNavSource).toContain("<Link");
    expect(mobileNavSource).not.toContain("<a ");
    expect(mobileNavSource).not.toContain("productCount");
  });

  it("nav superior sin Inicio/Catálogo y marca enlazando a la home", () => {
    const html = shellHtml();
    expect(html).not.toContain("Navegación principal");
    expect(html).not.toContain(">Inicio<");
    expect(html).toContain("LuShop");
    expect(html).toMatch(/<header[\s\S]*<a[^>]*href="\/"[\s\S]*LuShop/);
  });

  it("footer sin enlaces Inicio/Catálogo sueltos: marca, contacto, categorías, copyright y moneda", () => {
    const html = shellHtml({
      ...baseStore,
      logoUrl: "https://example.test/logo.webp",
      bio: "Sandalias y accesorios",
      address: "Calle 1",
      phone: "+52 55 0000 0000",
    });
    const footer = footerOf(html);
    expect(footer).not.toContain(">Inicio<");
    expect(footer).not.toContain(">Catálogo</a>");
    expect(footer).toContain("LuShop");
    expect(footer).toContain("Sandalias y accesorios");
    expect(footer).toContain("Calle 1");
    expect(footer).toContain("+52 55 0000 0000");
    expect(footer).toContain("Ojos");
    expect(footer).toContain(`© ${new Date().getFullYear()} LuShop`);
    expect(footer).toContain("Precios en USD");
    expect(shellSource).not.toContain("mt-14");

    const plain = footerOf(shellHtml());
    expect(plain).not.toContain("Sandalias y accesorios");
    expect(plain).not.toContain("Calle 1");
    expect(plain).not.toContain("Sin dirección");
  });

  it("buscador del navbar con lupa, sin botón submit, X solo con texto, placeholder genérico y radio 12px", () => {
    const html = shellHtml();
    const form = html.match(/<form[^>]*role="search"[\s\S]*?<\/form>/)?.[0] ?? "";
    expect(form).not.toBe("");
    // Sin texto en la URL solo está la lupa; la X aparece cuando hay valor.
    expect(form.match(/<svg/g)?.length ?? 0).toBe(1);
    expect(form).not.toContain("<button");
    expect(form).not.toContain('type="submit"');
    expect(form).toContain('placeholder="Buscar productos..."');
    expect(form).not.toContain("labial");
    expect(form).toContain("var(--radius-search");
    expect(shellSource).toContain('type="button"');
    expect(shellSource).toContain('aria-label="Limpiar búsqueda"');
    expect(shellSource).toContain('const onCatalogPage = location.pathname === "/catalogo"');
    expect(shellSource).toContain("preventScrollReset={onCatalogPage}");
  });

  it("header sólido y barra de contacto alineada con iconos de 14px", () => {
    const html = shellHtml({
      ...baseStore,
      address: "Calle 1",
      phone: "+52 55 0000 0000",
    });
    expect(html).toContain("bg-bg");
    expect(html).not.toContain("bg-bg/95");
    expect(html).not.toContain("backdrop-blur");
    expect(shellSource).toContain("size-3.5");
    expect(shellSource).not.toContain("size-4 shrink-0 text-accent");
    expect(shellSource).toContain("justify-between");
  });
});

describe("filtros, precio máximo y cards (#24)", () => {
  it("sidebar: radio 12px, paddings/gaps 24px, separador y un solo label de Precio máximo", () => {
    const html = renderRoute(
      "/catalogo",
      createElement(CatalogFiltersSidebar, {
        categories,
        query: baseQuery,
        siteId: null,
        currency: "USD",
      }),
    );
    expect(html).toContain("rounded-[var(--radius-md)]");
    expect(html).toContain("p-6");
    expect(html).toContain("gap-6");
    expect(html).toContain("bg-surface-2");
    expect(html).toContain("border-t-[length:var(--border-width)]");
    expect(html.match(/Precio máximo \(USD\)/g)?.length ?? 0).toBe(1);
    expect(html).not.toContain(">Precio máximo</h3>");
    expect(html).toContain('placeholder="Ej. 50"');
    expect(html).not.toContain("Aplicar");
    expect(html).toContain("var(--radius-input");
    expect(html).toContain("border-[var(--color-border)]");
    expect(html).toContain("data-preserves-pending-max-price");
    expect(sidebarSource).toContain("onBlur");
    expect(sidebarSource).toContain("maxPriceInputMatchesApplied");
    expect(sidebarSource).toContain("preventScrollReset: true");
    expect(sidebarSource).toContain("relatedTarget");
    expect(sidebarSource).toContain("isMaxPricePreservingTarget");
    expect(sidebarSource).not.toContain("isInteractiveFilterTarget");
    expect(sidebarSource).toContain("effectiveMaxPrice");
  });

  it("el sidebar limpia el pendiente si el valor escrito es inválido (N2)", () => {
    expect(sidebarSource).toMatch(
      /if \(!result\.ok\) \{\s*setMaxPriceError\(result\.error\);\s*setPendingMaxPrice\(undefined\);\s*return;/,
    );
  });

  it("la paginación conserva maxPrice, categoría, búsqueda y orden en sus enlaces", () => {
    const html = renderRoute(
      "/catalogo",
      createElement(Pagination, {
        page: 1,
        pageSize: 24,
        total: 50,
        query: { category: "ojos", q: "labial", maxPrice: 5000, sort: "price-desc" },
        siteId: null,
      }),
    );
    const decoded = html.replaceAll("&amp;", "&");
    expect(decoded).toContain(
      'href="/catalogo?category=ojos&q=labial&maxPrice=5000&sort=price-desc&page=2"',
    );
  });

  it("Precio máximo: Enter/blur aplican solo si cambió; inválido muestra error accesible", () => {
    expect(sidebarSource).toMatch(/onSubmit=\{handleMaxPriceSubmit\}/);
    expect(sidebarSource).toContain("navigate(");
    expect(sidebarSource).toContain("error={maxPriceError}");
    expect(sidebarSource).toContain("invalid={Boolean(maxPriceError)}");
    expect(modalSource).toContain("error={maxPriceError}");
    expect(modalSource).toContain("invalid={Boolean(maxPriceError)}");
    expect(modalSource).toContain("Limpiar");
    expect(modalSource).toContain("Cancelar");
    expect(modalSource).toContain("Aplicar");
  });

  const cardProduct = {
    id: "p1",
    name: "Botas",
    slug: "botas",
    priceMinor: 4200,
    currency: "USD" as const,
    categorySlug: "ojos" as string | null,
    sortOrder: 0,
    image: null,
    whatsappUrl: null,
    priceLabel: "42,00 US$",
  };
  const cardImage = {
    id: "img1",
    alt: "Botas",
    width: 1200,
    height: 1500,
    sortOrder: 0,
    fullUrl: "https://bucket.tucatalogo.live/full.webp",
    thumbUrl: "https://bucket.tucatalogo.live/thumb.webp",
  };

  it("cards planas con inset, imagen al radio de la card y tokens semánticos", () => {
    const html = renderRoute(
      "/producto/botas",
      createElement(ProductCard, {
        product: cardProduct,
        siteId: null,
        storeSlug: "lushop",
        categoryLabel: "Ojos",
      }),
    );
    expect(html).not.toContain("shadow");
    expect(html).not.toContain("hover:shadow-md");
    expect(html).not.toContain("hover:-translate-y-0.5");
    expect(html).not.toContain("scale-[1.03]");
    expect(html).not.toContain("uppercase");
    expect(html).toContain("hover:border-primary");
    expect(html).toContain("rounded-[var(--radius-card)]");
    expect(html).toMatch(
      /overflow-hidden rounded-\[var\(--radius-card\)\] bg-surface-container/,
    );
    expect(html).toContain("font-body");
    expect(html).not.toContain("font-heading");
    expect(html).toContain("text-price");
    expect(html).toContain("tabular-nums");
    expect(html).toContain("p-2");
    expect(html).toContain("sm:p-3");
    expect(html).not.toContain("sm:p-4");
    expect(productCardSource).not.toContain("group-hover:scale");
  });

  it("fila única: título a la izquierda, precio a la derecha y línea secundaria debajo", () => {
    const html = renderRoute(
      "/producto/botas",
      createElement(ProductCard, {
        product: cardProduct,
        siteId: null,
        storeSlug: "lushop",
        categoryLabel: "Ojos",
      }),
    );
    expect(html).toMatch(/<div class="flex items-start justify-between gap-2">/);
    expect(html).toMatch(/<h2 class="min-w-0 line-clamp-2[^"]*">Botas<\/h2>/);
    expect(html).toMatch(
      /<p class="shrink-0 whitespace-nowrap[^"]*tabular-nums[^"]*text-price[^"]*">42,00 US\$<\/p>/,
    );
    expect(html).toMatch(
      /<h2[^>]*>Botas<\/h2><p[^>]*>42,00 US\$<\/p><\/div><span class="text-xs[^"]*text-accent">Ojos<\/span>/,
    );
  });

  it("línea secundaria: nombre real de la ruta con fallback humanizado", () => {
    const real = renderRoute(
      "/producto/botas",
      createElement(ProductCard, {
        product: { ...cardProduct, categorySlug: "cuidado-facial" },
        siteId: null,
        storeSlug: "lushop",
        categoryLabel: "Rostro",
      }),
    );
    expect(real).toContain(">Rostro</span>");
    expect(real).not.toContain("Cuidado facial");

    const fallback = renderRoute(
      "/producto/botas",
      createElement(ProductCard, {
        product: { ...cardProduct, categorySlug: "cuidado-facial" },
        siteId: null,
        storeSlug: "lushop",
      }),
    );
    expect(fallback).toContain(">Cuidado facial</span>");
  });

  it("producto sin categoría: sin línea secundaria vacía ni placeholder", () => {
    const html = renderRoute(
      "/producto/botas",
      createElement(ProductCard, {
        product: { ...cardProduct, categorySlug: null },
        siteId: null,
        storeSlug: "lushop",
        categoryLabel: "Ojos",
      }),
    );
    expect(html).not.toContain("text-accent");
    expect(html).not.toContain("Sin categoría");
    expect(html).not.toContain("Ojos");
  });

  it("StoreImage lazy con sizes por grilla (catálogo 2/3 col; relacionados 2/3/4 col)", () => {
    const catalog = renderRoute(
      "/catalogo",
      createElement(ProductCard, {
        product: { ...cardProduct, image: cardImage },
        siteId: null,
        storeSlug: "lushop",
        categoryLabel: "Ojos",
      }),
    );
    expect(catalog).toContain('loading="lazy"');
    expect(catalog).toContain('sizes="(min-width: 1024px) 25vw, 50vw"');

    const related = renderRoute(
      "/producto/botas",
      createElement(ProductCard, {
        product: { ...cardProduct, image: cardImage },
        siteId: null,
        storeSlug: "lushop",
        headingTag: "h3",
        sizes: "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw",
      }),
    );
    expect(related).toContain('sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"');
    expect(related).toMatch(/<h3 class="min-w-0 line-clamp-2/);
  });

  it("las rutas resuelven el nombre real de categoría para la línea secundaria", () => {
    expect(catalogoSource).toContain("categoryLabels");
    expect(catalogoSource).toMatch(
      /categoryLabel=\{\s*product\.categorySlug\s*\?\s*categoryLabels\.get\(product\.categorySlug\)\s*\?\?\s*null\s*:\s*null\s*\}/,
    );
    expect(productSource).toContain("product.category.name");
    expect(productSource).toContain('headingTag="h3"');
    expect(productSource).toContain("33vw");
  });

  it("grilla móvil gap-2 y estados vacíos planos con acción primary", () => {
    expect(catalogoSource).toContain("gap-2 lg:grid-cols-3 lg:gap-6");
    const empty = renderToStaticMarkup(
      createElement(EmptyState, { title: "Sin productos", description: "Vuelve pronto" }),
    );
    expect(empty).not.toContain("shadow-sm");
    expect(empty).toContain("font-body");
    expect(empty).not.toContain("font-heading");
    expect(catalogoSource).not.toContain('variant="secondary"');
    expect(catalogoSource.match(/variant="primary"/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
});
