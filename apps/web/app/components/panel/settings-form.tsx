import type { Currency, PanelStore } from "@tucatalogo/types";
import type { ThemeMetadata } from "@tucatalogo/themes";
import { Button, Input, Select, ThemeSelector } from "@tucatalogo/ui";
import { useId, useMemo, useState } from "react";
import { useFetcher } from "react-router";

import { buildWhatsappPreview, whatsappTemplateUsesPlaceholders } from "~/lib/panel";
import {
  panelErrorCopy,
  useMutationFeedback,
  type PanelActionData,
} from "~/lib/panel-feedback";

import { Field, PanelAlert, PanelToast } from "./panel-ui";

/**
 * Formulario de datos de la tienda. Es cliente solo por los controles
 * sincronizados (tema, modo) y el preview de WhatsApp; la validación real y la
 * escritura ocurren en el action con los schemas Zod compartidos. El color lo
 * define el tema: no hay selector de color por tienda.
 */

const CURRENCY_NOTES: Record<Currency, string> = {
  USD: "Dólar estadounidense (2 decimales).",
  EUR: "Euro (2 decimales).",
  COP: "Peso colombiano (2 decimales).",
  VES: "Bolívar venezolano (2 decimales).",
  ARS: "Peso argentino (2 decimales).",
};

