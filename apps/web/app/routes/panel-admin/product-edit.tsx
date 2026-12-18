import { IconArrowDown, IconArrowUp, IconX } from "@tabler/icons-react";
import {
  deletePanelProduct,
  deletePanelProductImage,
  getPanelProduct,
  listPanelCategories,
  reorderPanelProductImages,
  setPanelProductStatus,
  updatePanelProduct,
  uploadPanelProductImage,
} from "@tucatalogo/api-client";
import { canWrite, documentUrl } from "@tucatalogo/shared";
import {
  productImageFormSchema,
  productUpdateSchema,
  type MediaImage,
  type PanelProduct,
} from "@tucatalogo/types";
import { Button, Checkbox } from "@tucatalogo/ui";
import { Form, Link, data, useActionData, useFetcher, useNavigation } from "react-router";

import type { Route } from "./+types/product-edit";

import { ProductImageUploader } from "~/components/panel/image-uploaders";
import { ProductForm } from "~/components/panel/product-form";
import {
  ConfirmDeleteDialog,
  FormError,
  PanelCard,
  PanelEmpty,
  PanelFlash,
  PanelPageHeader,
  StatusBadge,
} from "~/components/panel/panel-ui";
import {
  IMAGE_INPUT_MAX_BYTES,
  PRODUCT_IMAGE_LIMIT,
  moveItem,
  panelFlashMessage,
  parsePriceToMinor,
  type PanelActionData,
} from "~/lib/panel";
import { useLatestPanelFeedback, useMutationFeedback } from "~/lib/panel-feedback";
import {
  handlePanelLoaderError,
  panelActionFailure,
  redirectTo,
  requirePanelContext,
  requirePanelPermission,
} from "~/lib/panel.server";
import { formatStorePrice } from "~/lib/price";
import { fail } from "~/lib/runtime.server";
import { productHref, panelHref } from "~/lib/urls";

