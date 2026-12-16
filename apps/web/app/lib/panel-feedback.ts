import { useEffect, useRef } from "react";

import { isCreateSuccess } from "./panel-form-reset";

/**
 * Contrato único de respuesta de las actions del panel y copy en español por
 * `code`. Ninguna UI pinta el `message` crudo del API: los errores se traducen
 * aquí y los `fieldErrors` se muestran junto a su campo.
 */
export interface PanelActionSuccess {
  ok: true;
  intent?: string;
  code?: string;
  /** Solo para compatibilidad; la UI no pinta este texto del servidor. */
  message?: string;
  linkId?: string;
  categoryId?: string;
  slideId?: string;
  logoUrl?: string;
  values?: Record<string, string>;
  /** Alta con imágenes: el producto ya existe aunque falle una subida. */
  createdProductHref?: string;
}

export interface PanelActionFailure {
  ok: false;
  intent?: string;
  code: string;
  reason?: string;
  status?: number;
  fieldErrors?: Record<string, string>;
  linkId?: string;
  categoryId?: string;
  slideId?: string;
  values?: Record<string, string>;
  createdProductHref?: string;
}

export type PanelActionData = PanelActionSuccess | PanelActionFailure;

/** Mensajes de éxito del panel (también usados por el `?ok=` de flujos que navegan). */
const PANEL_SUCCESS_MESSAGES: Record<string, string> = {
  "store-saved": "Datos de la tienda guardados.",
  "logo-updated": "Logo actualizado.",
  "logo-deleted": "Logo eliminado.",
  "store-suspended": "La tienda quedó suspendida. El catálogo público muestra 404.",
  "store-reactivated": "La tienda volvió a estar activa.",
  "product-created": "Producto creado. Ahora puedes añadir imágenes.",
  "product-updated": "Producto actualizado.",
  "product-deleted": "Producto eliminado del catálogo.",
  "product-status": "Visibilidad del producto actualizada.",
  "product-reordered": "Orden de productos actualizado.",
  "image-uploaded": "Imagen añadida.",
  "image-deleted": "Imagen eliminada.",
  "image-updated": "Texto alternativo actualizado.",
  "images-reordered": "Orden de imágenes actualizado.",
  "category-created": "Categoría creada.",
  "category-updated": "Categoría actualizada.",
  "category-deleted": "Categoría eliminada. Sus productos quedaron sin categoría.",
  "category-reordered": "Orden de categorías actualizado.",
  "hero-created": "Slide añadido al hero.",
  "hero-updated": "Slide actualizado.",
  "hero-deleted": "Slide eliminado.",
  "hero-reordered": "Orden del hero actualizado.",
  "hero-images-updated": "Imágenes del slide reemplazadas.",
  "link-created": "Enlace añadido a la página de inicio.",
  "link-updated": "Enlace actualizado.",
  "link-deleted": "Enlace eliminado.",
  "link-reordered": "Orden de los enlaces actualizado.",
  "password-reset": "Contraseña actualizada. Inicia sesión con la nueva.",
  "forgot-sent":
    "Si ese correo tiene una cuenta en esta tienda, recibirás un enlace para restablecer la contraseña. El enlace caduca en 30 minutos.",
};

export function panelFlashMessage(code: string | null): string | null {
  if (!code) return null;
  return PANEL_SUCCESS_MESSAGES[code] ?? null;
}

export function panelSuccessCopy(code: string | null | undefined): string | null {
  return panelFlashMessage(code ?? null);
}

/**
 * Copy de error por código/reason del API o de validación local.
 * Nunca se usa el `message` crudo del API.
 */
