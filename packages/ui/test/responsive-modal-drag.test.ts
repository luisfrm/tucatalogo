import { describe, expect, it } from "vitest";

import { isActiveDragPointer } from "../src/responsive-modal-drag";

describe("ResponsiveModal drag: solo el puntero primario controla el drag", () => {
  it("acepta el evento del puntero activo y rechaza otro puntero concurrente", () => {
    expect(isActiveDragPointer(1, 1)).toBe(true);
    expect(isActiveDragPointer(1, 2)).toBe(false);
    expect(isActiveDragPointer(7, 7)).toBe(true);
    expect(isActiveDragPointer(7, 1)).toBe(false);
  });

  it("sin drag activo no filtra eventos", () => {
    expect(isActiveDragPointer(null, 1)).toBe(true);
    expect(isActiveDragPointer(null, 2)).toBe(true);
  });
});
