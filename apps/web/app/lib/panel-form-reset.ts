import type { PanelActionData } from "./panel-feedback";

/**
 * Los formularios de alta que siguen montados tras el éxito solo se limpian
 * con la respuesta `ok:true` de su propio intent. Un fallo no toca los campos
 * y los demás intents que comparten fetcher (editar, borrar, reordenar)
 * tampoco.
 */
export function isCreateSuccess(
  data: PanelActionData | undefined,
  intent: string,
): boolean {
  return data?.ok === true && data.intent === intent;
}
