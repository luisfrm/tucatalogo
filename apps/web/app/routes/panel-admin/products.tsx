import {
  deletePanelProduct,
  listPanelCategories,
  listPanelProducts,
  reorderPanelProducts,
  setPanelProductStatus,
} from "@tucatalogo/api-client";
import { canWrite, documentUrl } from "@tucatalogo/shared";
import type { PanelProductList, ProductStatusInput, ReorderInput } from "@tucatalogo/types";
import { Button, Select } from "@tucatalogo/ui";
import { Form, Link, data, useActionData, useFetcher, useNavigation } from "react-router";

import type { Route } from "./+types/products";

import {
  ConfirmDeleteDialog,
  Field,
  FormError,
  PanelCard,
  PanelEmpty,
  PanelFlash,
  PanelPageHeader,
  PanelPagination,
  StatusBadge,
} from "~/components/panel/panel-ui";
import {
  PANEL_PAGE_SIZE,
  moveItem,
  panelFlashMessage,
  productStatusLabel,
  readPanelProductsQuery,
  type PanelActionData,
} from "~/lib/panel";
import { useLatestPanelFeedback } from "~/lib/panel-feedback";
import {
  handlePanelLoaderError,
  panelActionFailure,
  redirectTo,
  requirePanelContext,
  requirePanelPermission,
} from "~/lib/panel.server";
import { formatStorePrice } from "~/lib/price";
import { panelHref } from "~/lib/urls";

async function allProductIds(
  context: Awaited<ReturnType<typeof requirePanelContext>>,
  request: Request,
): Promise<string[]> {
  const ids: string[] = [];
  let page = 1;
  const apiContext = {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };

  // El contrato de `reorder` exige el conjunto exacto de ids de la tienda.
  for (;;) {
    const list = await listPanelProducts(context.runtime.api, apiContext, {
      status: "all",
      page,
      q: undefined,
      category: undefined,
    });
    ids.push(...list.items.map((item) => item.id));
    if (!list.hasMore || page >= 50) break;
    page += 1;
  }

  return ids;
}

export async function loader({ request }: Route.LoaderArgs) {
  const context = await requirePanelContext(request);
  requirePanelPermission(context, "products", "read");
  const url = documentUrl(request);
  const query = readPanelProductsQuery(url);
  const apiContext = {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };

  const [products, categories] = await Promise.allSettled([
    listPanelProducts(context.runtime.api, apiContext, {
      q: query.q || undefined,
      category: query.category || undefined,
      status: query.status,
      page: query.page,
    }),
    listPanelCategories(context.runtime.api, apiContext),
  ]);

  if (products.status === "rejected") {
    handlePanelLoaderError(request, context, products.reason, "panel.products_failed");
  }
  if (categories.status === "rejected") {
    handlePanelLoaderError(request, context, categories.reason, "panel.categories_failed");
  }

  const list: PanelProductList = products.value;
  return {
    role: context.role,
    siteId: context.siteId,
    currency: list.items[0]?.currency ?? context.panelStore?.currency ?? null,
    query,
    page: list.page,
    pageSize: list.pageSize || PANEL_PAGE_SIZE,
    total: list.total,
    hasMore: list.hasMore,
    items: list.items.map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      isActive: product.isActive,
      priceLabel: formatStorePrice(product.priceMinor, product.currency),
      categoryId: product.categoryId,
      thumbUrl: product.images[0]?.thumbUrl ?? null,
      imageCount: product.images.length,
    })),
    categories: categories.value.items.map((category) => ({
      id: category.id,
      name: category.name,
      productCount: category.productCount,
    })),
    flash: panelFlashMessage(url.searchParams.get("ok")),
  };
}

