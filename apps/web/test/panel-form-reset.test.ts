import { describe, expect, it } from "vitest";

import { isCreateSuccess } from "../app/lib/panel-form-reset";
import linksSource from "../app/routes/panel-admin/links.tsx?raw";
import uploadersSource from "../app/components/panel/image-uploaders.tsx?raw";

describe("isCreateSuccess", () => {
  it("acepta el éxito del intent de alta", () => {
    expect(isCreateSuccess({ ok: true, intent: "create", code: "link-created" }, "create")).toBe(
      true,
    );
    expect(isCreateSuccess({ ok: true, intent: "create-hero" }, "create-hero")).toBe(true);
  });

  it("rechaza un fallo (ok:false) del alta", () => {
    expect(
      isCreateSuccess(
        { ok: false, intent: "create", code: "VALIDATION_ERROR", fieldErrors: { url: "Malo" } },
        "create",
      ),
    ).toBe(false);
  });

  it("rechaza otros intents del mismo fetcher aunque respondan ok", () => {
    for (const intent of ["update", "delete", "reorder"]) {
      expect(isCreateSuccess({ ok: true, intent }, "create")).toBe(false);
    }
  });

  it("rechaza respuestas ausentes o sin intent", () => {
    expect(isCreateSuccess(undefined, "create")).toBe(false);
    expect(isCreateSuccess({ ok: true }, "create")).toBe(false);
  });
});

describe("formularios de alta limpian sus campos solo tras el éxito de su alta", () => {
  it("enlaces resetea el form de alta con ref y filtrando intent create", () => {
    expect(linksSource).toContain("createFormRef");
    expect(linksSource).toContain("ref={createFormRef}");
    expect(linksSource).toContain("createFormRef.current?.reset()");
    expect(linksSource).toContain('isCreateSuccess(fetcher.data, "create")');
  });

  it("hero vacía los inputs file nativos además del estado y preview", () => {
    expect(uploadersSource).toContain('isCreateSuccess(fetcher.data, "create-hero")');
    expect(uploadersSource).toContain('isCreateSuccess(fetcher.data, "replace-hero-images")');
    // El campo de archivo del hero limpia el valor nativo cuando el estado vuelve a null.
    expect(uploadersSource).toMatch(
      /function HeroFileField[\s\S]*inputRef[\s\S]*inputRef\.current\.value = ""/,
    );
  });

  it("ProductImageUploader limpia cola, estado e input file nativo solo tras su éxito", () => {
    expect(uploadersSource).toContain('isCreateSuccess(fetcher.data, "upload-image")');
    // Sin input de alt: no hay alt que devolver a un valor inicial.
    expect(uploadersSource).not.toContain("initialAltRef");
    expect(uploadersSource).not.toContain("setAlt(");
    expect(uploadersSource).toMatch(
      /export function ProductImageUploader[\s\S]*inputRef\.current\.value = ""[\s\S]*export function LogoUploader/,
    );
  });

  it("LogoUploader sigue limpiando el input solo con el éxito de upload-logo", () => {
    expect(uploadersSource).toContain('isCreateSuccess(fetcher.data, "upload-logo")');
  });
});
