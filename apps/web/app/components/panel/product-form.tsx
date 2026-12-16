import type { Currency, PanelCategory, PanelProduct } from "@tucatalogo/types";
import { Button, Checkbox, Input, Select, Textarea } from "@tucatalogo/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Form, Link, useFetcher, useNavigation, useSubmit } from "react-router";

import { normalizeProductImage, validateSourceImage } from "~/lib/image-normalize";
import {
  PRODUCT_IMAGE_LIMIT as MAX_PRODUCT_IMAGES,
  formatMinorForInput,
  parsePriceToMinor,
  slugifyCatalogName,
} from "~/lib/panel";
import {
  panelErrorCopy,
  useMutationFeedback,
  type PanelActionData,
  type PanelActionSuccess,
} from "~/lib/panel-feedback";
import { formatStorePrice } from "~/lib/price";

import { Field, PanelAlert, PanelToast } from "./panel-ui";

export interface ProductCreateFormResetSetters<T extends { previewUrl: string }> {
  setName: (value: string) => void;
  setSlug: (value: string) => void;
  setSlugTouched: (value: boolean) => void;
  setDescription: (value: string) => void;
  setPrice: (value: string) => void;
  setPriceTouched: (value: boolean) => void;
  setPriceSubmitAttempted: (value: boolean) => void;
  setCategoryId: (value: string) => void;
  setIsActive: (value: boolean) => void;
  setStagedImages: (value: T[]) => void;
  setUploadStatus: (value: string | null) => void;
  setClientError: (value: string | null) => void;
  setNormalizing: (value: boolean) => void;
}

/** Solo el éxito del alta (`product-create`) limpia el formulario. */
export function isProductCreateSuccess(
  data: PanelActionData | undefined,
): data is PanelActionSuccess {
  return Boolean(
    data &&
      data.ok &&
      data.intent === "product-create" &&
      data.code === "product-created",
  );
}

/**
 * Deja el formulario de alta listo para otro producto: limpia todos los
 * estados, revoca las vistas previas y vacía el input file nativo.
 */
export function resetProductCreateForm<T extends { previewUrl: string }>(
  setters: ProductCreateFormResetSetters<T>,
  stagedImages: T[],
  fileInput: { value: string } | null,
): void {
  for (const item of stagedImages) URL.revokeObjectURL(item.previewUrl);
  setters.setName("");
  setters.setSlug("");
  setters.setSlugTouched(false);
  setters.setDescription("");
  setters.setPrice("");
  setters.setPriceTouched(false);
  setters.setPriceSubmitAttempted(false);
  setters.setCategoryId("");
  setters.setIsActive(true);
  setters.setStagedImages([]);
  setters.setUploadStatus(null);
  setters.setClientError(null);
  setters.setNormalizing(false);
  if (fileInput) fileInput.value = "";
}

/**
 * El error cliente de precio solo se muestra tras interactuar con el campo
 * (blur o submit) o cuando ya hay texto inválido escrito. Así el alta no nace
 * en rojo con el precio vacío.
 */
export function shouldShowPriceClientError({
  touched,
  submitAttempted,
  price,
}: {
  touched: boolean;
  submitAttempted: boolean;
  price: string;
}): boolean {
  return touched || submitAttempted || price.length > 0;
}

/**
 * Formulario compartido de alta/edición. El precio se escribe en decimal y el
 * action lo convierte a unidad mínima; el slug se autogenera del nombre y se
 * puede editar antes de guardar.
 */