const PANEL_ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: "Revisa los datos del formulario.",
  UNAUTHORIZED: "Tu sesión caducó. Vuelve a iniciar sesión.",
  INVALID_CREDENTIALS: "Email o contraseña incorrectos.",
  FORBIDDEN: "No tienes permiso para esta acción.",
  STORE_MISMATCH: "Ese email no es el dueño de esta tienda.",
  STORE_SUSPENDED_BY_ADMIN:
    "La tienda fue suspendida por el equipo de TuCatálogo. No puedes reactivarla desde el panel.",
  NOT_FOUND: "No encontramos el elemento que buscabas.",
  CONFLICT: "Los datos coinciden con otro elemento existente.",
  GONE: "Este recurso ya no está disponible.",
  RATE_LIMITED: "Demasiados intentos. Espera unos minutos antes de volver a probar.",
  INTERNAL: "El servicio no está disponible en este momento. Inténtalo de nuevo.",
  STORAGE_ERROR: "El servicio de imágenes no está disponible en este momento.",
  SERVICE_UNAVAILABLE: "El servicio no está disponible en este momento. Inténtalo de nuevo.",
  SLUG_TAKEN: "Ese identificador ya está en uso.",
  CATEGORY_SLUG_TAKEN: "Esa categoría ya existe en tu tienda.",
  PRODUCT_SLUG_TAKEN: "Ese identificador de producto ya está en uso.",
  EMAIL_TAKEN: "Ese correo ya está registrado.",
  CATEGORY_NOT_FOUND: "La categoría seleccionada no existe.",
  THEME_UNAVAILABLE: "El tema seleccionado no está disponible.",
  INVALID_PASSWORD: "La contraseña no es correcta.",
  CONFIRM_SLUG_MISMATCH: "El identificador no coincide con el de tu tienda.",
  LINK_LIMIT_REACHED: "No puedes tener más de 10 enlaces.",
  IMAGE_TYPE_INVALID: "La imagen debe llegar en formato WebP.",
  IMAGE_MISSING: "Falta la imagen.",
  IMAGE_TOO_LARGE: "La imagen supera el máximo de 2 MB.",
  IMAGE_DIMENSIONS_INVALID: "Las dimensiones de la imagen no son válidas.",
  IMAGE_LIMIT_REACHED: "Ya alcanzaste el máximo de imágenes.",
  HERO_LIMIT_REACHED: "Alcanzaste el máximo de slides.",
  HERO_CTA_INCOMPLETE: "El botón necesita texto y enlace, o ninguno de los dos.",
  REORDER_MISMATCH: "El orden cambió mientras editabas. Recarga e inténtalo de nuevo.",
  OTP_COOLDOWN: "Espera un momento antes de pedir otro código.",
  RESET_LINK_INVALID: "El enlace no es válido o caducó. Pide uno nuevo.",
  MISSING_ID: "No encontramos el elemento.",
  CONFIRM_REQUIRED: "Marca la confirmación para continuar.",
  REORDER_EXTREME: "El elemento ya está en el extremo.",
  UNKNOWN_INTENT: "Acción no reconocida.",
};

const GENERIC_ERROR_COPY = "No pudimos completar la acción. Inténtalo de nuevo.";

export function panelErrorCopy(code: string | null | undefined, reason?: string | null): string {
  if (reason && PANEL_ERROR_MESSAGES[reason]) return PANEL_ERROR_MESSAGES[reason]!;
  if (code && PANEL_ERROR_MESSAGES[code]) return PANEL_ERROR_MESSAGES[code]!;
  return GENERIC_ERROR_COPY;
}

/**
 * El formulario de alta de categoría comparte fetcher con update/delete/reorder:
 * solo debe limpiarse cuando la respuesta es el create exitoso de ese mismo
 * formulario, nunca con otros intents del fetcher ni con errores.
 */
export function shouldResetNewCategoryForm(data: PanelActionData | undefined): boolean {
  return isCreateSuccess(data, "create");
}

const INFRASTRUCTURE_CODES = new Set(["INTERNAL", "STORAGE_ERROR", "SERVICE_UNAVAILABLE"]);

export function isInfrastructureFailure(data: PanelActionData | undefined): boolean {
  if (!data || data.ok) return false;
  if (data.status !== undefined && data.status >= 500) return true;
  return INFRASTRUCTURE_CODES.has(data.code);
}

export interface MutationFeedback {
  tone: "success" | "danger";
  message: string | null;
  fieldErrors: Record<string, string>;
  isInfrastructure: boolean;
}

