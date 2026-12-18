import { listPublicCategories, listPublicProducts } from "@tucatalogo/api-client";
import { documentUrl } from "@tucatalogo/shared";
import type { PublicProductList } from "@tucatalogo/types";
import { Button } from "@tucatalogo/ui";
import { Link, useRouteLoaderData } from "react-router";

import type { Route } from "./+types/catalogo";

import { CatalogFiltersSidebar } from "~/components/catalog-filters-sidebar";
import { CatalogSort } from "~/components/catalog-sort";
import { CategoryChip, EmptyState } from "~/components/empty-state";
import { MobileFilterModal } from "~/components/mobile-filter-modal";
import { Pagination } from "~/components/pagination";
import { ProductCard } from "~/components/product-card";
import { categoryFilterOptions } from "~/lib/catalog-filters";
import { formatStorePrice } from "~/lib/price";
import {
  isCategoryNotFound,
  resolveStoreQuery,
  throwApiFailure,
} from "~/lib/runtime.server";
import { seoDescriptors, truncateText } from "~/lib/seo";
import type { RootData } from "~/lib/store-context";
import { catalogHref, pageHref, readCatalogQuery, totalPages } from "~/lib/urls";

/** El API fija 24 por página para el storefront (PLAN §8.2). */
const PUBLIC_PAGE_SIZE = 24;

const EMPTY_PRODUCTS: PublicProductList = {
  items: [],
  page: 1,
  pageSize: PUBLIC_PAGE_SIZE,
  total: 0,
  hasMore: false,
};

export async function loader({ request }: Route.LoaderArgs) {
  const { slug, siteId, runtime } = resolveStoreQuery(request);
  const query = readCatalogQuery(documentUrl(request));

  const [productsResult, categoriesResult] = await Promise.allSettled([
    listPublicProducts(runtime.api, slug, {
      category: query.category ?? undefined,
      q: query.q ?? undefined,
      maxPrice: query.maxPrice ?? undefined,
      page: query.page,
    }),
    listPublicCategories(runtime.api, slug),
  ]);

  if (categoriesResult.status === "rejected") {
    throwApiFailure(runtime, categoriesResult.reason, "catalogo.categories_failed");
  }

  let products: PublicProductList = EMPTY_PRODUCTS;
  let categoryMissing = false;

  if (productsResult.status === "fulfilled") {
    products = productsResult.value;
  } else if (isCategoryNotFound(productsResult.reason)) {
    // `?category=` inexistente: el catálogo sigue vivo con estado vacío.
    categoryMissing = true;
    products = { ...EMPTY_PRODUCTS, page: query.page };
  } else {
    throwApiFailure(runtime, productsResult.reason, "catalogo.products_failed");
  }

  const items = products.items.map((product) => ({
    ...product,
    priceLabel: formatStorePrice(product.priceMinor, product.currency),
  }));

  if (query.sort === "price-asc") {
    items.sort((a, b) => a.priceMinor - b.priceMinor);
  } else if (query.sort === "price-desc") {
    items.sort((a, b) => b.priceMinor - a.priceMinor);
  }

  return {
    siteId,
    query,
    products: { ...products, items },
    categoryMissing,
    categories: categoriesResult.value.items.map((category) => ({
      slug: category.slug,
      label: category.name,
      productCount: category.productCount,
    })),
  };
}

export function meta({ matches }: Route.MetaArgs) {
  const root = matches[0]?.loaderData as RootData | undefined;
  const own = matches.at(-1)?.loaderData as Awaited<ReturnType<typeof loader>> | undefined;
  const store = root?.store;
  if (!root || !store) {
    return [{ title: "Catálogo" }];
  }

  const query = own?.query;
  const activeCategory = own?.categories.find((category) => category.slug === query?.category);

  const params = new URLSearchParams();
  if (query?.category) params.set("category", query.category);
  if (query?.q) params.set("q", query.q);
  if (query?.maxPrice !== null && query?.maxPrice !== undefined) {
    params.set("maxPrice", String(query.maxPrice));
  }
  if (query && query.page > 1) params.set("page", String(query.page));
  const search = params.toString();

  const title = activeCategory
    ? `${activeCategory.label} · ${store.name}`
    : `${store.name} · Catálogo`;
  const description = truncateText(
    activeCategory
      ? `Productos de ${activeCategory.label} en ${store.name}. Precios actualizados y pedidos por WhatsApp.`
      : `Descubre los productos de ${store.name}. Precios actualizados y pedidos por WhatsApp.`,
  );

  return seoDescriptors({
    title,
    description,
    canonical: `${root.canonicalBase}/catalogo${search ? `?${search}` : ""}`,
    noindex: root.noindex,
    siteName: store.name,
    type: "website",
    image: store.logoUrl,
  });
}

