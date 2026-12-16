/**
 * Pure decision helpers for making the Select trigger a real toggle while open.
 *
 * Radix Select only opens from the trigger (`handleOpen` calls `onOpenChange(true)`), so
 * the wrapper controls `open` and closes on a primary pointerdown while open. Mouse opens
 * on pointerdown, while touch/pen opens on the following click; keeping the gesture phase
 * lets the wrapper suppress only the click that belongs to the closing gesture so it never
 * reopens the Select (nor swallows a later, independent click).
 */
export type SelectTriggerGesture = "idle" | "opening" | "closing";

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

export function resolveSelectTriggerClick(
  gesture: SelectTriggerGesture,
): SelectTriggerClickResolution {
  if (gesture === "closing") {
    // The pointerdown already closed the Select; preventDefault stops Radix's
    // touch/pen click handler from calling `handleOpen(true)` and reopening it.
    return { gesture: "idle", preventDefault: true };
  }

  return { gesture: "idle", preventDefault: false };
}

export function resolveSelectTriggerPointerCancel(): SelectTriggerGesture {
  return "idle";
}
