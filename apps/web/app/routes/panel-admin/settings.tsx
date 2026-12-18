import {
  deletePanelStore,
  deleteStoreLogo,
  reactivatePanelStore,
  suspendPanelStore,
  updatePanelStore,
  uploadStoreLogo,
} from "@tucatalogo/api-client";
import { canWrite, type PermissionModule } from "@tucatalogo/shared";
import {
  panelDeleteStoreSchema,
  panelStoreUpdateSchema,
  panelSuspendStoreSchema,
} from "@tucatalogo/types";
import { listThemeMetadata } from "@tucatalogo/themes";
import { Button, Checkbox, Input, PasswordInput } from "@tucatalogo/ui";
import { Form, data, useActionData, useFetcher, useNavigation } from "react-router";

import type { Route } from "./+types/settings";

import { LogoUploader } from "~/components/panel/image-uploaders";
import { SettingsForm } from "~/components/panel/settings-form";
import {
  ConfirmDeleteDialog,
  Field,
  FormError,
  PanelAlert,
  PanelCard,
  PanelPageHeader,
  StatusBadge,
} from "~/components/panel/panel-ui";
import {
  APPLE_TOUCH_ICON_MAX_BYTES,
  FAVICON_MAX_BYTES,
} from "~/lib/image-normalize";
import {
  IMAGE_INPUT_MAX_BYTES,
  type PanelActionData,
} from "~/lib/panel";
import {
  panelErrorCopy,
  useLatestPanelFeedback,
} from "~/lib/panel-feedback";
import {
  panelActionFailure,
  redirectTo,
  requirePanelContext,
  requirePanelPermission,
} from "~/lib/panel.server";
import { fail } from "~/lib/runtime.server";
import { panelHref } from "~/lib/urls";

const SETTINGS_INTENT_MODULE: Record<string, PermissionModule> = {
  "save-store": "settings",
  "upload-logo": "logo",
  "delete-logo": "logo",
  suspend: "store_status",
  reactivate: "store_status",
  "delete-store": "store_delete",
};

export async function loader({ request }: Route.LoaderArgs) {
  const context = await requirePanelContext(request);
  requirePanelPermission(context, "settings", "read");
  if (!context.panelStore) {
    fail(context.runtime.requestId, 500, "No pudimos cargar la tienda.", "panel.settings_missing_store");
  }
  // `listThemeMetadata()` sale del registro estático de `packages/themes`: los
  // mismos ids que resuelve `getTheme`, así que aquí no hay CSS de temas que
  // emitir ni un `ThemeNotAvailableError` que capturar. Un `theme_id` corrupto
  // en D1 lo rechaza `root.loader` con `fail(500, "theme.invalid_panel_theme")`;
  // si el registro se corrompiera, `ThemePreview` lanza en SSR (500), nunca
  // pinta un tema por defecto.
  const themes = listThemeMetadata();

  return {
    role: context.role,
    siteId: context.siteId,
    store: context.panelStore,
    themes,
  };
}