export default function Catalogo({ loaderData }: Route.ComponentProps) {
  const root = useRouteLoaderData<RootData>("root");
  const store = root?.store ?? null;
  if (!store) {
    throw new Error("Catalogo requires the storefront store in root loader data");
  }
  const { query, products, categories, categoryMissing, siteId } = loaderData;
  const currency = store.currency;
  const activeCategory = categories.find((category) => category.slug === query.category);
  const hasFilters = Boolean(
    query.category || query.q || query.maxPrice !== null || query.page > 1,
  );
  const pageOutOfRange = products.items.length === 0 && products.total > 0 && query.page > 1;
  const pages = totalPages(products.total, products.pageSize);
  const countLabel = products.total === 1 ? "1 producto" : `${products.total} productos`;
  const chipOptions = categoryFilterOptions(categories);
  const categoryLabels = new Map(categories.map((category) => [category.slug, category.label]));

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 sm:py-8">
      <section aria-labelledby="catalogo-titulo" className="flex flex-col gap-4">
        <div className="flex items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1
              id="catalogo-titulo"
              className="font-heading text-[24px] leading-[30px] font-semibold tracking-[var(--tracking-heading,normal)] sm:text-[34px] sm:leading-[42px]"
            >
              Catálogo
            </h1>
            <p className="font-mono text-xs text-text-muted tabular-nums">{countLabel}</p>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden lg:block">
              <CatalogSort query={query} siteId={siteId} />
            </div>
            <MobileFilterModal
              categories={categories}
              query={query}
              siteId={siteId}
              currency={currency}
            />
          </div>
        </div>
      </section>

      <div className="grid items-start gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <CatalogFiltersSidebar
          categories={categories}
          query={query}
          siteId={siteId}
          currency={currency}
        />

        <div className="flex min-w-0 flex-col gap-5">
          <nav aria-label="Categorías" className="lg:hidden">
            <ul className="flex gap-1 overflow-x-auto pb-1">
              {chipOptions.map((option) => {
                const active = option.value === query.category;
                return (
                  <li key={option.value ?? "todos"} className="shrink-0">
                    <CategoryChip
                      to={catalogHref({
                        category: option.value,
                        q: query.q,
                        maxPrice: query.maxPrice,
                        sort: query.sort,
                        siteId,
                      })}
                      active={active}
                    >
                      {option.label}
                    </CategoryChip>
                  </li>
                );
              })}
            </ul>
          </nav>

          <section aria-label="Productos del catálogo">
            {products.items.length > 0 ? (
              <ul className="grid grid-cols-2 items-stretch gap-2 lg:grid-cols-3 lg:gap-6">
                {products.items.map((product) => (
                  <li key={product.id} className="min-w-0">
                    <ProductCard
                      product={product}
                      siteId={siteId}
                      storeSlug={store.slug}
                      categoryLabel={
                        product.categorySlug ? categoryLabels.get(product.categorySlug) ?? null : null
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : categoryMissing ? (
              <EmptyState
                title="Esa categoría no existe"
                description="Puede que haya cambiado de nombre. Mira todas las categorías disponibles."
                action={
                  <Button asChild variant="primary" size="md">
                    <Link to={catalogHref({ siteId })} preventScrollReset>
                      Ver todos los productos
                    </Link>
                  </Button>
                }
              />
            ) : pageOutOfRange ? (
              <EmptyState
                title="Esta página del catálogo está vacía"
                description="Te has pasado de la última página de resultados."
                action={
                  <Button asChild variant="primary" size="md">
                    <Link
                      to={pageHref(1, {
                        category: query.category,
                        q: query.q,
                        maxPrice: query.maxPrice,
                        sort: query.sort,
                        siteId,
                      })}
                    >
                      Ir a la primera página
                    </Link>
                  </Button>
                }
              />
            ) : hasFilters ? (
              <EmptyState
                title="No encontramos productos"
                description={`No hay resultados para “${query.q ?? activeCategory?.label ?? query.category ?? (query.maxPrice !== null ? "el precio máximo" : "tu búsqueda")}”. Prueba con otras palabras o quita los filtros.`}
                action={
                  <Button asChild variant="primary" size="md">
                    <Link to={catalogHref({ siteId })} preventScrollReset>
                      Quitar filtros
                    </Link>
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title="Todavía no hay productos publicados"
                description="La tienda está preparando su catálogo. Vuelve pronto para ver las novedades."
              />
            )}
          </section>

          {pages > 1 && !pageOutOfRange ? (
            <Pagination
              page={products.page}
              pageSize={products.pageSize}
              total={products.total}
              query={{
                category: query.category,
                q: query.q,
                maxPrice: query.maxPrice,
                sort: query.sort,
              }}
              siteId={siteId}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
