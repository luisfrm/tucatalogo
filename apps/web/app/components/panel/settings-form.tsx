import type { Currency, PanelStore } from "@tucatalogo/types";
import type { ThemeMetadata } from "@tucatalogo/themes";
import { Button, Input, Select, ThemeSelector } from "@tucatalogo/ui";
import { useId, useMemo, useState } from "react";
import { useFetcher } from "react-router";

import { buildWhatsappPreview, whatsappTemplateUsesPlaceholders } from "~/lib/panel";
import {
  OTHER_PHONE_COUNTRY,
  PHONE_COUNTRY_OPTIONS,
  composePhone,
  composeWhatsappNumber,
  parseStoredPhone,
  parseStoredWhatsapp,
  phoneCountryCode,
  type PhoneCountry,
} from "~/lib/phone-countries";
import {
  panelErrorCopy,
  useMutationFeedback,
  type PanelActionData,
} from "~/lib/panel-feedback";

import { Field, PanelAlert, PanelToast } from "./panel-ui";

/**
 * Formulario de datos de la tienda. Es cliente solo por los controles
 * sincronizados (tema, modo), los selectores de país de contacto y el preview
 * de WhatsApp; la validación real y la escritura ocurren en el action con los
 * schemas Zod compartidos. El color lo define el tema: no hay selector de color
 * por tienda.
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
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(
    () => parseStoredPhone(store.phone).country,
  );
  const [phoneLocal, setPhoneLocal] = useState(() => parseStoredPhone(store.phone).local);
  const [phoneCountryChosen, setPhoneCountryChosen] = useState(false);
  const [whatsappCountry, setWhatsappCountry] = useState<PhoneCountry>(
    () => parseStoredWhatsapp(store.whatsappNumber).country,
  );
  const [whatsappLocal, setWhatsappLocal] = useState(
    () => parseStoredWhatsapp(store.whatsappNumber).local,
  );
  const [whatsappCountryChosen, setWhatsappCountryChosen] = useState(false);
  const [whatsappTemplate, setWhatsappTemplate] = useState(store.whatsappMessageTemplate ?? "");
  const [address, setAddress] = useState(store.address ?? "");
  const [bio, setBio] = useState(store.bio ?? "");
  const idPrefix = useId();

  function handlePhoneCountryChange(value: string) {
    const next = value as PhoneCountry;
    if (next === phoneCountry) return;
    if (next === OTHER_PHONE_COUNTRY || phoneCountry === OTHER_PHONE_COUNTRY) {
      setPhoneLocal("");
    } else {
      setPhoneLocal((current) => current.replace(/\D/g, ""));
    }
    setPhoneCountry(next);
    setPhoneCountryChosen(true);
  }

  function handleWhatsappCountryChange(value: string) {
    const next = value as PhoneCountry;
    if (next === whatsappCountry) return;
    if (next === OTHER_PHONE_COUNTRY || whatsappCountry === OTHER_PHONE_COUNTRY) {
      setWhatsappLocal("");
    }
    setWhatsappCountry(next);
    setWhatsappCountryChosen(true);
  }

  const composedPhone = composePhone(phoneCountry, phoneLocal);
  const composedWhatsapp = composeWhatsappNumber(whatsappCountry, whatsappLocal);

  const clientPhoneError = (() => {
    if (phoneCountry === OTHER_PHONE_COUNTRY) {
      const value = phoneLocal.trim();
      if (value.length === 0) return undefined;
      if (value.length < 6 || value.length > 30 || !/^[0-9+\-\s()]+$/.test(value)) {
        return "El teléfono no es válido.";
      }
      return undefined;
    }
    const local = phoneLocal.trim();
    if (local.length === 0) {
      return phoneCountryChosen ? "Escribe el número local de teléfono." : undefined;
    }
    if (!/^\d+$/.test(local)) return "Escribe solo dígitos en el número local.";
    if (composedPhone.length < 6 || composedPhone.length > 30) {
      return "El teléfono no es válido.";
    }
    return undefined;
  })();

  const clientWhatsappError = (() => {
    if (whatsappCountry === OTHER_PHONE_COUNTRY) {
      const value = whatsappLocal.trim();
      if (value.length === 0) return undefined;
      if (!/^\d{8,15}$/.test(value)) {
        return "Escribe el número con código de país, solo dígitos (8 a 15).";
      }
      return undefined;
    }
    const local = whatsappLocal.trim();
    if (local.length === 0) {
      return whatsappCountryChosen ? "Escribe el número local de WhatsApp." : undefined;
    }
    if (!/^\d+$/.test(local)) return "Escribe solo dígitos en el número local.";
    if (!/^\d{8,15}$/.test(composedWhatsapp)) {
      return "El número de WhatsApp debe tener entre 8 y 15 dígitos en total.";
    }
    return undefined;
  })();

  const phoneError = fieldErrors.phone ?? clientPhoneError;
  const whatsappError = fieldErrors.whatsappNumber ?? clientWhatsappError;
  const phoneInvalid = Boolean(phoneError);
  const whatsappInvalid = Boolean(whatsappError);

  // País elegido sin número local: se envía solo el código para que el action
  // responda 400 con fieldErrors (nunca se persiste un valor compuesto del código).
  const phoneSubmission =
    phoneCountry !== OTHER_PHONE_COUNTRY &&
    phoneLocal.trim().length === 0 &&
    phoneCountryChosen
      ? `+${phoneCountryCode(phoneCountry)}`
      : composedPhone;
  const whatsappSubmission =
    whatsappCountry !== OTHER_PHONE_COUNTRY &&
    whatsappLocal.trim().length === 0 &&
    whatsappCountryChosen
      ? `${phoneCountryCode(whatsappCountry)}`
      : composedWhatsapp;

  const phoneHint =
    phoneCountry === OTHER_PHONE_COUNTRY
      ? "Número internacional completo (ej. +52 55 4820 9130). Déjalo vacío para ocultarlo."
      : "Número local sin código de país. Con «Otro» escribe el número internacional completo. Déjalo vacío para ocultarlo.";
  const whatsappHint =
    whatsappCountry === OTHER_PHONE_COUNTRY
      ? "Número internacional completo sin + (ej. 584141234567). Déjalo vacío para ocultar el pedido por WhatsApp."
      : "Número local sin código de país; el código se añade al guardar. Déjalo vacío para ocultar el pedido por WhatsApp.";

  const previewLink = useMemo(
    () =>
      buildWhatsappPreview({
        number: composedWhatsapp,
        template: whatsappTemplate,
        productName: "Zapatos de ejemplo",
        priceLabel: "49,90",
        storeName: name || store.name,
      }),
    [composedWhatsapp, whatsappTemplate, name, store.name],
  );

  return (
    <fetcher.Form method="post" className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="intent" value="save-store" />
      <input type="hidden" name="phone" value={phoneSubmission} />
      <input type="hidden" name="whatsappNumber" value={whatsappSubmission} />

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

        <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-2">
          <Field id={`${idPrefix}-phone-country`} label="País del teléfono">
            <Select
              id={`${idPrefix}-phone-country`}
              items={PHONE_COUNTRY_OPTIONS}
              value={phoneCountry}
              onValueChange={(value) => handlePhoneCountryChange(value)}
              invalid={phoneInvalid}
              aria-describedby={
                phoneError ? `${idPrefix}-phone-error` : `${idPrefix}-phone-hint`
              }
            />
          </Field>
          <Field
            id={`${idPrefix}-phone`}
            label="Teléfono"
            hint={phoneHint}
            error={phoneError}
          >
            <Input
              id={`${idPrefix}-phone`}
              type="tel"
              value={phoneLocal}
              maxLength={30}
              autoComplete="tel"
              placeholder={phoneCountry === OTHER_PHONE_COUNTRY ? "+52 55 4820 9130" : "Número local"}
              invalid={phoneInvalid}
              aria-describedby={
                phoneError ? `${idPrefix}-phone-error` : `${idPrefix}-phone-hint`
              }
              onChange={(event) => {
                const raw = event.currentTarget.value;
                setPhoneLocal(
                  phoneCountry === OTHER_PHONE_COUNTRY ? raw : raw.replace(/[^\d]/g, ""),
                );
              }}
            />
          </Field>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-2">
          <Field id={`${idPrefix}-whatsapp-country`} label="País de WhatsApp">
            <Select
              id={`${idPrefix}-whatsapp-country`}
              items={PHONE_COUNTRY_OPTIONS}
              value={whatsappCountry}
              onValueChange={(value) => handleWhatsappCountryChange(value)}
              invalid={whatsappInvalid}
              aria-describedby={
                whatsappError ? `${idPrefix}-whatsapp-error` : `${idPrefix}-whatsapp-hint`
              }
            />
          </Field>
          <Field
            id={`${idPrefix}-whatsapp`}
            label="WhatsApp"
            hint={whatsappHint}
            error={whatsappError}
          >
            <Input
              id={`${idPrefix}-whatsapp`}
              inputMode="numeric"
              value={whatsappLocal}
              maxLength={15}
              invalid={whatsappInvalid}
              aria-describedby={
                whatsappError ? `${idPrefix}-whatsapp-error` : `${idPrefix}-whatsapp-hint`
              }
              onChange={(event) =>
                setWhatsappLocal(event.currentTarget.value.replace(/[^\d]/g, ""))
              }
              placeholder={
                whatsappCountry === OTHER_PHONE_COUNTRY ? "584141234567" : "4141234567"
              }
            />
          </Field>
        </div>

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