function apiContextFor(
  context: Awaited<ReturnType<typeof requirePanelContext>>,
  request: Request,
) {
  return {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const context = await requirePanelContext(request);
  requirePanelPermission(context, "products", "read");
  const apiContext = apiContextFor(context, request);

  const [product, categories] = await Promise.allSettled([
    getPanelProduct(context.runtime.api, apiContext, params.id),
    listPanelCategories(context.runtime.api, apiContext),
  ]);

  if (product.status === "rejected") {
    handlePanelLoaderError(request, context, product.reason, "panel.product_failed");
  }
  if (categories.status === "rejected") {
    handlePanelLoaderError(request, context, categories.reason, "panel.product_categories_failed");
  }

  return {
    role: context.role,
    siteId: context.siteId,
    currency: product.value.currency,
    product: product.value,
    categories: categories.value.items,
    flash: panelFlashMessage(documentUrl(request).searchParams.get("ok")),
  };
}

export function meta({ matches }: Route.MetaArgs) {
  const data = matches.at(-1)?.loaderData as { product?: { name?: string } } | undefined;
  return [
    { title: `${data?.product?.name ?? "Producto"} · Panel` },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

function imageFromForm(form: FormData, field: string): File | null {
  const value = form.get(field);
  return value instanceof File && value.size > 0 ? value : null;
}

export async function action({ request, params }: Route.ActionArgs) {
  const context = await requirePanelContext(request);
  const apiContext = apiContextFor(context, request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  if (!canWrite(context.role, "products")) {
    return data(
      {
        ok: false as const,
        intent: intent === "update" ? "product-edit" : intent,
        code: "FORBIDDEN",
        reason: "ROLE_FORBIDDEN",
        status: 403,
        fieldErrors: {},
      },
      { status: 403 },
    );
  }
  const failure = (actionIntent: string, error: unknown): ReturnType<typeof data> => {
    const mapped = panelActionFailure(
      context,
      "panel.product_edit_failed",
      error,
      actionIntent,
    );
    return data(mapped, { status: mapped.status ?? 400 });
  };
  const validationFailure = (
    actionIntent: string,
    code: string,
    fieldErrors: Record<string, string> = {},
  ): ReturnType<typeof data> =>
    data(
      { ok: false as const, intent: actionIntent, code, status: 400, fieldErrors },
      { status: 400 },
    );

  if (intent === "update") {
    if (!context.panelStore) {
      fail(context.runtime.requestId, 500, "No pudimos cargar la tienda.", "panel.product_edit_missing_store");
    }
    const price = parsePriceToMinor(String(form.get("price") ?? ""), context.panelStore.currency);
    if (!price.ok) {
      return validationFailure("product-edit", "VALIDATION_ERROR", { priceMinor: price.error });
    }

    const categoryId = String(form.get("categoryId") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    const parsed = productUpdateSchema.safeParse({
      name: String(form.get("name") ?? "").trim(),
      slug: String(form.get("slug") ?? "").trim(),
      description: description.length > 0 ? description : null,
      priceMinor: price.value,
      categoryId: categoryId.length > 0 ? categoryId : null,
    });

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join(".") || "name";
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return validationFailure("product-edit", "VALIDATION_ERROR", fieldErrors);
    }

    try {
      const updated = await updatePanelProduct(context.runtime.api, apiContext, params.id, parsed.data);
      const desired = form.get("isActive");
      if (desired === "true" || desired === "false") {
        const wantActive = desired === "true";
        if (updated.isActive !== wantActive) {
          await setPanelProductStatus(context.runtime.api, apiContext, params.id, {
            isActive: wantActive,
          });
        }
      }
      return data({ ok: true as const, intent: "product-edit", code: "product-updated" });
    } catch (error) {
      return failure("product-edit", error);
    }
  }

  if (intent === "toggle-status") {
    try {
      await setPanelProductStatus(context.runtime.api, apiContext, params.id, {
        isActive: form.get("isActive") === "true",
      });
      return data({ ok: true as const, intent, code: "product-status" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "delete-product") {
    if (form.get("confirm") !== "eliminar") return validationFailure(intent, "CONFIRM_REQUIRED");
    try {
      await deletePanelProduct(context.runtime.api, apiContext, params.id);
      return redirectTo(panelHref("productos", { siteId: context.siteId, query: { ok: "product-deleted" } }));
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "upload-image") {
    const full = imageFromForm(form, "full");
    const thumb = imageFromForm(form, "thumb");
    if (!full || !thumb) return validationFailure(intent, "IMAGE_MISSING");
    if (full.type !== "image/webp" || thumb.type !== "image/webp") {
      return validationFailure(intent, "IMAGE_TYPE_INVALID");
    }
    if (full.size > IMAGE_INPUT_MAX_BYTES || thumb.size > IMAGE_INPUT_MAX_BYTES) {
      return validationFailure(intent, "IMAGE_TOO_LARGE");
    }

    const parsedFields = productImageFormSchema.safeParse({
      alt: String(form.get("alt") ?? ""),
      width: form.get("width") ?? undefined,
      height: form.get("height") ?? undefined,
    });
    if (!parsedFields.success) {
      return validationFailure(intent, "VALIDATION_ERROR", {
        alt: parsedFields.error.issues[0]?.message ?? "Revisa el texto alternativo.",
      });
    }

    const upload = new FormData();
    upload.set("full", full, "full.webp");
    upload.set("thumb", thumb, "thumb.webp");
    upload.set("alt", parsedFields.data.alt);
    if (parsedFields.data.width) upload.set("width", String(parsedFields.data.width));
    if (parsedFields.data.height) upload.set("height", String(parsedFields.data.height));

    try {
      await uploadPanelProductImage(context.runtime.api, apiContext, params.id, upload);
      return data({ ok: true as const, intent, code: "image-uploaded" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "delete-image") {
    const imageId = String(form.get("imageId") ?? "");
    if (!imageId || form.get("confirm") !== "eliminar") {
      return validationFailure(intent, "CONFIRM_REQUIRED");
    }
    try {
      await deletePanelProductImage(context.runtime.api, apiContext, params.id, imageId);
      return data({ ok: true as const, intent, code: "image-deleted" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "reorder-images") {
    const imageId = String(form.get("imageId") ?? "");
    const direction = form.get("direction") === "up" ? "up" : "down";
    try {
      const product: PanelProduct = await getPanelProduct(context.runtime.api, apiContext, params.id);
      const next = moveItem(
        product.images.map((image) => image.id),
        imageId,
        direction,
      );
      if (!next) return validationFailure(intent, "REORDER_EXTREME");
      await reorderPanelProductImages(context.runtime.api, apiContext, params.id, { ids: next });
      return data({ ok: true as const, intent, code: "images-reordered" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  return validationFailure(intent, "UNKNOWN_INTENT");
}

/** Miniatura enlazada al original, con chip «Portada» en la primera. */
function ImageThumb({ image, index }: { image: MediaImage; index: number }) {
  return (
    <>
      <a
        href={image.fullUrl}
        target="_blank"
        rel="noreferrer"
        className="block rounded-[var(--radius-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
      >
        <img
          src={image.thumbUrl}
          alt={image.alt}
          width={image.width}
          height={image.height}
          className="aspect-square w-full rounded-[var(--radius-sm)] border border-border object-cover"
        />
      </a>
      {index === 0 ? (
        <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-bg/90 px-2 py-0.5 text-xs font-medium text-text shadow-sm">
          Portada
        </span>
      ) : null}
    </>
  );
}

function ImageRow({
  image,
  index,
  total,
  pending,
}: {
  image: MediaImage;
  index: number;
  total: number;
  pending: boolean;
}) {
  const fetcher = useFetcher<PanelActionData>();
  // La fila no pinta campos: cualquier fallo (borrar/reordenar) va al toast.
  useMutationFeedback(fetcher.data, { fieldErrorsPainted: false });
  const pendingAction = pending || fetcher.state !== "idle";
  const position = index + 1;
  return (
    <li className="flex flex-col gap-2 rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border bg-surface p-2">
      <div className="relative">
        <ImageThumb image={image} index={index} />
        <ConfirmDeleteDialog
          trigger={
            <button
              type="button"
              aria-label={`Eliminar imagen ${position}`}
              disabled={pendingAction}
              className="group absolute right-0.5 top-0.5 inline-flex size-10 cursor-pointer items-center justify-center rounded-full text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-7 items-center justify-center rounded-full border-[length:var(--border-width)] border-border bg-bg/90 shadow-sm group-hover:bg-bg"
              >
                <IconX aria-hidden="true" focusable="false" stroke={2.5} className="size-4" />
              </span>
            </button>
          }
          title={`¿Eliminar la imagen ${position}?`}
          description="Se borrarán el archivo y su miniatura. Esta acción no se puede deshacer."
          confirmLabel="Eliminar imagen"
          intent="delete-image"
          fields={{ imageId: image.id }}
          loading={pendingAction}
          fetcher={fetcher}
        />
      </div>

      <div className="flex items-center justify-center gap-1">
        <fetcher.Form method="post">
          <input type="hidden" name="intent" value="reorder-images" />
          <input type="hidden" name="imageId" value={image.id} />
          <input type="hidden" name="direction" value="up" />
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            disabled={index === 0}
            loading={pendingAction && index !== 0}
            aria-label={`Subir imagen ${position}`}
          >
            <IconArrowUp aria-hidden="true" focusable="false" className="size-4" />
          </Button>
        </fetcher.Form>
        <fetcher.Form method="post">
          <input type="hidden" name="intent" value="reorder-images" />
          <input type="hidden" name="imageId" value={image.id} />
          <input type="hidden" name="direction" value="down" />
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            disabled={index === total - 1}
            loading={pendingAction && index !== total - 1}
            aria-label={`Bajar imagen ${position}`}
          >
            <IconArrowDown aria-hidden="true" focusable="false" className="size-4" />
          </Button>
        </fetcher.Form>
      </div>
    </li>
  );
}

export default function PanelProductEdit({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>() as PanelActionData | undefined;
  const navigation = useNavigation();
  const fetcher = useFetcher<PanelActionData>();
  // Los `fieldErrors` de la página solo se pintan en sr-only; si llegan, el toast no se suprime.
  const feedback = useLatestPanelFeedback(actionData, fetcher.data, {
    fieldErrorsPainted: false,
  });
  const product = loaderData.product;
  const images = product.images;
  const pending = navigation.state === "submitting" || fetcher.state !== "idle";
  const canEdit = canWrite(loaderData.role, "products");
  const categoryName =
    product.categoryId
      ? loaderData.categories.find((category) => category.id === product.categoryId)?.name ?? "—"
      : "Sin categoría";

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        eyebrow="Catálogo"
        title={product.name}
        description={
          <p className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={product.isActive ? "success" : "neutral"}>
              {product.isActive ? "Visible" : "Oculto"}
            </StatusBadge>
            {!canEdit ? <StatusBadge tone="neutral">Solo lectura</StatusBadge> : null}
            <span className="font-mono text-xs">{product.slug}</span>
            <span>· {images.length} de {PRODUCT_IMAGE_LIMIT} imágenes</span>
          </p>
        }
        actions={
          <>
            <Button asChild variant="secondary" size="md">
              <Link to={panelHref("productos", { siteId: loaderData.siteId })}>Volver</Link>
            </Button>
            <Button asChild variant="ghost" size="md">
              <Link to={productHref(product.slug, { siteId: loaderData.siteId })}>Ver en la tienda</Link>
            </Button>
          </>
        }
      />

      <PanelFlash message={loaderData.flash} />

      <PanelCard>
        <h2 className="font-heading text-base font-semibold">Datos del producto</h2>
        {canEdit ? (
          <div className="mt-3">
            <ProductForm
              mode="edit"
              product={product}
              categories={loaderData.categories}
              currency={loaderData.currency}
            />
          </div>
        ) : (
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-text-muted">Nombre</dt>
              <dd className="font-medium">{product.name}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Identificador</dt>
              <dd className="font-mono text-xs">{product.slug}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Precio</dt>
              <dd className="font-medium tabular-nums">
                {formatStorePrice(product.priceMinor, product.currency)}
              </dd>
            </div>
            <div>
              <dt className="text-text-muted">Categoría</dt>
              <dd>{categoryName}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-text-muted">Descripción</dt>
              <dd className="text-text-muted">{product.description ?? "Sin descripción"}</dd>
            </div>
          </dl>
        )}
      </PanelCard>

      <PanelCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-semibold">Imágenes</h2>
            <p className="text-sm text-text-muted">
              La primera imagen es la portada del producto en el catálogo.
            </p>
          </div>
          {canEdit ? (
            <fetcher.Form method="post">
              <input type="hidden" name="intent" value="toggle-status" />
              <input type="hidden" name="isActive" value={product.isActive ? "false" : "true"} />
              <Button type="submit" variant="secondary" size="sm" loading={pending}>
                {product.isActive ? "Ocultar en la tienda" : "Mostrar en la tienda"}
              </Button>
            </fetcher.Form>
          ) : null}
        </div>

        {images.length === 0 && !canEdit ? (
          <div className="mt-3">
            <PanelEmpty
              title="Sin imágenes todavía"
              description="Este producto todavía no tiene imágenes cargadas."
            />
          </div>
        ) : null}

        {images.length > 0 ? (
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((image, index) =>
              canEdit ? (
                <ImageRow
                  key={image.id}
                  image={image}
                  index={index}
                  total={images.length}
                  pending={pending}
                />
              ) : (
                <li
                  key={image.id}
                  className="relative rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border bg-surface p-2"
                >
                  <div className="relative">
                    <ImageThumb image={image} index={index} />
                  </div>
                </li>
              ),
            )}
          </ul>
        ) : null}

        {canEdit ? (
          <div className="mt-4">
            {/* El uploader deshabilita el dropzone al llegar al tope y lo avisa. */}
            <ProductImageUploader
              productName={product.name}
              currentCount={images.length}
              maxImages={PRODUCT_IMAGE_LIMIT}
            />
          </div>
        ) : null}
      </PanelCard>

      {canEdit ? (
        <PanelCard className="border-danger/40">
          <h2 className="font-heading text-base font-semibold text-danger">Eliminar producto</h2>
          <p className="mt-1 text-sm text-text-muted">
            Es un borrado lógico: el producto deja de mostrarse en la tienda. Las imágenes se
            conservan hasta que elimines la tienda completa.
          </p>
          <details className="mt-3">
            <summary className="inline-flex h-11 cursor-pointer list-none items-center rounded-[var(--radius-md)] border-[length:var(--border-width)] border-danger/50 bg-surface px-4 text-sm font-medium text-danger hover:bg-surface-2 sm:h-9">
              Quiero eliminar este producto
            </summary>
            <Form method="post" className="mt-3 flex flex-col gap-2">
              <input type="hidden" name="intent" value="delete-product" />
              <label
                htmlFor="delete-product-confirm"
                className="flex cursor-pointer items-start gap-2 text-sm"
              >
                <Checkbox
                  id="delete-product-confirm"
                  name="confirm"
                  value="eliminar"
                  required
                  className="mt-0.5"
                />
                Confirmo que quiero eliminar “{product.name}” del catálogo.
              </label>
              <div>
                <Button type="submit" variant="danger" size="sm" loading={pending}>
                  Eliminar producto
                </Button>
              </div>
            </Form>
          </details>
        </PanelCard>
      ) : null}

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
