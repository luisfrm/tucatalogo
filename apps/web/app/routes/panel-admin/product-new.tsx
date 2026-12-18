import {
  createPanelProduct,
  listPanelCategories,
  uploadPanelProductImage,
} from "@tucatalogo/api-client";
import { canWrite } from "@tucatalogo/shared";
import { productCreateSchema, productImageFormSchema } from "@tucatalogo/types";
import { Button } from "@tucatalogo/ui";
import { Link, data, useActionData } from "react-router";

import type { Route } from "./+types/product-new";

import { ProductForm } from "~/components/panel/product-form";
import { PanelCard, PanelPageHeader } from "~/components/panel/panel-ui";
import {
  IMAGE_INPUT_MAX_BYTES,
  PRODUCT_IMAGE_LIMIT,
  parsePriceToMinor,
  slugifyCatalogName,
  type PanelActionData,
} from "~/lib/panel";
import {
  handlePanelLoaderError,
  panelActionFailure,
  requirePanelContext,
  requirePanelPermission,
} from "~/lib/panel.server";
import { fail } from "~/lib/runtime.server";
import { panelHref } from "~/lib/urls";

export async function loader({ request }: Route.LoaderArgs) {
  const context = await requirePanelContext(request);
  requirePanelPermission(context, "products", "write");
  if (!context.panelStore) {
    fail(context.runtime.requestId, 500, "No pudimos cargar la tienda.", "panel.product_new_missing_store");
  }
  const apiContext = {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };

  try {
    const categories = await listPanelCategories(context.runtime.api, apiContext);
    return {
      siteId: context.siteId,
      currency: context.panelStore.currency,
      categories: categories.items,
    };
  } catch (error) {
    handlePanelLoaderError(request, context, error, "panel.product_new_categories_failed");
  }
}

