import { resolveErrorCopy, resolveSuccessCopy } from "@tucatalogo/shared";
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
  faviconUrl?: string;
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

/** Mensajes de éxito del panel desde el mapa único de `@tucatalogo/shared`. */
export function panelFlashMessage(code: string | null): string | null {
  return resolveSuccessCopy(code);
}

export function panelSuccessCopy(code: string | null | undefined): string | null {
  return resolveSuccessCopy(code ?? null);
}

/** Copy de error por código/reason del API o de validación local. */
export function panelErrorCopy(code: string | null | undefined, reason?: string | null): string {
  return resolveErrorCopy({ app: "web", code, reason });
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