export function meta({ matches }: Route.MetaArgs) {
  const data = matches.at(-1)?.loaderData as { store?: { name?: string } } | undefined;
  return [
    { title: `Ajustes · ${data?.store?.name ?? "Panel"}` },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

function fieldErrorsFromZod(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "store";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

export async function action({ request }: Route.ActionArgs) {
  const context = await requirePanelContext(request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const requiredModule = SETTINGS_INTENT_MODULE[intent];
  if (requiredModule && !canWrite(context.role, requiredModule)) {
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
    const mapped = panelActionFailure(
      context,
      "panel.settings_action_failed",
      error,
      actionIntent,
    );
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

  if (intent === "save-store") {
    const whatsappNumber = String(form.get("whatsappNumber") ?? "").trim();
    const whatsappTemplate = String(form.get("whatsappMessageTemplate") ?? "").trim();
    const address = String(form.get("address") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const bio = String(form.get("bio") ?? "").trim();

    const parsed = panelStoreUpdateSchema.safeParse({
      name: String(form.get("name") ?? "").trim(),
      themeId: String(form.get("themeId") ?? "").trim(),
      colorModeDefault: String(form.get("colorModeDefault") ?? "light"),
      currency: String(form.get("currency") ?? ""),
      address: address.length > 0 ? address : null,
      phone: phone.length > 0 ? phone : null,
      bio: bio.length > 0 ? bio : null,
      whatsappNumber: whatsappNumber.length > 0 ? whatsappNumber : null,
      whatsappMessageTemplate: whatsappTemplate.length > 0 ? whatsappTemplate : null,
    });

    if (!parsed.success) {
      return validationFailure(intent, "VALIDATION_ERROR", fieldErrorsFromZod(parsed.error));
    }

    try {
      await updatePanelStore(context.runtime.api, apiContext, parsed.data);
      return data({ ok: true as const, intent, code: "store-saved" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "upload-logo") {
    const logo = form.get("logo");
    if (!(logo instanceof File) || logo.size === 0) {
      return validationFailure(intent, "IMAGE_MISSING");
    }
    if (logo.type !== "image/webp") {
      return validationFailure(intent, "IMAGE_TYPE_INVALID");
    }
    if (logo.size > IMAGE_INPUT_MAX_BYTES) {
      return validationFailure(intent, "IMAGE_TOO_LARGE");
    }

    const favicon = form.get("favicon");
    if (!(favicon instanceof File) || favicon.size === 0) {
      return validationFailure(intent, "VALIDATION_ERROR", {
        favicon: panelErrorCopy("VALIDATION_ERROR", "FAVICON_MISSING"),
      });
    }
    if (favicon.type !== "image/png") {
      return validationFailure(intent, "VALIDATION_ERROR", {
        favicon: panelErrorCopy("VALIDATION_ERROR", "FAVICON_TYPE_INVALID"),
      });
    }
    if (favicon.size > FAVICON_MAX_BYTES) {
      return validationFailure(intent, "VALIDATION_ERROR", {
        favicon: panelErrorCopy("VALIDATION_ERROR", "FAVICON_TOO_LARGE"),
      });
    }

    const appleTouchIcon = form.get("appleTouchIcon");
    if (appleTouchIcon !== null && appleTouchIcon !== "") {
      if (!(appleTouchIcon instanceof File) || appleTouchIcon.size === 0) {
        return validationFailure(intent, "VALIDATION_ERROR", {
          appleTouchIcon: panelErrorCopy("VALIDATION_ERROR", "FAVICON_MISSING"),
        });
      }
      if (appleTouchIcon.type !== "image/png") {
        return validationFailure(intent, "VALIDATION_ERROR", {
          appleTouchIcon: panelErrorCopy("VALIDATION_ERROR", "FAVICON_TYPE_INVALID"),
        });
      }
      if (appleTouchIcon.size > APPLE_TOUCH_ICON_MAX_BYTES) {
        return validationFailure(intent, "VALIDATION_ERROR", {
          appleTouchIcon: panelErrorCopy("VALIDATION_ERROR", "FAVICON_TOO_LARGE"),
        });
      }
    }

    const upload = new FormData();
    upload.set("logo", logo, "logo.webp");
    upload.set("favicon", favicon, "favicon-32.png");
    if (appleTouchIcon instanceof File) {
      upload.set("appleTouchIcon", appleTouchIcon, "apple-touch-icon-180.png");
    }
    try {
      const result = await uploadStoreLogo(context.runtime.api, apiContext, upload);
      return data({
        ok: true as const,
        intent,
        code: "logo-updated",
        logoUrl: result.logoUrl,
        faviconUrl: result.faviconUrl,
      });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "delete-logo") {
    if (form.get("confirm") !== "eliminar") return validationFailure(intent, "CONFIRM_REQUIRED");
    try {
      await deleteStoreLogo(context.runtime.api, apiContext);
      return data({ ok: true as const, intent, code: "logo-deleted" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "suspend") {
    if (form.get("confirm") !== "suspender") return validationFailure(intent, "CONFIRM_REQUIRED");
    const parsed = panelSuspendStoreSchema.safeParse({
      reason: String(form.get("reason") ?? ""),
    });
    if (!parsed.success) {
      return validationFailure(intent, "VALIDATION_ERROR", fieldErrorsFromZod(parsed.error));
    }
    try {
      await suspendPanelStore(context.runtime.api, apiContext, parsed.data);
      return data({ ok: true as const, intent, code: "store-suspended" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "reactivate") {
    try {
      await reactivatePanelStore(context.runtime.api, apiContext);
      return data({ ok: true as const, intent, code: "store-reactivated" });
    } catch (error) {
      return failure(intent, error);
    }
  }

  if (intent === "delete-store") {
    const parsed = panelDeleteStoreSchema.safeParse({
      password: String(form.get("password") ?? ""),
      confirmSlug: String(form.get("confirmSlug") ?? "").trim(),
    });
    if (!parsed.success) {
      return validationFailure(intent, "VALIDATION_ERROR", fieldErrorsFromZod(parsed.error));
    }
    if (form.get("confirm") !== "eliminar") return validationFailure(intent, "CONFIRM_REQUIRED");

    try {
      await deletePanelStore(context.runtime.api, apiContext, parsed.data);
      // La tienda ya no existe: la página de confirmación no depende de sesión.
      return redirectTo(panelHref("eliminada", { siteId: context.siteId }));
    } catch (error) {
      const mapped = panelActionFailure(
        context,
        "panel.settings_delete_failed",
        error,
        intent,
      );
      if (mapped.reason === "INVALID_PASSWORD") {
        mapped.fieldErrors = {
          ...mapped.fieldErrors,
          password: panelErrorCopy(mapped.code, "INVALID_PASSWORD"),
        };
      }
      if (mapped.reason === "CONFIRM_SLUG_MISMATCH") {
        mapped.fieldErrors = {
          ...mapped.fieldErrors,
          confirmSlug: panelErrorCopy(mapped.code, "CONFIRM_SLUG_MISMATCH"),
        };
      }
      return data(mapped, { status: mapped.status ?? 400 });
    }
  }

  return validationFailure(intent, "UNKNOWN_INTENT");
}

export default function PanelSettings({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>() as PanelActionData | undefined;
  const navigation = useNavigation();
  const fetcher = useFetcher<PanelActionData>();
  const settingsFieldKeys = new Set(["reason", "password", "confirmSlug"]);
  const hasUnpaintedFieldErrors = (data: PanelActionData | undefined) =>
    Boolean(
      data &&
        !data.ok &&
        Object.keys(data.fieldErrors ?? {}).some((key) => !settingsFieldKeys.has(key)),
    );
  const feedback = useLatestPanelFeedback(actionData, fetcher.data, {
    fieldErrorsPainted: !hasUnpaintedFieldErrors(actionData) && !hasUnpaintedFieldErrors(fetcher.data),
  });
  const pending = navigation.state === "submitting" || fetcher.state !== "idle";
  const { store, role } = loaderData;
  const canEditSettings = canWrite(role, "settings");
  const canEditLogo = canWrite(role, "logo");
  const canManageStatus = canWrite(role, "store_status");
  const canDeleteStore = canWrite(role, "store_delete");
  const fieldErrors = feedback.fieldErrors;
  const suspended = store.status === "suspended";
  const suspendedByAdmin = suspended && store.suspendedBy === "admin";

  return (
    <div className="flex flex-col gap-5">
      <PanelPageHeader
        eyebrow="Configuración"
        title="Ajustes de la tienda"
        description={
          <p className="flex flex-wrap items-center gap-2">
            <StatusBadge
              tone={store.status === "active" ? "success" : suspended ? "danger" : "warning"}
            >
              {store.status === "active" ? "Activa" : suspended ? "Suspendida" : "Pendiente"}
            </StatusBadge>
            <span className="font-mono text-xs">{store.slug}</span>
            <span>· {store.owner.email}</span>
          </p>
        }
      />

      {canEditSettings ? (
        <PanelCard>
          <h2 className="font-heading text-base font-semibold">Datos y apariencia</h2>
          <p className="mt-1 text-sm text-text-muted">
            El panel mantiene su superficie neutral; el tema se aplica al catálogo público con su
            propia paleta, tipografía y radios.
          </p>
          <div className="mt-4">
            <SettingsForm store={store} themes={loaderData.themes} />
          </div>
        </PanelCard>
      ) : null}

      {canEditLogo ? (
        <PanelCard>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-heading text-base font-semibold">Logo</h2>
              <p className="mt-1 text-sm text-text-muted">
                Se muestra en la cabecera de la tienda y como favicon. Se normaliza en el navegador.
              </p>
            </div>
            {store.logoUrl ? (
              <ConfirmDeleteDialog
                triggerLabel="Quitar logo"
                title="Quitar logo de la tienda"
                description="Se eliminará el logo actual y la cabecera mostrará solo el nombre de tu tienda."
                confirmLabel="Quitar logo"
                intent="delete-logo"
                disabled={pending}
                loading={pending}
                fetcher={fetcher}
              />
            ) : null}
          </div>
          <div className="mt-3">
            <LogoUploader currentLogoUrl={store.logoUrl} />
          </div>
        </PanelCard>
      ) : null}

      {canManageStatus ? (
        <PanelCard className={suspendedByAdmin ? "border-danger/40" : "border-warning/40"}>
          <h2 className="font-heading text-base font-semibold">Estado de la tienda</h2>

          {suspendedByAdmin ? (
            <div className="mt-3 flex flex-col gap-2">
              <PanelAlert tone="danger" title="Suspendida por TuCatálogo">
                <p>
                  El catálogo público responde 404. No puedes reactivarla desde el panel; contacta
                  con el equipo de TuCatálogo.
                </p>
                {store.suspendedReason ? (
                  <p className="mt-1">
                    Motivo: <strong>{store.suspendedReason}</strong>
                  </p>
                ) : null}
              </PanelAlert>
            </div>
          ) : suspended ? (
            <div className="mt-3 flex flex-col gap-3">
              <PanelAlert tone="warning" title="La tienda está suspendida">
                <p>
                  El catálogo público responde 404. Puedes reactivarla ahora mismo: los datos y las
                  imágenes se conservan.
                </p>
              </PanelAlert>
              <fetcher.Form method="post">
                <input type="hidden" name="intent" value="reactivate" />
                <Button type="submit" loading={pending}>
                  Reactivar tienda
                </Button>
              </fetcher.Form>
            </div>
          ) : (
            <details className="mt-3">
              <summary className="inline-flex h-11 cursor-pointer list-none items-center rounded-[var(--radius-md)] border-[length:var(--border-width)] border-warning/60 bg-surface px-4 text-sm font-medium hover:bg-surface-2 sm:h-9">
                Suspender la tienda
              </summary>
              <fetcher.Form method="post" className="mt-3 flex flex-col gap-3" noValidate>
                <input type="hidden" name="intent" value="suspend" />
                <Field
                  id="suspend-reason"
                  label="Motivo (opcional)"
                  hint="Solo lo verás tú en el panel. El storefront no revela motivos."
                  error={fieldErrors.reason}
                >
                  <Input
                    id="suspend-reason"
                    name="reason"
                    maxLength={300}
                    invalid={Boolean(fieldErrors.reason)}
                    aria-describedby={fieldErrors.reason ? "suspend-reason-error" : "suspend-reason-hint"}
                  />
                </Field>
                <label
                  htmlFor="suspend-store-confirm"
                  className="flex cursor-pointer items-start gap-2 text-sm"
                >
                  <Checkbox
                    id="suspend-store-confirm"
                    name="confirm"
                    value="suspender"
                    required
                    className="mt-0.5"
                  />
                  Entiendo que la tienda dejará de ser pública (404) hasta que la reactive.
                </label>
                <div>
                  <Button type="submit" variant="secondary" loading={pending}>
                    Suspender tienda
                  </Button>
                </div>
              </fetcher.Form>
            </details>
          )}
        </PanelCard>
      ) : null}

      {canDeleteStore ? (
        <PanelCard className="border-danger/40">
          <h2 className="font-heading text-base font-semibold text-danger">Eliminar la tienda</h2>
          <p className="mt-1 text-sm text-text-muted">
            Es irreversible: se borran productos, categorías, hero, imágenes, cuenta y sesiones. El
            identificador queda en cuarentena 90 días.
          </p>
          <details className="mt-3">
            <summary className="inline-flex h-11 cursor-pointer list-none items-center rounded-[var(--radius-md)] border-[length:var(--border-width)] border-danger/50 bg-surface px-4 text-sm font-medium text-danger hover:bg-surface-2 sm:h-9">
              Quiero eliminar mi tienda
            </summary>
            <Form method="post" className="mt-3 flex flex-col gap-3" noValidate>
              <input type="hidden" name="intent" value="delete-store" />
              <Field
                id="delete-password"
                label="Tu contraseña"
                hint="Se reautentica en el servidor; no se guarda."
                error={fieldErrors.password}
                required
              >
                <PasswordInput
                  id="delete-password"
                  name="password"
                  autoComplete="current-password"
                  required
                  invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? "delete-password-error" : "delete-password-hint"}
                />
              </Field>
              <Field
                id="delete-slug"
                label={`Escribe “${store.slug}” para confirmar`}
                error={fieldErrors.confirmSlug}
                required
              >
                <Input
                  id="delete-slug"
                  name="confirmSlug"
                  autoComplete="off"
                  required
                  invalid={Boolean(fieldErrors.confirmSlug)}
                  aria-describedby={fieldErrors.confirmSlug ? "delete-slug-error" : undefined}
                  className="font-mono"
                />
              </Field>
              <label
                htmlFor="delete-store-confirm"
                className="flex cursor-pointer items-start gap-2 text-sm"
              >
                <Checkbox
                  id="delete-store-confirm"
                  name="confirm"
                  value="eliminar"
                  required
                  className="mt-0.5"
                />
                Entiendo que esta acción es permanente y no se puede deshacer.
              </label>
              <div>
                <Button type="submit" variant="danger" loading={pending}>
                  Eliminar tienda definitivamente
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
