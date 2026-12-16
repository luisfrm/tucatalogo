import { describe, expect, it } from "vitest";

import {
  resolveSelectTriggerClick,
  resolveSelectTriggerPointerCancel,
  resolveSelectTriggerPointerDown,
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
    expect(resolveSelectTriggerClick("opening")).toEqual({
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

  it("swallows the click that follows the closing pointerdown so it cannot reopen", () => {
    expect(resolveSelectTriggerClick("closing")).toEqual({
      gesture: "idle",
      preventDefault: true,
    });
    // Only the first click belongs to the closing gesture.
    expect(resolveSelectTriggerClick("idle")).toEqual({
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

  it("leaves clicks without a tracked pointer gesture untouched (keyboard/programmatic)", () => {
    expect(resolveSelectTriggerClick("idle")).toEqual({
      gesture: "idle",
      preventDefault: false,
    });
  });
});
