/**
 * En drag-to-close solo el puntero que inició el arrastre puede moverlo o
 * terminarlo: un segundo dedo que toque o levante sobre handle/header no debe
 * disparar snap-back ni cierre prematuro.
 */
export function isActiveDragPointer(
  activePointerId: number | null,
  eventPointerId: number,
): boolean {
  return activePointerId === null || eventPointerId === activePointerId;
}
