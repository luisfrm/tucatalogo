import {
  createPanelHero,
  deletePanelHero,
  listPanelHero,
  reorderPanelHero,
  replacePanelHeroImages,
  updatePanelHero,
} from "@tucatalogo/api-client";
import { canWrite, documentUrl } from "@tucatalogo/shared";
import { ctaUrlSchema, heroUpdateSchema } from "@tucatalogo/types";
import { Button, Checkbox } from "@tucatalogo/ui";
import { data, useFetcher } from "react-router";

import type { Route } from "./+types/hero";

import { HeroCreateForm, HeroImagesForm } from "~/components/panel/image-uploaders";
import {
  ConfirmDeleteDialog,
  Field,
  PanelCard,
  PanelEmpty,
  PanelFlash,
  PanelPageHeader,
  StatusBadge,
} from "~/components/panel/panel-ui";
import {
  HERO_SLIDE_LIMIT,
  IMAGE_INPUT_MAX_BYTES,
  moveItem,
  panelFlashMessage,
  type PanelActionData,
} from "~/lib/panel";
import { useMutationFeedback } from "~/lib/panel-feedback";
import {
  handlePanelLoaderError,
  panelActionFailure,
  requirePanelContext,
  requirePanelPermission,
} from "~/lib/panel.server";

function imageFromForm(form: FormData, field: string): File | null {
  const value = form.get(field);
  return value instanceof File && value.size > 0 ? value : null;
}

function validateHeroFile(file: File | null, field: string): string | null {
  if (!file) return `Falta la imagen de ${field}.`;
  if (file.type !== "image/webp") {
    return `La imagen de ${field} debe llegar ya normalizada a WebP por el navegador.`;
  }
  if (file.size > IMAGE_INPUT_MAX_BYTES) return `La imagen de ${field} supera los 2 MB.`;
  return null;
}

function ctaError(label: string, url: string): string | null {
  const hasLabel = label.trim().length > 0;
  const hasUrl = url.trim().length > 0;
  if (hasLabel !== hasUrl) {
    return "El botón necesita texto y enlace, o ninguno de los dos.";
  }
  if (hasUrl) {
    const parsed = ctaUrlSchema.safeParse(url.trim());
    if (!parsed.success) return parsed.error.issues[0]?.message ?? "El enlace no es válido.";
  }
  return null;
}

export async function loader({ request }: Route.LoaderArgs) {
  const context = await requirePanelContext(request);
  requirePanelPermission(context, "hero", "read");
  try {
    const hero = await listPanelHero(context.runtime.api, {
      storeSlug: context.slug,
      cookie: context.cookie,
      clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
    });
    return {
      role: context.role,
      siteId: context.siteId,
      items: hero.items,
      limit: hero.limit || HERO_SLIDE_LIMIT,
      flash: panelFlashMessage(documentUrl(request).searchParams.get("ok")),
    };
  } catch (error) {
    handlePanelLoaderError(request, context, error, "panel.hero_failed");
  }
}

