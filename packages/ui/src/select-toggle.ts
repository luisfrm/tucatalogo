/**
 * Pure decision helpers for making the Select trigger a real toggle while open.
 *
 * Radix Select only opens from the trigger (`handleOpen` calls `onOpenChange(true)`), so
 * the wrapper controls `open` and closes on a primary pointerdown while open. Mouse opens
 * on pointerdown, while touch/pen opens on the following click; the gesture phase scopes
 * click suppression to the closing gesture, and the component also drops a stale closing
 * phase after a short timeout when the browser never emits that trailing click.
 */
export type SelectTriggerGesture = "idle" | "opening" | "closing";

/** How long a closing gesture may wait for its trailing pointer click. */
export const SELECT_TRIGGER_CLOSING_RESET_MS = 500;

export interface SelectTriggerPointerDownResolution {
  gesture: SelectTriggerGesture;
  close: boolean;
  preventDefault: boolean;
}

export interface SelectTriggerClickResolution {
  gesture: SelectTriggerGesture;
  preventDefault: boolean;
}

export function resolveSelectTriggerPointerDown(
  gesture: SelectTriggerGesture,
  options: { open: boolean; primary: boolean },
): SelectTriggerPointerDownResolution {
  if (!options.primary) {
    return { gesture, close: false, preventDefault: false };
  }

  if (options.open) {
    return { gesture: "closing", close: true, preventDefault: true };
  }

  // Closed: start a new gesture and let Radix open it (mouse on pointerdown,
  // touch/pen on the subsequent click). This also clears any stale closing phase.
  return { gesture: "opening", close: false, preventDefault: false };
}

export function resolveSelectTriggerPointerUp(
  gesture: SelectTriggerGesture,
): SelectTriggerGesture {
  // The opening click only needs Radix's default behavior, which a click with an
  // idle phase preserves. Closing stays armed because its click arrives after pointerup.
  return gesture === "opening" ? "idle" : gesture;
}

export function resolveSelectTriggerClick(
  gesture: SelectTriggerGesture,
  options: { pointerClick: boolean },
): SelectTriggerClickResolution {
  if (gesture === "closing" && options.pointerClick) {
    // The pointerdown already closed the Select; preventDefault stops Radix's
    // touch/pen click handler from calling `handleOpen(true)` and reopening it.
    return { gesture: "idle", preventDefault: true };
  }

  // Any click without a pointer gesture (label activation, assistive tech,
  // programmatic `.click()`) passes through and clears a stale closing phase.
  return { gesture: "idle", preventDefault: false };
}

export function resolveSelectTriggerPointerCancel(): SelectTriggerGesture {
  return "idle";
}