export function ProductForm({
  mode,
  product,
  categories,
  currency,
  actionData,
}: {
  mode: "create" | "edit";
  product?: PanelProduct;
  categories: PanelCategory[];
  currency: Currency;
  actionData?: PanelActionData;
}) {
  const id = useId();
  const submit = useSubmit();
  const navigation = useNavigation();
  const editFetcher = useFetcher<PanelActionData>();
  const activeActionData = mode === "edit" ? editFetcher.data : actionData;
  const feedback = useMutationFeedback(activeActionData);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(
    product ? formatMinorForInput(product.priceMinor, product.currency) : "",
  );
  const [priceTouched, setPriceTouched] = useState(false);
  const [priceSubmitAttempted, setPriceSubmitAttempted] = useState(false);
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? "");
  const [isActive, setIsActive] = useState(product?.isActive ?? true);
  const [stagedImages, setStagedImages] = useState<Array<{ file: File; previewUrl: string }>>([]);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [normalizing, setNormalizing] = useState(false);
  const submitting =
    normalizing ||
    (mode === "edit" ? editFetcher.state !== "idle" : navigation.state !== "idle");

  const stagedImagesRef = useRef(stagedImages);
  stagedImagesRef.current = stagedImages;

  useEffect(() => {
    return () => {
      for (const item of stagedImagesRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (mode !== "create" || !activeActionData) return;
    if (isProductCreateSuccess(activeActionData)) {
      resetProductCreateForm(
        {
          setName,
          setSlug,
          setSlugTouched,
          setDescription,
          setPrice,
          setPriceTouched,
          setPriceSubmitAttempted,
          setCategoryId,
          setIsActive,
          setStagedImages,
          setUploadStatus,
          setClientError,
          setNormalizing,
        },
        stagedImagesRef.current,
        fileInputRef.current,
      );
      return;
    }
    if (activeActionData.ok === false) {
      setNormalizing(false);
      setUploadStatus(null);
    }
  }, [activeActionData, mode]);

  useEffect(() => {
    if (mode === "edit" && product) setIsActive(product.isActive);
  }, [mode, product]);

  function handleSelectImages(event: React.ChangeEvent<HTMLInputElement>) {
    setClientError(null);
    const chosen = Array.from(event.currentTarget.files ?? []);
    if (chosen.length === 0) return;

    const remaining = MAX_PRODUCT_IMAGES - stagedImages.length;
    if (remaining <= 0) {
      setClientError(`Máximo ${MAX_PRODUCT_IMAGES} imágenes por producto.`);
      return;
    }

    const accepted: Array<{ file: File; previewUrl: string }> = [];
    for (const file of chosen.slice(0, remaining)) {
      const invalid = validateSourceImage(file);
      if (invalid) {
        setClientError(invalid);
        continue;
      }
      accepted.push({ file, previewUrl: URL.createObjectURL(file) });
    }
    if (accepted.length > 0) {
      setStagedImages((prev) => [...prev, ...accepted]);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeStagedImage(indexToRemove: number) {
    setStagedImages((prev) => {
      const target = prev[indexToRemove];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    setPriceSubmitAttempted(true);
    if (mode !== "create" || stagedImages.length === 0) return;
    event.preventDefault();
    setClientError(null);
    setNormalizing(true);

    try {
      const formData = new FormData(event.currentTarget);
      for (let i = 0; i < stagedImages.length; i += 1) {
        setUploadStatus(`Optimizando imagen ${i + 1} de ${stagedImages.length}...`);
        const normalized = await normalizeProductImage(stagedImages[i].file);
        formData.set(
          `image-${i}-full`,
          new File([normalized.full.blob], "full.webp", { type: "image/webp" }),
        );
        formData.set(
          `image-${i}-thumb`,
          new File([normalized.thumb.blob], "thumb.webp", { type: "image/webp" }),
        );
        formData.set(`image-${i}-alt`, name.trim() || "Imagen del producto");
        formData.set(`image-${i}-width`, String(normalized.full.width));
        formData.set(`image-${i}-height`, String(normalized.full.height));
      }

      setUploadStatus("Creando producto y subiendo imágenes...");
      // Un solo POST por `.data` con los campos y las imágenes ya normalizadas:
      // el action crea el producto una vez y sube cada imagen al API.
      submit(formData, { method: "post", encType: "multipart/form-data" });
    } catch (error) {
      setClientError(
        error instanceof Error ? error.message : "No pudimos procesar las imágenes.",
      );
      setUploadStatus(null);
      setNormalizing(false);
    }
  }

  const currencyOrDefault = product?.currency ?? currency;
  const parsedPrice = useMemo(
    () => parsePriceToMinor(price, currencyOrDefault),
    [price, currencyOrDefault],
  );
  const effectiveSlug = slugTouched ? slug : slugifyCatalogName(name);
  const showError =
    activeActionData &&
    activeActionData.ok === false &&
    activeActionData.intent === `product-${mode}`;
  const fieldErrors = showError ? activeActionData.fieldErrors ?? {} : {};
  const actionError = showError
    ? panelErrorCopy(activeActionData.code, activeActionData.reason)
    : null;
  const showInlineError = Boolean(showError && actionError);
  const clientPriceError =
    !parsedPrice.ok &&
    shouldShowPriceClientError({
      touched: priceTouched,
      submitAttempted: priceSubmitAttempted,
      price,
    })
      ? parsedPrice.error
      : undefined;
  const priceError = fieldErrors.priceMinor ?? clientPriceError;
  const formProps = {
    method: "post" as const,
    encType: "multipart/form-data" as const,
    onSubmit: handleSubmit,
    className: "flex flex-col gap-4",
    noValidate: true,
  };
  const formContent = (
    <>
      {feedback.message && !showInlineError ? (
        <PanelToast tone={feedback.tone} message={feedback.message} />
      ) : null}
      <input type="hidden" name="intent" value={mode === "create" ? "create" : "update"} />

      {showError && actionError ? (
        <PanelAlert
          tone="danger"
          title={
            activeActionData.createdProductHref
              ? "El producto se creó, pero falló una imagen"
              : "No se guardó el producto"
          }
          action={
            activeActionData.createdProductHref ? (
              <Button asChild variant="secondary" size="sm">
                <Link to={activeActionData.createdProductHref}>Ir al producto</Link>
              </Button>
            ) : undefined
          }
        >
          <p>{actionError}</p>
          {Object.entries(fieldErrors)
            .filter(([field]) => field !== "name" && field !== "slug")
            .map(([field, message]) => (
              <p key={field} className="mt-1 text-xs">
                {message}
              </p>
            ))}
        </PanelAlert>
      ) : null}

      {clientError ? (
        <PanelAlert tone="danger" title="Error al crear o subir imágenes">
          <p>{clientError}</p>
        </PanelAlert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={`${id}-name`}
          label="Nombre"
          error={fieldErrors.name}
          hint="Entre 2 y 120 caracteres."
          required
        >
          <Input
            id={`${id}-name`}
            name="name"
            value={name}
            maxLength={120}
            invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? `${id}-name-error` : `${id}-name-hint`}
            onChange={(event) => setName(event.currentTarget.value)}
            required
          />
        </Field>

        <Field
          id={`${id}-slug`}
          label="Identificador (slug)"
          error={fieldErrors.slug}
          hint="Solo minúsculas, números y guiones. Debe ser único en tu tienda."
          required
        >
          <Input
            id={`${id}-slug`}
            name="slug"
            value={effectiveSlug}
            maxLength={63}
            invalid={Boolean(fieldErrors.slug)}
            aria-describedby={fieldErrors.slug ? `${id}-slug-error` : `${id}-slug-hint`}
            onChange={(event) => {
              setSlugTouched(true);
              setSlug(event.currentTarget.value.toLowerCase());
            }}
            required
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          id={`${id}-price`}
          label={`Precio (${currencyOrDefault})`}
          error={priceError}
          hint={
            parsedPrice.ok
              ? `Se mostrará como ${formatStorePrice(parsedPrice.value, currencyOrDefault)}.`
              : "Decimal con coma o punto. No se convierte moneda."
          }
          required
        >
          <Input
            id={`${id}-price`}
            name="price"
            inputMode="decimal"
            value={price}
            invalid={Boolean(priceError)}
            aria-describedby={priceError ? `${id}-price-error` : `${id}-price-hint`}
            onChange={(event) => setPrice(event.currentTarget.value)}
            onBlur={() => setPriceTouched(true)}
            placeholder="49,90"
            required
          />
        </Field>

        <Field
          id={`${id}-category`}
          label="Categoría"
          error={fieldErrors.categoryId}
          hint="Opcional. Si borras la categoría, el producto queda sin categoría."
        >
          <Select
            id={`${id}-category`}
            name="categoryId"
            items={[
              { value: "", label: "Sin categoría" },
              ...categories.map((category) => ({
                value: category.id,
                label: category.name,
              })),
            ]}
            value={categoryId}
            onValueChange={setCategoryId}
            invalid={Boolean(fieldErrors.categoryId)}
            aria-describedby={
              fieldErrors.categoryId ? `${id}-category-error` : `${id}-category-hint`
            }
          />
        </Field>

        <Field id={`${id}-active`} label="Visibilidad" hint="Los productos ocultos no se publican.">
          <label
            htmlFor={`${id}-active-checkbox`}
            className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"
          >
            <Checkbox
              id={`${id}-active-checkbox`}
              checked={isActive}
              onCheckedChange={(checked) => setIsActive(checked === true)}
            />
            Visible en la tienda
          </label>
          <input type="hidden" name="isActive" value={isActive ? "true" : "false"} />
        </Field>
      </div>

      <Field
        id={`${id}-description`}
        label="Descripción"
        error={fieldErrors.description}
        hint="Máximo 2000 caracteres. Se muestra en la ficha del producto."
      >
        <Textarea
          id={`${id}-description`}
          name="description"
          value={description}
          maxLength={2000}
          rows={5}
          onChange={(event) => setDescription(event.currentTarget.value)}
        />
      </Field>

      {mode === "create" ? (
        <div className="rounded-[var(--radius-md)] border border-border bg-surface-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-text">Imágenes del producto (opcional)</p>
              <p className="text-xs text-text-muted">
                Hasta {MAX_PRODUCT_IMAGES} fotos (JPG, PNG o WebP, máx. 2 MB c/u). Se optimizan en tu navegador.
              </p>
            </div>
            <label className="inline-flex h-9 cursor-pointer items-center rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 text-xs font-medium text-text hover:bg-surface-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleSelectImages}
                disabled={submitting || stagedImages.length >= MAX_PRODUCT_IMAGES}
                className="sr-only"
              />
              Elegir imágenes ({stagedImages.length}/{MAX_PRODUCT_IMAGES})
            </label>
          </div>

          {stagedImages.length > 0 ? (
            <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {stagedImages.map((item, idx) => (
                <li
                  key={item.previewUrl}
                  className="relative aspect-square overflow-hidden rounded-[var(--radius-sm)] border border-border bg-surface"
                >
                  <img
                    src={item.previewUrl}
                    alt={`Vista previa ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeStagedImage(idx)}
                    disabled={submitting}
                    aria-label={`Quitar imagen ${idx + 1}`}
                    className="group absolute right-1.5 top-1.5 inline-flex size-10 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span
                      aria-hidden="true"
                      className="inline-flex size-6 items-center justify-center rounded-full bg-bg/90 text-[10px] font-semibold text-danger shadow-sm group-hover:bg-bg"
                    >
                      ✕
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={submitting}>
          {mode === "create" ? "Crear producto" : "Guardar cambios"}
        </Button>
        {submitting ? (
          <span role="status" className="text-xs text-text-muted">
            {uploadStatus ?? "Guardando…"}
          </span>
        ) : null}
        <span className="text-xs text-text-muted">
          {mode === "create"
            ? stagedImages.length > 0
              ? `Se creará el producto y se subirán ${stagedImages.length} ${stagedImages.length === 1 ? "imagen" : "imágenes"}.`
              : "También puedes añadir o reordenar imágenes después desde la ficha."
            : "Las imágenes se gestionan debajo de este formulario."}
        </span>
      </div>
    </>
  );

  return mode === "edit" ? (
    <editFetcher.Form {...formProps}>{formContent}</editFetcher.Form>
  ) : (
    <Form {...formProps}>{formContent}</Form>
  );
}
