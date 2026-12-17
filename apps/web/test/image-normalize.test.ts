import { afterEach, describe, expect, it, vi } from "vitest";

import {
  APPLE_TOUCH_ICON_SIZE,
  FAVICON_SIZE,
  IMAGE_INPUT_MAX_BYTES,
  ImageNormalizationError,
  computeContainRect,
  computeCoverCrop,
  computeFitSize,
  formatBytes,
  normalizeLogo,
  validateSourceImage,
} from "../app/lib/image-normalize";

describe("validación del archivo de entrada", () => {
  it("acepta JPG, PNG y WebP de hasta 2 MB", () => {
    expect(validateSourceImage({ size: 1024, type: "image/jpeg" })).toBeNull();
    expect(validateSourceImage({ size: 1024, type: "image/png" })).toBeNull();
    expect(validateSourceImage({ size: IMAGE_INPUT_MAX_BYTES, type: "image/webp" })).toBeNull();
  });

  it("rechaza formatos ajenos, archivos vacíos y más de 2 MB", () => {
    expect(validateSourceImage({ size: 10, type: "image/gif" })).toContain("Formato");
    expect(validateSourceImage({ size: 10, type: "application/pdf" })).toContain("Formato");
    expect(validateSourceImage({ size: 0, type: "image/jpeg" })).toContain("vacío");
    expect(validateSourceImage({ size: IMAGE_INPUT_MAX_BYTES + 1, type: "image/png" })).toContain("2 MB");
  });
});

describe("dimensiones de producto", () => {
  it("escala al ancho máximo conservando proporción", () => {
    expect(computeFitSize(3200, 1600, 1600)).toEqual({ width: 1600, height: 800 });
    expect(computeFitSize(3200, 1600, 600)).toEqual({ width: 600, height: 300 });
    expect(computeFitSize(1200, 900, 1600)).toEqual({ width: 1200, height: 900 });
  });

  it("no amplía imágenes pequeñas", () => {
    expect(computeFitSize(400, 300, 1600)).toEqual({ width: 400, height: 300 });
    expect(computeFitSize(400, 300, 600)).toEqual({ width: 400, height: 300 });
  });

  it("falla con dimensiones inválidas", () => {
    expect(() => computeFitSize(0, 10, 1600)).toThrow(ImageNormalizationError);
    expect(() => computeFitSize(10, 10, 0)).toThrow(ImageNormalizationError);
    expect(() => computeFitSize(Number.NaN, 10, 1600)).toThrow(ImageNormalizationError);
  });
});

describe("recorte del hero", () => {
  it("recorta los lados en una imagen más ancha que el destino", () => {
    // 2000×1000 → 1600×900: sobra ancho.
    expect(computeCoverCrop(2000, 1000, 1600, 900)).toEqual({
      sx: 111,
      sy: 0,
      sw: 1778,
      sh: 1000,
    });
  });

  it("recorta arriba y abajo en una imagen más alta que el destino", () => {
    // 1000×2000 → 900×1200: sobra alto.
    expect(computeCoverCrop(1000, 2000, 900, 1200)).toEqual({
      sx: 0,
      sy: 334,
      sw: 1000,
      sh: 1333,
    });
  });

  it("no recorta si la proporción ya coincide", () => {
    expect(computeCoverCrop(1600, 900, 1600, 900)).toEqual({
      sx: 0,
      sy: 0,
      sw: 1600,
      sh: 900,
    });
  });

  it("falla con dimensiones no válidas", () => {
    expect(() => computeCoverCrop(0, 100, 1600, 900)).toThrow(ImageNormalizationError);
    expect(() => computeCoverCrop(100, 100, 0, 900)).toThrow(ImageNormalizationError);
  });
});

describe("tamaño legible", () => {
  it("formatea bytes, KB y MB", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MB");
  });
});

describe("favicon derivado del logo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("computeContainRect centra manteniendo proporción en cuadrado 32×32 y 180×180", () => {
    expect(computeContainRect(512, 512, FAVICON_SIZE)).toEqual({
      dx: 0,
      dy: 0,
      dw: 32,
      dh: 32,
    });
    expect(computeContainRect(800, 400, FAVICON_SIZE)).toEqual({
      dx: 0,
      dy: 8,
      dw: 32,
      dh: 16,
    });
    expect(computeContainRect(400, 800, APPLE_TOUCH_ICON_SIZE)).toEqual({
      dx: 45,
      dy: 0,
      dw: 90,
      dh: 180,
    });
    expect(() => computeContainRect(0, 100, FAVICON_SIZE)).toThrow(ImageNormalizationError);
    expect(() => computeContainRect(100, 100, 0)).toThrow(ImageNormalizationError);
  });

  it("normalizeLogo genera WebP del logo + PNG 32×32 y 180×180 desde el mismo bitmap", async () => {
    const closeSpy = vi.fn();
    const createBitmapSpy = vi.fn(async () => ({
      width: 800,
      height: 400,
      close: closeSpy,
    }));

    class FakeOffscreenCanvas {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        return {
          imageSmoothingEnabled: false,
          imageSmoothingQuality: "low",
          clearRect: vi.fn(),
          drawImage: vi.fn(),
        };
      }
      async convertToBlob(options: { type: string }) {
        return new Blob([new Uint8Array([1, 2, 3, 4])], { type: options.type });
      }
    }

    vi.stubGlobal("createImageBitmap", createBitmapSpy);
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
    vi.stubGlobal("document", {
      createElement: () => ({
        width: 0,
        height: 0,
        toDataURL: () => "data:image/webp;base64,AA==",
      }),
    });

    const sourceFile = new File([new Uint8Array([9, 8, 7])], "logo.png", { type: "image/png" });
    const result = await normalizeLogo(sourceFile);

    expect(createBitmapSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(result.logo).toMatchObject({ width: 800, height: 400 });
    expect(result.logo.blob.type).toBe("image/webp");
    expect(result.favicon).toMatchObject({ width: 32, height: 32 });
    expect(result.favicon.blob.type).toBe("image/png");
    expect(result.appleTouchIcon).toMatchObject({ width: 180, height: 180 });
    expect(result.appleTouchIcon.blob.type).toBe("image/png");
  });
});
