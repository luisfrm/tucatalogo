import { describe, expect, it } from "vitest";

import homeSource from "../app/routes/home.tsx?raw";

describe("switchers de la vista previa de la landing", () => {
  it("no deja triggers de Radix Tabs sin TabsContent (aria-controls huérfano)", () => {
    expect(homeSource).not.toContain("TabsTrigger");
    expect(homeSource).not.toContain("TabsList");
  });

  it("usa un grupo de botones con aria-pressed", () => {
    expect(homeSource).toContain('role="group"');
    expect(homeSource).toContain("aria-pressed");
    expect(homeSource).toContain("Escritorio");
    expect(homeSource).toContain("Móvil");
  });
});
