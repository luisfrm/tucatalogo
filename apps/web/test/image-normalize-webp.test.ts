import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ImageNormalizationError,
  PRODUCT_FULL_WIDTH,
  PRODUCT_THUMB_WIDTH,
  hasWebpMagicBytes,
  normalizeHeroDesktop,
  normalizeHeroMobile,
  normalizeLogo,
  normalizeProductImage,
} from "../app/lib/image-normalize";

const encodeMock = vi.hoisted(() => vi.fn());

vi.mock("~/lib/webp-wasm-encoder", () => ({
  encodeImageDataToWebp: encodeMock,
}));

/** Minimal valid WebP (VP8L lossless) header, compatible with the API's `readWebpSize`. */
function validWebpBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(32);
  const writeAscii = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      bytes[offset + index] = text.charCodeAt(index);
    }
  };
  writeAscii(0, "RIFF");
  const riffSize = bytes.length - 8;
  bytes[4] = riffSize & 0xff;
  bytes[5] = (riffSize >> 8) & 0xff;
  bytes[6] = (riffSize >> 16) & 0xff;
  bytes[7] = (riffSize >>> 24) & 0xff;
  writeAscii(8, "WEBP");
  writeAscii(12, "VP8L");
  // Chunk size = 5 bytes (signature + 32-bit dimensions header).
  bytes[16] = 5;
  bytes[17] = 0;
  bytes[18] = 0;
  bytes[19] = 0;
  bytes[20] = 0x2f;
  const header = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  bytes[21] = header & 0xff;
  bytes[22] = (header >> 8) & 0xff;
  bytes[23] = (header >> 16) & 0xff;
  bytes[24] = (header >>> 24) & 0xff;
  return bytes;
}

interface FakeCanvasSetup {
  convertToBlobSpy: ReturnType<typeof vi.fn>;
  getImageDataSpy: ReturnType<typeof vi.fn>;
  createdContexts: Array<{
    width: number;
    height: number;
  }>;
}

function stubBrowser(options: {
  nativeWebp: boolean;
  sourceWidth?: number;
  sourceHeight?: number;
}): FakeCanvasSetup {
  const convertToBlobSpy = vi.fn(async ({ type }: { type: string }) => {
    if (type === "image/webp") return new Blob([new Uint8Array([1, 2, 3, 4])], { type });
    return new Blob([new Uint8Array([5, 6, 7, 8])], { type });
  });
  const createdContexts: Array<{ width: number; height: number }> = [];

  class FakeOffscreenCanvas {
    width: number;
    height: number;
    private readonly context: {
      imageSmoothingEnabled: boolean;
      imageSmoothingQuality: string;
      clearRect: ReturnType<typeof vi.fn>;
      drawImage: ReturnType<typeof vi.fn>;
      getImageData: ReturnType<typeof vi.fn>;
    };

    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
      createdContexts.push({ width, height });
      this.context = {
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "low",
        clearRect: vi.fn(),
        drawImage: vi.fn(),
        getImageData: vi.fn((_sx: number, _sy: number, sw: number, sh: number) => ({
          data: new Uint8ClampedArray(sw * sh * 4).fill(128),
          width: sw,
          height: sh,
        })),
      };
    }

    getContext() {
      return this.context;
    }

    async convertToBlob(opts: { type: string; quality?: number }) {
      return convertToBlobSpy(opts);
    }
  }

  const getImageDataSpy = vi.fn((_sx: number, _sy: number, sw: number, sh: number) => ({
    data: new Uint8ClampedArray(sw * sh * 4).fill(128),
    width: sw,
    height: sh,
  }));

  const sourceWidth = options.sourceWidth ?? 3200;
  const sourceHeight = options.sourceHeight ?? 1600;

  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({
      width: sourceWidth,
      height: sourceHeight,
      close: vi.fn(),
    })),
  );
  vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
  vi.stubGlobal("document", {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ getImageData: getImageDataSpy }),
      toDataURL: () => (options.nativeWebp ? "data:image/webp;base64,AA==" : "data:image/png;base64,AA=="),
    }),
  });

  return { convertToBlobSpy, getImageDataSpy, createdContexts };
}

function sourceFile(): File {
  return new File([new Uint8Array([9, 8, 7])], "photo.png", { type: "image/png" });
}

describe("normalización WebP con soporte nativo del navegador", () => {
  beforeEach(() => {
    encodeMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("producto usa canvas nativo y no importa ni llama al encoder WASM", async () => {
    const { convertToBlobSpy } = stubBrowser({ nativeWebp: true });
    encodeMock.mockRejectedValue(new Error("el encoder WASM no debe cargarse"));

    const { full, thumb } = await normalizeProductImage(sourceFile());

    expect(full).toMatchObject({ width: PRODUCT_FULL_WIDTH, height: 800 });
    expect(thumb).toMatchObject({ width: PRODUCT_THUMB_WIDTH, height: 300 });
    expect(full.blob.type).toBe("image/webp");
    expect(thumb.blob.type).toBe("image/webp");
    expect(encodeMock).not.toHaveBeenCalled();
    expect(convertToBlobSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: "image/webp" }),
    );
  });

  it("hero desktop/mobile y logo usan canvas nativo sin encoder WASM", async () => {
    stubBrowser({ nativeWebp: true, sourceWidth: 2000, sourceHeight: 1000 });
    encodeMock.mockRejectedValue(new Error("el encoder WASM no debe cargarse"));

    const desktop = await normalizeHeroDesktop(sourceFile());
    const mobile = await normalizeHeroMobile(sourceFile());
    const logo = await normalizeLogo(sourceFile());

    expect(desktop).toMatchObject({ width: 1600, height: 900 });
    expect(mobile).toMatchObject({ width: 900, height: 1200 });
    expect(logo.logo).toMatchObject({ width: 1600, height: 800 });
    expect(logo.favicon).toMatchObject({ width: 32, height: 32 });
    expect(logo.appleTouchIcon).toMatchObject({ width: 180, height: 180 });
    expect(encodeMock).not.toHaveBeenCalled();
  });
});