export function meta() {
  return [
    { title: "Nuevo producto · Panel" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

type ParsedProductImages =
  | { ok: true; uploads: FormData[] }
  | { ok: false; code: string; fieldErrors?: Record<string, string> };

/**
 * Valida todas las imágenes del alta antes de crear el producto: si una falla
 * no se crea nada. El navegador ya las envía normalizadas a WebP.
 */
function parseProductImages(form: FormData): ParsedProductImages {
  const indexes = new Set<number>();
  for (const key of form.keys()) {
    const match = /^image-(\d+)-(?:full|thumb)$/.exec(key);
    if (match) indexes.add(Number(match[1]));
  }
  const ordered = [...indexes].sort((a, b) => a - b);
  if (ordered.length > PRODUCT_IMAGE_LIMIT) {
    return { ok: false, code: "IMAGE_LIMIT_REACHED" };
  }

  const uploads: FormData[] = [];
  for (const index of ordered) {
    const position = uploads.length + 1;
    const full = form.get(`image-${index}-full`);
    const thumb = form.get(`image-${index}-thumb`);
    if (
      !(full instanceof File) ||
      !(thumb instanceof File) ||
      full.size === 0 ||
      thumb.size === 0
    ) {
      return { ok: false, code: "IMAGE_MISSING" };
    }
    if (full.type !== "image/webp" || thumb.type !== "image/webp") {
      return { ok: false, code: "IMAGE_TYPE_INVALID" };
    }
    if (full.size > IMAGE_INPUT_MAX_BYTES || thumb.size > IMAGE_INPUT_MAX_BYTES) {
      return { ok: false, code: "IMAGE_TOO_LARGE" };
    }
    const parsedFields = productImageFormSchema.safeParse({
      alt: String(form.get(`image-${index}-alt`) ?? ""),
      width: form.get(`image-${index}-width`) ?? undefined,
      height: form.get(`image-${index}-height`) ?? undefined,
    });
    if (!parsedFields.success) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        fieldErrors: {
          alt:
            parsedFields.error.issues[0]?.message ??
            `Revisa el texto alternativo de la imagen ${position}.`,
        },
      };
    }
    const upload = new FormData();
    upload.set("full", full, "full.webp");
    upload.set("thumb", thumb, "thumb.webp");
    upload.set("alt", parsedFields.data.alt);
    if (parsedFields.data.width) upload.set("width", String(parsedFields.data.width));
    if (parsedFields.data.height) upload.set("height", String(parsedFields.data.height));
    uploads.push(upload);
  }
  return { ok: true, uploads };
}

export async function action({ request }: Route.ActionArgs) {
  const context = await requirePanelContext(request);
  if (!canWrite(context.role, "products")) {
    return data(
      {
        ok: false as const,
        intent: "product-create",
        code: "FORBIDDEN",
        reason: "ROLE_FORBIDDEN",
        status: 403,
        fieldErrors: {},
      },
      { status: 403 },
    );
  }
  if (!context.panelStore) {
    fail(context.runtime.requestId, 500, "No pudimos cargar la tienda.", "panel.product_new_missing_store");
  }
  const form = await request.formData();
  const apiContext = {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };

  const name = String(form.get("name") ?? "").trim();
  const rawSlug = String(form.get("slug") ?? "").trim();
  const priceText = String(form.get("price") ?? "");
  const categoryId = String(form.get("categoryId") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();

  const validationFailure = (
    code: string,
    fieldErrors: Record<string, string> = {},
  ): ReturnType<typeof data> =>
    data(
      { ok: false as const, intent: "product-create", code, status: 400, fieldErrors },
      { status: 400 },
    );
  const mappedFailure = (error: unknown, event: string): ReturnType<typeof data> => {
    const mapped = panelActionFailure(context, event, error, "product-create");
    return data(mapped, { status: mapped.status ?? 400 });
  };

  const price = parsePriceToMinor(priceText, context.panelStore.currency);
  if (!price.ok) return validationFailure("VALIDATION_ERROR", { priceMinor: price.error });

  const parsed = productCreateSchema.safeParse({
    name,
    slug: rawSlug || slugifyCatalogName(name),
    description: description.length > 0 ? description : null,
    priceMinor: price.value,
    categoryId: categoryId.length > 0 ? categoryId : null,
    isActive: form.get("isActive") !== "false",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.map(String).join(".") || "name";
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return validationFailure("VALIDATION_ERROR", fieldErrors);
  }

  const images = parseProductImages(form);
  if (!images.ok) return validationFailure(images.code, images.fieldErrors ?? {});

  let product;
  try {
    product = await createPanelProduct(context.runtime.api, apiContext, parsed.data);
  } catch (error) {
    return mappedFailure(error, "panel.product_create_failed");
  }

  for (let i = 0; i < images.uploads.length; i += 1) {
    try {
      await uploadPanelProductImage(
        context.runtime.api,
        apiContext,
        product.id,
        images.uploads[i]!,
      );
    } catch (error) {
      const mapped = panelActionFailure(
        context,
        "panel.product_image_upload_failed",
        error,
        "product-create",
      );
      return data(
        {
          ...mapped,
          createdProductHref: panelHref(`productos/${product.id}`, { siteId: context.siteId }),
        },
        { status: mapped.status ?? 400 },
      );
    }
  }

  // El alta se queda en «Nuevo producto»: el formulario muestra el toast de
  // éxito y se limpia para cargar otro producto seguido.
  return data({
    ok: true as const,
    intent: "product-create",
    code: "product-created",
  });
}

export default function PanelProductNew({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>() as PanelActionData | undefined;

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        eyebrow="Catálogo"
        title="Nuevo producto"
        description="El identificador se genera del nombre, pero puedes cambiarlo antes de guardar."
        actions={
          <Button asChild variant="secondary" size="md">
            <Link to={panelHref("productos", { siteId: loaderData.siteId })}>Volver</Link>
          </Button>
        }
      />

      <PanelCard>
        <ProductForm
          mode="create"
          categories={loaderData.categories}
          currency={loaderData.currency}
          actionData={actionData}
        />
      </PanelCard>

      <PanelCard as="div" className="bg-surface-2">
        <h2 className="font-heading text-sm font-semibold">Sobre las imágenes</h2>
        <p className="mt-1 text-sm text-text-muted">
          Puedes adjuntar hasta 8 imágenes directamente arriba (se normalizan a WebP 1600 px + miniatura
          600 px en tu navegador) o gestionarlas luego desde la ficha del producto.
        </p>
      </PanelCard>
    </div>
  );
}