export function SettingsForm({
  store,
  themes,
}: {
  store: PanelStore;
  themes: ThemeMetadata[];
}) {
  const fetcher = useFetcher<PanelActionData>();
  const feedback = useMutationFeedback(fetcher.data);
  const data = fetcher.data;
  const showFormError = data?.ok === false && data.intent === "save-store";
  const fieldErrors = showFormError ? data.fieldErrors ?? {} : {};
  const errorCopy = showFormError ? panelErrorCopy(data.code, data.reason) : null;
  const showInlineError = Boolean(showFormError && errorCopy);
  const pending = fetcher.state !== "idle";
  const [name, setName] = useState(store.name);
  const [themeId, setThemeId] = useState(store.themeId);
  const [colorModeDefault, setColorModeDefault] = useState(store.colorModeDefault);
  const [currency, setCurrency] = useState(store.currency);
  const [whatsappNumber, setWhatsappNumber] = useState(store.whatsappNumber ?? "");
  const [whatsappTemplate, setWhatsappTemplate] = useState(store.whatsappMessageTemplate ?? "");
  const [address, setAddress] = useState(store.address ?? "");
  const [phone, setPhone] = useState(store.phone ?? "");
  const [bio, setBio] = useState(store.bio ?? "");
  const idPrefix = useId();

  const numberError =
    whatsappNumber.trim().length > 0 && !/^\d{8,15}$/.test(whatsappNumber.trim())
      ? "Escribe el número con código de país, solo dígitos (8 a 15)."
      : undefined;

  const previewLink = useMemo(
    () =>
      buildWhatsappPreview({
        number: whatsappNumber,
        template: whatsappTemplate,
        productName: "Zapatos de ejemplo",
        priceLabel: "49,90",
        storeName: name || store.name,
      }),
    [whatsappNumber, whatsappTemplate, name, store.name],
  );

  return (
    <fetcher.Form method="post" className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="intent" value="save-store" />

      {feedback.message && !showInlineError ? (
        <PanelToast tone={feedback.tone} message={feedback.message} />
      ) : null}
      {showFormError && errorCopy ? (
        <PanelAlert tone="danger" title="No se guardaron los cambios">
          <p>{errorCopy}</p>
        </PanelAlert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={`${idPrefix}-name`}
          label="Nombre de la tienda"
          error={fieldErrors.name}
          hint="Se muestra en el catálogo y en el panel."
          required
        >
          <Input
            id={`${idPrefix}-name`}
            name="name"
            value={name}
            maxLength={80}
            invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? `${idPrefix}-name-error` : undefined}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </Field>

        <Field
          id={`${idPrefix}-currency`}
          label="Moneda"
          error={fieldErrors.currency}
          hint="Cambiar la moneda no convierte los precios existentes: solo cambia cómo se muestran."
          required
        >
          <Select
            id={`${idPrefix}-currency`}
            name="currency"
            items={(Object.keys(CURRENCY_NOTES) as Currency[]).map((option) => ({
              value: option,
              label: `${option} — ${CURRENCY_NOTES[option]}`,
            }))}
            value={currency}
            onValueChange={(value) => setCurrency(value as Currency)}
            invalid={Boolean(fieldErrors.currency)}
            aria-describedby={
              fieldErrors.currency ? `${idPrefix}-currency-error` : `${idPrefix}-currency-hint`
            }
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={`${idPrefix}-mode`}
          label="Modo por defecto del storefront"
          hint="El visitante puede cambiarlo; el panel conserva su propio modo."
          error={fieldErrors.colorModeDefault}
        >
          <Select
            id={`${idPrefix}-mode`}
            name="colorModeDefault"
            items={[
              { value: "light", label: "Claro" },
              { value: "dark", label: "Oscuro" },
            ]}
            value={colorModeDefault}
            onValueChange={(value) => setColorModeDefault(value === "dark" ? "dark" : "light")}
            invalid={Boolean(fieldErrors.colorModeDefault)}
            aria-describedby={
              fieldErrors.colorModeDefault ? `${idPrefix}-mode-error` : `${idPrefix}-mode-hint`
            }
          />
        </Field>
      </div>

      <ThemeSelector
        themes={themes}
        name="themeId"
        legend="Tema del catálogo"
        description="La vista previa usa los colores, la tipografía y los radios del tema seleccionado en vivo. El panel siempre mantiene su superficie neutral."
        value={themeId}
        onValueChange={setThemeId}
        previewMode={colorModeDefault}
        error={fieldErrors.themeId}
      />

      <Field
        id={`${idPrefix}-bio`}
        label="Bio de la página de inicio"
        hint="Se muestra bajo el nombre en la portada tipo linktree. Déjala vacía para ocultarla."
        error={fieldErrors.bio}
      >
        <textarea
          id={`${idPrefix}-bio`}
          name="bio"
          value={bio}
          maxLength={300}
          rows={3}
          aria-invalid={fieldErrors.bio ? true : undefined}
          aria-describedby={fieldErrors.bio ? `${idPrefix}-bio-error` : `${idPrefix}-bio-hint`}
          onChange={(event) => setBio(event.currentTarget.value)}
          className="block w-full rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 py-2 text-base sm:text-sm focus-visible:border-2 focus-visible:border-[var(--color-primary)] focus-visible:outline-none aria-[invalid=true]:border-[var(--color-danger)] aria-[invalid=true]:focus-visible:border-[var(--color-danger)]"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={`${idPrefix}-address`}
          label="Dirección"
          hint="Se muestra en la barra de contacto del catálogo. Déjala vacía para ocultarla."
          error={fieldErrors.address}
        >
          <Input
            id={`${idPrefix}-address`}
            name="address"
            value={address}
            maxLength={160}
            autoComplete="street-address"
            invalid={Boolean(fieldErrors.address)}
            aria-describedby={
              fieldErrors.address ? `${idPrefix}-address-error` : `${idPrefix}-address-hint`
            }
            onChange={(event) => setAddress(event.currentTarget.value)}
          />
        </Field>

        <Field
          id={`${idPrefix}-phone`}
          label="Teléfono"
          hint="Ejemplo: +52 55 4820 9130. Déjalo vacío para ocultarlo."
          error={fieldErrors.phone}
        >
          <Input
            id={`${idPrefix}-phone`}
            name="phone"
            type="tel"
            value={phone}
            maxLength={30}
            autoComplete="tel"
            invalid={Boolean(fieldErrors.phone)}
            aria-describedby={fieldErrors.phone ? `${idPrefix}-phone-error` : `${idPrefix}-phone-hint`}
            onChange={(event) => setPhone(event.currentTarget.value)}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={`${idPrefix}-whatsapp`}
          label="WhatsApp"
          hint="Código de país sin +. Déjalo vacío para ocultar el pedido por WhatsApp."
          error={fieldErrors.whatsappNumber ?? numberError}
        >
          <Input
            id={`${idPrefix}-whatsapp`}
            name="whatsappNumber"
            inputMode="numeric"
            value={whatsappNumber}
            maxLength={15}
            invalid={Boolean(fieldErrors.whatsappNumber || numberError)}
            aria-describedby={
              fieldErrors.whatsappNumber || numberError
                ? `${idPrefix}-whatsapp-error`
                : `${idPrefix}-whatsapp-hint`
            }
            onChange={(event) => setWhatsappNumber(event.currentTarget.value.replace(/[^\d]/g, ""))}
            placeholder="584141234567"
          />
        </Field>

        <Field
          id={`${idPrefix}-template`}
          label="Plantilla del mensaje"
          hint="Variables disponibles: {producto}, {precio} y {tienda}."
          error={fieldErrors.whatsappMessageTemplate}
        >
          <textarea
            id={`${idPrefix}-template`}
            name="whatsappMessageTemplate"
            value={whatsappTemplate}
            maxLength={300}
            rows={3}
            onChange={(event) => setWhatsappTemplate(event.currentTarget.value)}
            className="block w-full rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border-strong bg-surface px-3 py-2 text-base sm:text-sm focus-visible:border-2 focus-visible:border-[var(--color-primary)] focus-visible:outline-none aria-[invalid=true]:border-[var(--color-danger)] aria-[invalid=true]:focus-visible:border-[var(--color-danger)]"
          />
        </Field>
      </div>

      <div className="rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border bg-surface-2 p-3">
        <p className="text-sm font-medium">Vista previa del pedido</p>
        <p className="mt-1 text-sm text-text-muted">
          {previewLink
            ? "El botón de WhatsApp abrirá este enlace desde cada producto."
            : "Configura un número válido para generar el enlace de WhatsApp."}
        </p>
        {previewLink ? (
          <p className="mt-2 break-all font-mono text-xs text-text">{previewLink}</p>
        ) : null}
        {whatsappTemplate && !whatsappTemplateUsesPlaceholders(whatsappTemplate) ? (
          <p className="mt-2 text-xs text-warning">
            La plantilla no usa ninguna variable: todos los mensajes serán idénticos.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" loading={pending}>Guardar cambios</Button>
        <span className="text-xs text-text-muted">
          Los cambios de tema se ven en la tienda al guardar.
        </span>
      </div>
    </fetcher.Form>
  );
}
