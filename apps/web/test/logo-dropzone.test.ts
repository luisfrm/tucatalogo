import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetcherData: undefined as Record<string, unknown> | undefined,
  fetcherState: "idle" as "idle" | "submitting",
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    useFetcher: () => ({
      data: mocks.fetcherData,
      state: mocks.fetcherState,
      submit: vi.fn(),
    }),
  };
});

import { LogoUploader } from "../app/components/panel/image-uploaders";
import dropzoneSource from "../app/components/panel/image-dropzone.tsx?raw";
import uploadersSource from "../app/components/panel/image-uploaders.tsx?raw";

const logoUrl = "https://bucket.example.com/logo.webp";

function logoUploaderSource(): string {
  const start = uploadersSource.indexOf("export function LogoUploader");
  const end = uploadersSource.indexOf("function HeroFileField", start);
  expect(start, "debe existir LogoUploader").toBeGreaterThan(-1);
  return uploadersSource.slice(start, end === -1 ? undefined : end);
}

function renderLogoUploader(currentLogoUrl: string | null): string {
  return renderToStaticMarkup(createElement(LogoUploader, { currentLogoUrl }));
}

function fileInputTag(html: string): string {
  const tag = html.match(/<input[^>]*type="file"[^>]*>/)?.[0] ?? "";
  expect(tag, "debe existir un input file").not.toBe("");
  return tag;
}

beforeEach(() => {
  mocks.fetcherData = undefined;
  mocks.fetcherState = "idle";
});

describe("LogoUploader usa ImageDropzone (#143)", () => {
  it("renderiza el dropzone con un único input file sr-only, sin multiple, accept JPG/PNG/WebP y foco visible", () => {
    const html = renderLogoUploader(logoUrl);
    expect(html.match(/<input[^>]*type="file"/g)).toHaveLength(1);

    const input = fileInputTag(html);
    expect(input).toContain('id="store-logo"');
    expect(input).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(input).toContain('class="sr-only"');
    expect(input).not.toContain("multiple");

    const label = html.match(/<label[^>]*for="store-logo"[^>]*>/)?.[0] ?? "";
    expect(label, "el dropzone asocia un <label> al input").not.toBe("");
    expect(label).toContain("border-dashed");
    expect(label).toContain("has-[:focus-visible]:ring-2");
    expect(label).toContain("--color-ring");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    // Ya no queda el input file nativo con estilos de selector de archivo.
    expect(html).not.toContain("file:mr-3");
  });

  it("muestra título y hint en español asociados al dropzone", () => {
    const html = renderLogoUploader(logoUrl);
    expect(html).toContain("Arrastra tu logo aquí o haz clic para elegirlo");
    expect(html).toContain("JPG, PNG o WebP");
    expect(html).toContain("2 MB");
    expect(html).toContain('id="store-logo-hint"');
    expect(fileInputTag(html)).toContain('aria-describedby="store-logo-hint"');
  });

  it("conserva la vista previa o el logo actual con alt en español y el placeholder sin logo", () => {
    const withLogo = renderLogoUploader(logoUrl);
    expect(withLogo).toContain(`src="${logoUrl}"`);
    expect(withLogo).toContain('alt="Logo actual"');
    expect(withLogo).not.toContain("Sin logo");

    const withoutLogo = renderLogoUploader(null);
    expect(withoutLogo).not.toContain("<img");
    expect(withoutLogo).toContain("Sin logo");
  });

  it("usa ImageDropzone con multiple={false} y al elegir o soltar varios toma solo el primero", () => {
    const source = logoUploaderSource();
    expect(source).toContain("<ImageDropzone");
    expect(source).toContain("multiple={false}");
    expect(source).toContain("onFiles={handleFiles}");
    expect(source).toContain("ref={inputRef}");
    expect(source).toMatch(/function handleFiles\(files: File\[\]\)[\s\S]*?\[first\][\s\S]*?setFile\(first \?\? null\)/);
    expect(source).not.toContain("files.map");
    // El dropzone también recorta a un archivo cuando no es múltiple (soltar varios).
    expect(dropzoneSource).toContain("multiple ? files : files.slice(0, 1)");
  });

  it("el botón «Actualizar logo» sigue deshabilitado sin archivo y el contrato upload-logo no cambia", () => {
    const html = renderLogoUploader(null);
    const button = html.match(/<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
    expect(button).toContain("Actualizar logo");
    expect(button).toContain('disabled=""');

    const source = logoUploaderSource();
    expect(source).toContain('form.set("intent", "upload-logo")');
    expect(source).toContain('form.set("logo"');
    expect(source).toContain('form.set("favicon"');
    expect(source).toMatch(/form\.set\(\s*"appleTouchIcon"/);
    expect(source).toContain("normalizeLogo(file)");
    expect(source).toContain('fetcher.submit(form, { method: "post", encType: "multipart/form-data" })');
    expect(source).toContain("useMutationFeedback");
    expect(source).toContain("{error ? <FormError message={error} /> : null}");
  });

  it("muestra el error inline de validación o normalización sin llamar al action", () => {
    const source = logoUploaderSource();
    // Sin archivo: guarda antes de validar o normalizar.
    expect(source).toContain("if (!file) {");
    expect(source).toContain('setError("Elige un archivo para el logo.");');
    // Archivo inválido (tipo o > 2 MB): error inline y return antes de normalizar/subir.
    const validateIndex = source.indexOf("const invalid = validateSourceImage(file);");
    expect(validateIndex).toBeGreaterThan(-1);
    const invalidReturn = source.indexOf("setError(invalid);", validateIndex);
    expect(invalidReturn).toBeGreaterThan(validateIndex);
    const normalizeIndex = source.indexOf("normalizeLogo(file)");
    expect(normalizeIndex).toBeGreaterThan(invalidReturn);
    expect(source.indexOf("fetcher.submit(", invalidReturn)).toBeGreaterThan(normalizeIndex);
    // Fallo de normalización (ImageNormalizationError): error inline y sin submit.
    const catchBlock = source.match(/catch \(cause\) \{[\s\S]*?\n {4}\}/)?.[0] ?? "";
    expect(catchBlock).toContain("setError(errorMessage(cause));");
    expect(catchBlock).toContain('setPhase("idle");');
    expect(catchBlock).not.toContain("fetcher.submit(");
  });

  it("en ocupado deshabilita el input del dropzone, marca aria-busy y anuncia el progreso", () => {
    mocks.fetcherState = "submitting";
    const busyHtml = renderLogoUploader(logoUrl);
    expect(fileInputTag(busyHtml)).toContain('disabled=""');
    expect(busyHtml).toContain('aria-busy="true"');
    expect(busyHtml).toContain('role="status"');
    expect(busyHtml).toContain("Subiendo…");

    mocks.fetcherState = "idle";
    const idleHtml = renderLogoUploader(logoUrl);
    expect(fileInputTag(idleHtml)).not.toMatch(/\bdisabled=""/);
    expect(idleHtml).not.toContain("Subiendo…");
  });

  it("tras el éxito de upload-logo limpia archivo, preview e input file nativo del dropzone", () => {
    const source = logoUploaderSource();
    expect(source).toMatch(
      /isCreateSuccess\(fetcher\.data, "upload-logo"\)[\s\S]*?setFile\(null\)[\s\S]*?inputRef\.current\.value = ""/,
    );
  });
});
