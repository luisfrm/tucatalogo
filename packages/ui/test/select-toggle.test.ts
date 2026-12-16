import { describe, expect, it } from "vitest";

import {
  SELECT_TRIGGER_CLOSING_RESET_MS,
  resolveSelectTriggerClick,
  resolveSelectTriggerPointerCancel,
  resolveSelectTriggerPointerDown,
  resolveSelectTriggerPointerUp,
} from "../src/select-toggle";

describe("Select trigger toggle decision", () => {
  it("keeps Radix opening path intact when the trigger is closed", () => {
    // Mouse opens on pointerdown and touch/pen on the following click; the wrapper must
    // neither prevent the pointerdown nor close the select at this step.
    const result = resolveSelectTriggerPointerDown("idle", {
      open: false,
      primary: true,
    });
    expect(result).toEqual({ gesture: "opening", close: false, preventDefault: false });

    // The trailing click of the opening gesture is allowed through (mouse no-op,
    // touch/pen Radix click open).
    expect(resolveSelectTriggerClick("opening", { pointerClick: true })).toEqual({
      gesture: "idle",
      preventDefault: false,
    });
  });

  it("closes on primary pointerdown while open for mouse, touch and pen", () => {
    // Same pointerdown closes regardless of pointerType; preventDefault stops Radix
    // trigger handlers from reopening it.
    const result = resolveSelectTriggerPointerDown("idle", {
      open: true,
      primary: true,
    });
    expect(result).toEqual({ gesture: "closing", close: true, preventDefault: true });
  });

  it("swallows only the pointer click that follows the closing pointerdown", () => {
    expect(resolveSelectTriggerClick("closing", { pointerClick: true })).toEqual({
      gesture: "idle",
      preventDefault: true,
    });
    // Only the first click belongs to the closing gesture.
    expect(resolveSelectTriggerClick("idle", { pointerClick: true })).toEqual({
      gesture: "idle",
      preventDefault: false,
    });
  });

  it("does not swallow a later non-pointer click (label, AT, programmatic .click())", () => {
    // A browser may skip the trailing click after a closing pointerdown (preventDefault on
    // touch, release outside). A later click without a pointer gesture has detail 0 and
    // must open/activate normally, also clearing the stale closing phase.
    expect(resolveSelectTriggerClick("closing", { pointerClick: false })).toEqual({
      gesture: "idle",
      preventDefault: false,
    });
  });

  it("ignores non-primary pointerdowns (right button or ctrl+click)", () => {
    expect(
      resolveSelectTriggerPointerDown("idle", { open: true, primary: false }),
    ).toEqual({ gesture: "idle", close: false, preventDefault: false });
    expect(
      resolveSelectTriggerPointerDown("opening", { open: true, primary: false }),
    ).toEqual({ gesture: "opening", close: false, preventDefault: false });
  });

  it("resets on pointercancel and on a new pointerdown after an unused closing gesture", () => {
    expect(resolveSelectTriggerPointerCancel()).toBe("idle");
    expect(resolveSelectTriggerPointerDown("closing", { open: false, primary: true })).toEqual({
      gesture: "opening",
      close: false,
      preventDefault: false,
    });
  });

  it("clears the opening phase on pointerup but keeps closing until its trailing click or timeout", () => {
    expect(resolveSelectTriggerPointerUp("opening")).toBe("idle");
    expect(resolveSelectTriggerPointerUp("idle")).toBe("idle");
    expect(resolveSelectTriggerPointerUp("closing")).toBe("closing");
    expect(SELECT_TRIGGER_CLOSING_RESET_MS).toBeGreaterThan(0);
    expect(SELECT_TRIGGER_CLOSING_RESET_MS).toBeLessThanOrEqual(1000);
  });

  it("leaves clicks without a tracked pointer gesture untouched (keyboard/programmatic)", () => {
    expect(resolveSelectTriggerClick("idle", { pointerClick: false })).toEqual({
      gesture: "idle",
      preventDefault: false,
    });
    expect(resolveSelectTriggerClick("idle", { pointerClick: true })).toEqual({
      gesture: "idle",
      preventDefault: false,
    });
  });
});