export interface UseMutationFeedbackOptions {
  /** Copy de éxito propio de la pantalla (tiene prioridad sobre el mapa). */
  successMessage?: string;
  /** Código de éxito a resolver en el mapa único. */
  successCode?: string | null;
  /** Se llama una sola vez por respuesta (identidad de `data`). */
  onSuccess?: (data: PanelActionSuccess) => void;
  onError?: (data: PanelActionFailure) => void;
}

/** Deriva el feedback visible de una respuesta (sin usar `data.message`). */
export function mutationFeedbackFor(
  data: PanelActionData | undefined,
  options: UseMutationFeedbackOptions = {},
): MutationFeedback {
  if (!data) {
    return { tone: "success", message: null, fieldErrors: {}, isInfrastructure: false };
  }

  if (data.ok) {
    const message =
      options.successMessage ??
      panelSuccessCopy(options.successCode ?? data.code ?? null);
    return { tone: "success", message, fieldErrors: {}, isInfrastructure: false };
  }

  return {
    tone: "danger",
    message: panelErrorCopy(data.code, data.reason),
    fieldErrors: data.fieldErrors ?? {},
    isInfrastructure: isInfrastructureFailure(data),
  };
}

/**
 * Deriva el aviso de una respuesta de action/fetcher y dispara callbacks una
 * sola vez por respuesta. El éxito/error se muestra una vez (no se duplica
 * por revalidaciones porque la identidad de `data` se conserva).
 */
export function useMutationFeedback(
  data: PanelActionData | undefined,
  options: UseMutationFeedbackOptions = {},
): MutationFeedback {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const seen = useRef<PanelActionData | undefined>(undefined);

  useEffect(() => {
    if (!data || data === seen.current) return;
    seen.current = data;
    if (data.ok) optionsRef.current.onSuccess?.(data);
    else optionsRef.current.onError?.(data);
  }, [data]);

  return mutationFeedbackFor(data, options);
}

export interface FeedbackSourceState {
  action?: PanelActionData;
  fetcher?: PanelActionData;
  active?: "action" | "fetcher";
}

export interface SelectedFeedbackSource extends FeedbackSourceState {
  data?: PanelActionData;
}

/**
 * Elige el feedback de la respuesta más reciente entre `<Form>` (`actionData`)
 * y `useFetcher` (`fetcherData`) por identidad de respuesta. Así un error de
 * `<Form>` no queda tapado por un éxito previo del fetcher y viceversa.
 */
export function selectLatestFeedbackSource(
  previous: FeedbackSourceState,
  actionData: PanelActionData | undefined,
  fetcherData: PanelActionData | undefined,
): SelectedFeedbackSource {
  const actionChanged = actionData !== previous.action;
  const fetcherChanged = fetcherData !== previous.fetcher;
  let active = previous.active;

  if (actionChanged && actionData) active = "action";
  else if (fetcherChanged && fetcherData) active = "fetcher";

  const data =
    active === "fetcher"
      ? fetcherData
      : active === "action"
        ? actionData
        : fetcherData ?? actionData;

  return { action: actionData, fetcher: fetcherData, active, data };
}

/** Hook para páginas que mezclan `<Form>` (`useActionData`) y `useFetcher`. */
export function useLatestPanelFeedback(
  actionData: PanelActionData | undefined,
  fetcherData: PanelActionData | undefined,
  options: UseMutationFeedbackOptions = {},
): MutationFeedback & { data: PanelActionData | undefined; source: "action" | "fetcher" | undefined } {
  const stateRef = useRef<FeedbackSourceState>({
    action: undefined,
    fetcher: undefined,
    active: undefined,
  });
  const selected = selectLatestFeedbackSource(stateRef.current, actionData, fetcherData);
  stateRef.current = {
    action: selected.action,
    fetcher: selected.fetcher,
    active: selected.active,
  };
  const feedback = useMutationFeedback(selected.data, options);
  return { ...feedback, data: selected.data, source: selected.active };
}