export function meta() {
  return [
    { title: "Hero · Panel" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function action({ request }: Route.ActionArgs) {
  const context = await requirePanelContext(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  if (!canWrite(context.role, "hero")) {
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
  const apiContext = {
    storeSlug: context.slug,
    cookie: context.cookie,
    clientIp: request.headers.get("cf-connecting-ip") ?? undefined,
  };
  const failure = (
    actionIntent: string,
    error: unknown,
    extra: Record<string, unknown> = {},
  ): ReturnType<typeof data> => {
    const mapped = panelActionFailure(context, "panel.hero_action_failed", error, actionIntent);
    return data({ ...mapped, ...extra }, { status: mapped.status ?? 400 });
  };
  const validationFailure = (
    actionIntent: string,
    code: string,
    fieldErrors: Record<string, string> = {},
    extra: Record<string, unknown> = {},
  ): ReturnType<typeof data> =>
    data(
      { ok: false as const, intent: actionIntent, code, status: 400, fieldErrors, ...extra },
      { status: 400 },
    );
  const fileCode = (message: string): string =>
    message.includes("WebP")
      ? "IMAGE_TYPE_INVALID"
      : message.includes("2 MB")
        ? "IMAGE_TOO_LARGE"
        : "IMAGE_MISSING";

  if (intent === "create-hero") {
    const desktop = imageFromForm(form, "desktop");
    const mobile = imageFromForm(form, "mobile");
    const fileError =
      validateHeroFile(desktop, "escritorio") ?? validateHeroFile(mobile, "móvil");
    if (fileError) return validationFailure(intent, fileCode(fileError));

    const title = String(form.get("title") ?? "").trim();
    const subtitle = String(form.get("subtitle") ?? "").trim();
    const ctaLabel = String(form.get("ctaLabel") ?? "").trim();
    const ctaUrl = String(form.get("ctaUrl") ?? "").trim();
    const cta = ctaError(ctaLabel, ctaUrl);
    if (cta) return validationFailure(intent, "HERO_CTA_INCOMPLETE", { ctaUrl: cta });

    const upload = new FormData();
    upload.set("desktop", desktop!, "desktop.webp");
    upload.set("mobile", mobile!, "mobile.webp");
    if (title) upload.set("title", title.slice(0, 120));
    if (subtitle) upload.set("subtitle", subtitle.slice(0, 200));
    if (ctaLabel) upload.set("ctaLabel", ctaLabel.slice(0, 40));
    if (ctaUrl) upload.set("ctaUrl", ctaUrl.slice(0, 500));
    upload.set("isActive", form.get("isActive") === "false" ? "false" : "true");

    try {
      await createPanelHero(context.runtime.api, apiContext, upload);
      return data({ ok: true as const, intent, code: "hero-created" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "update-hero") {
    const slideId = String(form.get("slideId") ?? "");
    const ctaLabel = String(form.get("ctaLabel") ?? "").trim();
    const ctaUrl = String(form.get("ctaUrl") ?? "").trim();
    const cta = ctaError(ctaLabel, ctaUrl);
    if (cta) return validationFailure(intent, "HERO_CTA_INCOMPLETE", { ctaUrl: cta }, { slideId });

    const title = String(form.get("title") ?? "").trim();
    const subtitle = String(form.get("subtitle") ?? "").trim();
    const parsed = heroUpdateSchema.safeParse({
      title: title.length > 0 ? title : null,
      subtitle: subtitle.length > 0 ? subtitle : null,
      ctaLabel: ctaLabel.length > 0 ? ctaLabel : null,
      ctaUrl: ctaUrl.length > 0 ? ctaUrl : null,
      isActive: form.get("isActive") === "true",
    });

    if (!slideId) return validationFailure(intent, "MISSING_ID");
    if (!parsed.success) {
      return validationFailure(
        intent,
        "VALIDATION_ERROR",
        { title: parsed.error.issues[0]?.message ?? "Revisa los datos del slide." },
        { slideId },
      );
    }

    try {
      await updatePanelHero(context.runtime.api, apiContext, slideId, parsed.data);
      return data({ ok: true as const, intent, slideId, code: "hero-updated" });
    } catch (error) {
      return failure(intent, error, { slideId });
    }
  }

  if (intent === "toggle-hero") {
    const slideId = String(form.get("slideId") ?? "");
    if (!slideId) return validationFailure(intent, "MISSING_ID");
    try {
      await updatePanelHero(context.runtime.api, apiContext, slideId, {
        isActive: form.get("isActive") === "true",
      });
      return data({ ok: true as const, intent, slideId, code: "hero-updated" });
    } catch (error) {
      return failure(intent, error, { slideId });
    }
  }

  if (intent === "delete-hero") {
    const slideId = String(form.get("slideId") ?? "");
    if (!slideId) return validationFailure(intent, "MISSING_ID");
    if (form.get("confirm") !== "eliminar") {
      return validationFailure(intent, "CONFIRM_REQUIRED", {}, { slideId });
    }
    try {
      await deletePanelHero(context.runtime.api, apiContext, slideId);
      return data({ ok: true as const, intent, slideId, code: "hero-deleted" });
    } catch (error) {
      return failure(intent, error, { slideId });
    }
  }

  if (intent === "reorder-hero") {
    const slideId = String(form.get("slideId") ?? "");
    const direction = form.get("direction") === "up" ? "up" : "down";
    if (!slideId) return validationFailure(intent, "MISSING_ID");
    try {
      const hero = await listPanelHero(context.runtime.api, apiContext);
      const next = moveItem(
        hero.items.map((slide) => slide.id),
        slideId,
        direction,
      );
      if (!next) return validationFailure(intent, "REORDER_EXTREME");
      await reorderPanelHero(context.runtime.api, apiContext, { ids: next });
      return data({ ok: true as const, intent, code: "hero-reordered" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "replace-hero-images") {
    const slideId = String(form.get("slideId") ?? "");
    const desktop = imageFromForm(form, "desktop");
    const mobile = imageFromForm(form, "mobile");
    const fileError =
      validateHeroFile(desktop, "escritorio") ?? validateHeroFile(mobile, "móvil");
    if (!slideId) return validationFailure(intent, "MISSING_ID");
    if (fileError) return validationFailure(intent, fileCode(fileError), {}, { slideId });
    const upload = new FormData();
    upload.set("desktop", desktop!, "desktop.webp");
    upload.set("mobile", mobile!, "mobile.webp");
    try {
      await replacePanelHeroImages(context.runtime.api, apiContext, slideId, upload);
      return data({ ok: true as const, intent, slideId, code: "hero-images-updated" });
    } catch (error) {
      return failure(intent, error, { slideId });
    }
  }

  return validationFailure(intent, "UNKNOWN_INTENT");
}

export default function PanelHero({ loaderData }: Route.ComponentProps) {
  const fetcher = useFetcher<PanelActionData>();
  const actionFieldErrors =
    fetcher.data && !fetcher.data.ok ? fetcher.data.fieldErrors ?? {} : {};
  const heroUpdateFieldKeys = new Set(["title", "subtitle", "ctaLabel", "ctaUrl"]);
  const fieldErrorsPainted =
    fetcher.data && !fetcher.data.ok
      ? fetcher.data.intent === "update-hero" &&
        Object.keys(actionFieldErrors).every((key) => heroUpdateFieldKeys.has(key))
      : true;
  useMutationFeedback(fetcher.data, { fieldErrorsPainted });
  const pending = fetcher.state !== "idle";
  const canEdit = canWrite(loaderData.role, "hero");
  const canCreate = canEdit && loaderData.items.length < loaderData.limit;
  const slideFieldError = (slideId: string, field: string) =>
    fetcher.data &&
    !fetcher.data.ok &&
    fetcher.data.intent === "update-hero" &&
    fetcher.data.slideId === slideId
      ? fetcher.data.fieldErrors?.[field]
      : undefined;

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        eyebrow="Portada"
        title="Hero"
        description={
          <p>
            {loaderData.items.length} de {loaderData.limit} slides. Cada slide necesita una imagen
            de escritorio (1600 × 900) y otra de móvil (900 × 1200), con recorte centrado.
          </p>
        }
      />

      <PanelFlash message={loaderData.flash} />

      {canEdit ? (
        <PanelCard>
          <h2 className="font-heading text-base font-semibold">Añadir slide</h2>
          {canCreate ? (
            <div className="mt-3">
              <HeroCreateForm
                disabled={pending}
                defaults={{ title: "", subtitle: "", ctaLabel: "", ctaUrl: "" }}
              />
            </div>
          ) : (
            <p className="mt-1 text-sm text-text-muted">
              Alcanzaste el máximo de {loaderData.limit} slides. Elimina uno para añadir otro.
            </p>
          )}
        </PanelCard>
      ) : null}

      {loaderData.items.length === 0 ? (
        <PanelEmpty
          title="El hero está vacío"
          description="La tienda mostrará solo el catálogo. Añade un slide para destacar una campaña."
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {loaderData.items.map((slide, index) => (
            <li key={slide.id}>
              <PanelCard as="article" className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {slide.title ?? "Slide sin título"}{" "}
                      <span className="text-xs text-text-muted">#{index + 1}</span>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <StatusBadge tone={slide.isActive ? "success" : "neutral"}>
                        {slide.isActive ? "Visible" : "Oculto"}
                      </StatusBadge>
                      {slide.ctaLabel ? (
                        <span className="text-xs text-text-muted">
                          CTA: {slide.ctaLabel} → {slide.ctaUrl}
                        </span>
                      ) : (
                        <span className="text-xs text-text-muted">Sin botón</span>
                      )}
                    </div>
                  </div>

                  {canEdit ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="reorder-hero" />
                        <input type="hidden" name="slideId" value={slide.id} />
                        <input type="hidden" name="direction" value="up" />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          disabled={index === 0}
                          loading={pending && index !== 0}
                          aria-label="Subir slide"
                        >
                          ↑
                        </Button>
                      </fetcher.Form>
                      <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="reorder-hero" />
                        <input type="hidden" name="slideId" value={slide.id} />
                        <input type="hidden" name="direction" value="down" />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          disabled={index === loaderData.items.length - 1}
                          loading={pending && index !== loaderData.items.length - 1}
                          aria-label="Bajar slide"
                        >
                          ↓
                        </Button>
                      </fetcher.Form>
                      <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="toggle-hero" />
                        <input type="hidden" name="slideId" value={slide.id} />
                        <input type="hidden" name="isActive" value={slide.isActive ? "false" : "true"} />
                        <Button type="submit" variant="secondary" size="sm" loading={pending}>
                          {slide.isActive ? "Ocultar" : "Mostrar"}
                        </Button>
                      </fetcher.Form>
                      <ConfirmDeleteDialog
                        triggerLabel="Eliminar"
                        title="Eliminar slide del hero"
                        description="Se borrarán las dos imágenes (escritorio y móvil) de este slide."
                        confirmLabel="Eliminar slide"
                        intent="delete-hero"
                        fields={{ slideId: slide.id }}
                        disabled={pending}
                        loading={pending}
                        fetcher={fetcher}
                      />
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                  <figure>
                    <img
                      src={slide.desktopUrl}
                      alt={slide.title ?? "Vista de escritorio del slide"}
                      className="aspect-video w-full rounded-[var(--radius-sm)] border border-border object-cover"
                    />
                    <figcaption className="mt-1 text-xs text-text-muted">Escritorio</figcaption>
                  </figure>
                  <figure>
                    <img
                      src={slide.mobileUrl}
                      alt={slide.title ?? "Vista móvil del slide"}
                      className="mx-auto aspect-[3/4] w-full max-w-40 rounded-[var(--radius-sm)] border border-border object-cover"
                    />
                    <figcaption className="mt-1 text-xs text-text-muted">Móvil</figcaption>
                  </figure>
                </div>

                {canEdit ? (
                  <>
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-primary">
                        Editar textos, botón y visibilidad
                      </summary>
                      <fetcher.Form method="post" className="mt-2 flex flex-col gap-3" noValidate>
                        <input type="hidden" name="intent" value="update-hero" />
                        <input type="hidden" name="slideId" value={slide.id} />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field
                            id={`hero-title-${slide.id}`}
                            label="Título"
                            error={slideFieldError(slide.id, "title")}
                          >
                            <input
                              id={`hero-title-${slide.id}`}
                              name="title"
                              defaultValue={slide.title ?? ""}
                              maxLength={120}
                              aria-invalid={Boolean(slideFieldError(slide.id, "title")) || undefined}
                              aria-describedby={
                                slideFieldError(slide.id, "title")
                                  ? `hero-title-${slide.id}-error`
                                  : undefined
                              }
                              className="block h-11 w-full rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 text-base sm:text-sm focus-visible:border-2 focus-visible:border-[var(--color-primary)] focus-visible:outline-none aria-[invalid=true]:border-[var(--color-danger)] aria-[invalid=true]:focus-visible:border-[var(--color-danger)]"
                            />
                          </Field>
                          <Field
                            id={`hero-subtitle-${slide.id}`}
                            label="Subtítulo"
                            error={slideFieldError(slide.id, "subtitle")}
                          >
                            <input
                              id={`hero-subtitle-${slide.id}`}
                              name="subtitle"
                              defaultValue={slide.subtitle ?? ""}
                              maxLength={200}
                              aria-invalid={Boolean(slideFieldError(slide.id, "subtitle")) || undefined}
                              aria-describedby={
                                slideFieldError(slide.id, "subtitle")
                                  ? `hero-subtitle-${slide.id}-error`
                                  : undefined
                              }
                              className="block h-11 w-full rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 text-base sm:text-sm focus-visible:border-2 focus-visible:border-[var(--color-primary)] focus-visible:outline-none aria-[invalid=true]:border-[var(--color-danger)] aria-[invalid=true]:focus-visible:border-[var(--color-danger)]"
                            />
                          </Field>
                          <Field
                            id={`hero-cta-label-${slide.id}`}
                            label="Texto del botón"
                            error={slideFieldError(slide.id, "ctaLabel")}
                          >
                            <input
                              id={`hero-cta-label-${slide.id}`}
                              name="ctaLabel"
                              defaultValue={slide.ctaLabel ?? ""}
                              maxLength={40}
                              aria-invalid={Boolean(slideFieldError(slide.id, "ctaLabel")) || undefined}
                              aria-describedby={
                                slideFieldError(slide.id, "ctaLabel")
                                  ? `hero-cta-label-${slide.id}-error`
                                  : undefined
                              }
                              className="block h-11 w-full rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 text-base sm:text-sm focus-visible:border-2 focus-visible:border-[var(--color-primary)] focus-visible:outline-none aria-[invalid=true]:border-[var(--color-danger)] aria-[invalid=true]:focus-visible:border-[var(--color-danger)]"
                            />
                          </Field>
                          <Field
                            id={`hero-cta-url-${slide.id}`}
                            label="Enlace del botón"
                            hint="https://… o ruta interna /…"
                            error={slideFieldError(slide.id, "ctaUrl")}
                          >
                            <input
                              id={`hero-cta-url-${slide.id}`}
                              name="ctaUrl"
                              defaultValue={slide.ctaUrl ?? ""}
                              maxLength={500}
                              aria-invalid={Boolean(slideFieldError(slide.id, "ctaUrl")) || undefined}
                              aria-describedby={
                                slideFieldError(slide.id, "ctaUrl")
                                  ? `hero-cta-url-${slide.id}-error`
                                  : undefined
                              }
                              className="block h-11 w-full rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 text-base sm:text-sm focus-visible:border-2 focus-visible:border-[var(--color-primary)] focus-visible:outline-none aria-[invalid=true]:border-[var(--color-danger)] aria-[invalid=true]:focus-visible:border-[var(--color-danger)]"
                            />
                          </Field>
                        </div>
                        <label
                          htmlFor={`hero-active-${slide.id}`}
                          className="flex cursor-pointer items-center gap-2 text-sm"
                        >
                          <Checkbox
                            id={`hero-active-${slide.id}`}
                            name="isActive"
                            value="true"
                            defaultChecked={slide.isActive}
                          />
                          Visible en la tienda
                        </label>
                        <div>
                          <Button type="submit" variant="secondary" size="sm" loading={pending}>
                            Guardar slide
                          </Button>
                        </div>
                      </fetcher.Form>
                    </details>

                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-primary">
                        Reemplazar imágenes
                      </summary>
                      <div className="mt-2">
                        <HeroImagesForm slideId={slide.id} />
                      </div>
                    </details>
                  </>
                ) : null}
              </PanelCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