export function meta({ matches }: Route.MetaArgs) {
  const data = matches.at(-1)?.loaderData as { siteId?: string } | undefined;
  void data;
  return [
    { title: "Productos · Panel" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function action({ request }: Route.ActionArgs) {
  const context = await requirePanelContext(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  if (!canWrite(context.role, "products")) {
    return data(
      {
        ok: false as const,
        intent,
        code: "FORBIDDEN",
        reason: "ROLE_FORBIDDEN",
        status: 403,
        fieldErrors: {},
      },
      { status: 403 },
    );
  }
  const productId = String(form.get("productId") ?? "");
  const apiContext = {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };
  const failure = (error: unknown, _message?: string): ReturnType<typeof data> => {
    const mapped = panelActionFailure(context, "panel.products_action_failed", error, intent);
    return data(mapped, { status: mapped.status ?? 400 });
  };
  const validationFailure = (code: string, fieldErrors: Record<string, string> = {}): ReturnType<typeof data> =>
    data({ ok: false as const, intent, code, status: 400, fieldErrors }, { status: 400 });

  if (intent === "toggle") {
    if (!productId) return validationFailure("MISSING_ID");
    const input: ProductStatusInput = { isActive: form.get("isActive") === "true" };
    try {
      await setPanelProductStatus(context.runtime.api, apiContext, productId, input);
      return data({ ok: true as const, intent, code: "product-status" });
    } catch (error) {
      return failure(error, "No pudimos cambiar la visibilidad del producto.");
    }
  }

  if (intent === "delete") {
    if (!productId) return validationFailure("MISSING_ID");
    if (form.get("confirm") !== "eliminar") return validationFailure("CONFIRM_REQUIRED");
    try {
      await deletePanelProduct(context.runtime.api, apiContext, productId);
      return redirectTo(
        panelHref("productos", { siteId: context.siteId, query: { ok: "product-deleted" } }),
      );
    } catch (error) {
      return failure(error, "No pudimos eliminar el producto.");
    }
  }

  if (intent === "reorder") {
    const direction = form.get("direction") === "up" ? "up" : "down";
    if (!productId) return validationFailure("MISSING_ID");
    try {
      const ids = await allProductIds(context, request);
      const next = moveItem(ids, productId, direction);
      if (!next) return validationFailure("REORDER_EXTREME");
      const input: ReorderInput = { ids: next };
      await reorderPanelProducts(context.runtime.api, apiContext, input);
      return data({ ok: true as const, intent, code: "product-reordered" });
    } catch (error) {
      return failure(error, "No pudimos reordenar los productos.");
    }
  }

  return validationFailure("UNKNOWN_INTENT");
}

export default function PanelProducts({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>() as PanelActionData | undefined;
  const navigation = useNavigation();
  const fetcher = useFetcher<PanelActionData>();
  // Los `fieldErrors` de products solo se pintan en sr-only; si llegan, el toast no se suprime.
  const feedback = useLatestPanelFeedback(actionData, fetcher.data, {
    fieldErrorsPainted: false,
  });
  const pending = navigation.state === "submitting" || fetcher.state !== "idle";
  const { query, categories, items, page, pageSize, total, hasMore, siteId, flash, role } =
    loaderData;
  const canEdit = canWrite(role, "products");
  const categoryById = new Map(categories.map((category) => [category.id, category.name]));
  const hasFilters = Boolean(query.q || query.category || query.status !== "all");
  const outOfRange = items.length === 0 && total > 0 && page > 1;

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        eyebrow="Catálogo"
        title="Productos"
        description={
          <p>
            {total} {total === 1 ? "producto" : "productos"}. Los ocultos no aparecen en la
            tienda; el borrado es lógico y conserva las imágenes hasta eliminar la tienda.
          </p>
        }
        actions={
          canEdit ? (
            <Button asChild size="md">
              <Link to={panelHref("productos/nuevo", { siteId })}>Nuevo producto</Link>
            </Button>
          ) : undefined
        }
      />

      <PanelFlash message={flash} />

      <PanelCard as="div">
        <Form method="get" className="grid gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field id="products-q" label="Buscar">
            <input
              id="products-q"
              name="q"
              type="search"
              defaultValue={query.q}
              placeholder="Nombre o identificador"
              className="block h-11 w-full rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 text-base sm:text-sm focus-visible:border-2 focus-visible:border-[var(--color-primary)] focus-visible:outline-none aria-[invalid=true]:border-[var(--color-danger)] aria-[invalid=true]:focus-visible:border-[var(--color-danger)]"
            />
          </Field>
          <Field id="products-category" label="Categoría">
            <Select
              id="products-category"
              name="category"
              defaultValue={query.category}
              placeholder="Todas"
              items={[
                { value: "", label: "Todas" },
                ...categories.map((category) => ({
                  value: category.id,
                  label: `${category.name} (${category.productCount})`,
                })),
              ]}
            />
          </Field>
          <Field id="products-status" label="Estado">
            <Select
              id="products-status"
              name="status"
              defaultValue={query.status}
              items={[
                { value: "all", label: "Todos" },
                { value: "active", label: "Visibles" },
                { value: "inactive", label: "Ocultos" },
              ]}
            />
          </Field>
          <div className="flex items-end gap-2">
            <Button type="submit" size="md">Filtrar</Button>
            {hasFilters ? (
              <Button asChild variant="ghost" size="md">
                <Link to={panelHref("productos", { siteId })}>Limpiar</Link>
              </Button>
            ) : null}
          </div>
        </Form>
      </PanelCard>

      {items.length === 0 ? (
        outOfRange ? (
          <PanelEmpty
            title="Esta página no tiene productos"
            description="Te has pasado de la última página de resultados."
            action={
              <Button asChild variant="secondary">
                <Link to={panelHref("productos", { siteId })}>Ir a la primera página</Link>
              </Button>
            }
          />
        ) : hasFilters ? (
          <PanelEmpty
            title="Sin resultados"
            description={`No hay productos para “${query.q || "tu búsqueda"}” con esos filtros.`}
            action={
              <Button asChild variant="secondary">
                <Link to={panelHref("productos", { siteId })}>Quitar filtros</Link>
              </Button>
            }
          />
        ) : (
          <PanelEmpty
            title="Todavía no hay productos"
            description={
              canEdit
                ? "Crea el primero para que aparezca en la tienda y se pueda pedir por WhatsApp."
                : "Todavía no hay productos publicados en el catálogo."
            }
            action={
              canEdit ? (
                <Button asChild>
                  <Link to={panelHref("productos/nuevo", { siteId })}>Crear producto</Link>
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-[var(--radius-lg)] border-[length:var(--border-width)] border-border bg-surface sm:block">
            <table className="w-full min-w-[52rem] border-collapse text-sm">
              <caption className="sr-only">Productos de la tienda</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-text-muted">
                  <th scope="col" className="px-4 py-2.5 font-medium">Producto</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Precio</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Categoría</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Estado</th>
                  {canEdit ? <th scope="col" className="px-4 py-2.5 font-medium">Orden</th> : null}
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((product, index) => {
                  const isFirst = page === 1 && index === 0;
                  const isLast = !hasMore && index === items.length - 1;
                  return (
                    <tr key={product.id} className="border-b border-border last:border-b-0">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {product.thumbUrl ? (
                            <img
                              src={product.thumbUrl}
                              alt=""
                              width={40}
                              height={40}
                              className="size-10 rounded-[var(--radius-sm)] border border-border object-cover"
                            />
                          ) : (
                            <span className="grid size-10 place-items-center rounded-[var(--radius-sm)] border border-dashed border-border-strong text-[10px] text-text-muted">
                              Sin foto
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{product.name}</span>
                            <span className="block truncate font-mono text-xs text-text-muted">
                              {product.slug}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{product.priceLabel}</td>
                      <td className="px-4 py-3 text-text-muted">
                        {product.categoryId ? categoryById.get(product.categoryId) ?? "—" : "Sin categoría"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={product.isActive ? "success" : "neutral"}>
                          {productStatusLabel(product.isActive)}
                        </StatusBadge>
                      </td>
                      {canEdit ? (
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <fetcher.Form method="post">
                              <input type="hidden" name="intent" value="reorder" />
                              <input type="hidden" name="productId" value={product.id} />
                              <input type="hidden" name="direction" value="up" />
                              <Button
                                type="submit"
                                variant="ghost"
                                size="icon"
                                disabled={isFirst}
                                loading={pending && !isFirst}
                                aria-label={`Subir ${product.name}`}
                              >
                                ↑
                              </Button>
                            </fetcher.Form>
                            <fetcher.Form method="post">
                              <input type="hidden" name="intent" value="reorder" />
                              <input type="hidden" name="productId" value={product.id} />
                              <input type="hidden" name="direction" value="down" />
                              <Button
                                type="submit"
                                variant="ghost"
                                size="icon"
                                disabled={isLast}
                                loading={pending && !isLast}
                                aria-label={`Bajar ${product.name}`}
                              >
                                ↓
                              </Button>
                            </fetcher.Form>
                          </div>
                        </td>
                      ) : null}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Button asChild variant="secondary" size="sm">
                            <Link to={panelHref(`productos/${product.id}`, { siteId })}>
                              {canEdit ? "Editar" : "Ver detalle"}
                            </Link>
                          </Button>
                          {canEdit ? (
                            <>
                              <fetcher.Form method="post">
                                <input type="hidden" name="intent" value="toggle" />
                                <input type="hidden" name="productId" value={product.id} />
                                <input type="hidden" name="isActive" value={product.isActive ? "false" : "true"} />
                                <Button type="submit" variant="ghost" size="sm" loading={pending}>
                                  {product.isActive ? "Ocultar" : "Mostrar"}
                                </Button>
                              </fetcher.Form>
                              <ConfirmDeleteDialog
                                triggerLabel="Eliminar"
                                title={`Eliminar “${product.name}”`}
                                description="Se ocultará del catálogo. Es un borrado lógico y podrás seguir viendo las imágenes hasta eliminar la tienda."
                                confirmLabel="Eliminar producto"
                                intent="delete"
                                fields={{ productId: product.id }}
                                disabled={pending}
                                loading={pending}
                              />
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 sm:hidden">
            {items.map((product, index) => {
              const isFirst = page === 1 && index === 0;
              const isLast = !hasMore && index === items.length - 1;
              return (
              <li key={product.id}>
                <PanelCard as="article" className="flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    {product.thumbUrl ? (
                      <img
                        src={product.thumbUrl}
                        alt=""
                        width={56}
                        height={56}
                        className="size-14 rounded-[var(--radius-sm)] border border-border object-cover"
                      />
                    ) : (
                      <span className="grid size-14 place-items-center rounded-[var(--radius-sm)] border border-dashed border-border-strong text-[10px] text-text-muted">
                        Sin foto
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{product.name}</p>
                      <p className="truncate font-mono text-xs text-text-muted">{product.slug}</p>
                      <p className="mt-0.5 text-sm tabular-nums">{product.priceLabel}</p>
                    </div>
                    <StatusBadge tone={product.isActive ? "success" : "neutral"}>
                      {productStatusLabel(product.isActive)}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-text-muted">
                    {product.categoryId ? categoryById.get(product.categoryId) ?? "Sin categoría" : "Sin categoría"} ·{" "}
                    {product.imageCount} {product.imageCount === 1 ? "imagen" : "imágenes"}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button asChild variant="secondary" size="sm">
                        <Link to={panelHref(`productos/${product.id}`, { siteId })}>
                          {canEdit ? "Editar" : "Ver detalle"}
                        </Link>
                      </Button>
                      {canEdit ? (
                        <>
                          <fetcher.Form method="post">
                            <input type="hidden" name="intent" value="toggle" />
                            <input type="hidden" name="productId" value={product.id} />
                            <input type="hidden" name="isActive" value={product.isActive ? "false" : "true"} />
                            <Button type="submit" variant="ghost" size="sm" loading={pending}>
                              {product.isActive ? "Ocultar" : "Mostrar"}
                            </Button>
                          </fetcher.Form>
                          <ConfirmDeleteDialog
                            triggerLabel="Eliminar"
                            title={`Eliminar “${product.name}”`}
                            description="Se ocultará del catálogo. Es un borrado lógico."
                            confirmLabel="Eliminar producto"
                            intent="delete"
                            fields={{ productId: product.id }}
                            disabled={pending}
                            loading={pending}
                          />
                        </>
                      ) : null}
                    </div>
                    {canEdit ? (
                      <div className="flex items-center gap-1">
                        <fetcher.Form method="post">
                          <input type="hidden" name="intent" value="reorder" />
                          <input type="hidden" name="productId" value={product.id} />
                          <input type="hidden" name="direction" value="up" />
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon"
                            disabled={isFirst}
                            loading={pending && !isFirst}
                            aria-label={`Subir ${product.name}`}
                          >
                            ↑
                          </Button>
                        </fetcher.Form>
                        <fetcher.Form method="post">
                          <input type="hidden" name="intent" value="reorder" />
                          <input type="hidden" name="productId" value={product.id} />
                          <input type="hidden" name="direction" value="down" />
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon"
                            disabled={isLast}
                            loading={pending && !isLast}
                            aria-label={`Bajar ${product.name}`}
                          >
                            ↓
                          </Button>
                        </fetcher.Form>
                      </div>
                    ) : null}
                  </div>
                </PanelCard>
              </li>
              );
            })}
          </ul>

          <PanelPagination
            page={page}
            pageSize={pageSize}
            total={total}
            basePath="productos"
            query={{ q: query.q, category: query.category, status: query.status }}
            siteId={siteId}
          />
        </>
      )}

      {Object.keys(feedback.fieldErrors).length > 0 ? (
        <div className="sr-only">
          {Object.entries(feedback.fieldErrors).map(([field, message]) => (
            <FormError key={field} message={message} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