describe("normalización WebP con encoder WASM (Safari/WebKit)", () => {
  beforeEach(() => {
    encodeMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("producto codifica full y thumb desde ImageData con cabecera RIFF....WEBP", async () => {
    const { convertToBlobSpy } = stubBrowser({ nativeWebp: false });
    encodeMock.mockImplementation(async (imageData: { width: number; height: number }) =>
      validWebpBytes(imageData.width, imageData.height),
    );

    const { full, thumb } = await normalizeProductImage(sourceFile());

    expect(full).toMatchObject({ width: PRODUCT_FULL_WIDTH, height: 800 });
    expect(thumb).toMatchObject({ width: PRODUCT_THUMB_WIDTH, height: 300 });
    expect(encodeMock).toHaveBeenCalledTimes(2);
    expect(convertToBlobSpy).not.toHaveBeenCalled();

    for (const image of [full, thumb]) {
      expect(image.blob.type).toBe("image/webp");
      const bytes = new Uint8Array(await image.blob.arrayBuffer());
      expect(hasWebpMagicBytes(bytes)).toBe(true);
      expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
      expect(String.fromCharCode(...bytes.slice(8, 12))).toBe("WEBP");
      expect(bytes.length).toBeGreaterThanOrEqual(26);
    }
  });

  it("hero desktop 1600×900 y mobile 900×1200 usan el encoder WASM", async () => {
    stubBrowser({ nativeWebp: false, sourceWidth: 2000, sourceHeight: 1000 });
    encodeMock.mockImplementation(async (imageData: { width: number; height: number }) =>
      validWebpBytes(imageData.width, imageData.height),
    );

    const desktop = await normalizeHeroDesktop(sourceFile());
    const mobile = await normalizeHeroMobile(sourceFile());

    expect(desktop).toMatchObject({ width: 1600, height: 900 });
    expect(mobile).toMatchObject({ width: 900, height: 1200 });
    expect(encodeMock).toHaveBeenCalledTimes(2);
    expect(hasWebpMagicBytes(new Uint8Array(await desktop.blob.arrayBuffer()))).toBe(true);
    expect(hasWebpMagicBytes(new Uint8Array(await mobile.blob.arrayBuffer()))).toBe(true);
  });

  it("logo usa el encoder WASM para el WebP y mantiene favicon/apple-touch-icon en PNG", async () => {
    const { convertToBlobSpy } = stubBrowser({ nativeWebp: false, sourceWidth: 800, sourceHeight: 400 });
    encodeMock.mockImplementation(async (imageData: { width: number; height: number }) =>
      validWebpBytes(imageData.width, imageData.height),
    );

    const result = await normalizeLogo(sourceFile());

    expect(result.logo).toMatchObject({ width: 800, height: 400 });
    expect(encodeMock).toHaveBeenCalledTimes(1);
    expect(result.logo.blob.type).toBe("image/webp");
    expect(hasWebpMagicBytes(new Uint8Array(await result.logo.blob.arrayBuffer()))).toBe(true);
    expect(result.favicon).toMatchObject({ width: 32, height: 32 });
    expect(result.favicon.blob.type).toBe("image/png");
    expect(result.appleTouchIcon).toMatchObject({ width: 180, height: 180 });
    expect(result.appleTouchIcon.blob.type).toBe("image/png");
    // Solo los iconos PNG pasan por canvas; el logo va directo al encoder WASM.
    expect(convertToBlobSpy).toHaveBeenCalledWith({ type: "image/png" });
  });

  it("si el encoder WASM falla al codificar lanza un error explícito en español", async () => {
    stubBrowser({ nativeWebp: false });
    encodeMock.mockRejectedValue(new Error("wasm crash"));

    await expect(normalizeProductImage(sourceFile())).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof ImageNormalizationError &&
        /codificador WebP/i.test(error.message) &&
        /no subimos/i.test(error.message),
    );
    expect(encodeMock).toHaveBeenCalled();
  });

  it("si el encoder WASM devuelve bytes vacíos o sin cabecera WebP lanza error explícito", async () => {
    stubBrowser({ nativeWebp: false });
    encodeMock.mockResolvedValueOnce(new Uint8Array());
    await expect(normalizeHeroDesktop(sourceFile())).rejects.toThrow(/codificador WebP/i);

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    encodeMock.mockResolvedValueOnce(pngBytes);
    await expect(normalizeLogo(sourceFile())).rejects.toThrow(/codificador WebP/i);
  });
});
