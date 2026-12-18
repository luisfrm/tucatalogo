/**
 * Codificador WebP en WebAssembly para navegadores que no codifican WebP de
 * forma nativa (Safari/WebKit en iOS y macOS).
 *
 * - Solo cliente: `image-normalize` lo importa dinámicamente (`import()`) cuando
 *   `supportsWebpEncoding()` devuelve `false`; nunca se carga en SSR ni para
 *   navegadores con path nativo.
 * - Los `.wasm` se importan con `?url` para que Vite los emita como assets
 *   estáticos y el glue de `@jsquash/webp` los descargue desde la URL emitida
 *   (el Worker de Cloudflare no ejecuta WASM en SSR).
 * - `init` se ejecuta una sola vez por pestaña y se reintenta si falla.
 */
import scalarWasmUrl from "@jsquash/webp/codec/enc/webp_enc.wasm?url";
import simdWasmUrl from "@jsquash/webp/codec/enc/webp_enc_simd.wasm?url";

type WebpEncodeModule = {
  default: (data: ImageData, options?: { quality?: number }) => Promise<ArrayBuffer>;
  init: (options?: { locateFile?: (path: string) => string }) => Promise<unknown>;
};

export interface WebpEncodeOptions {
  /** Calidad 0..1 (misma escala que el canvas nativo). */
  quality: number;
}

let encoderPromise: Promise<WebpEncodeModule> | null = null;

function loadEncoder(): Promise<WebpEncodeModule> {
  if (!encoderPromise) {
    encoderPromise = import("@jsquash/webp/encode")
      .then(async (imported) => {
        const module = imported as unknown as WebpEncodeModule;
        await module.init({
          locateFile: (path: string) => (path.includes("simd") ? simdWasmUrl : scalarWasmUrl),
        });
        return module;
      })
      .catch((error: unknown) => {
        encoderPromise = null;
        throw error;
      });
  }
  return encoderPromise;
}

export async function encodeImageDataToWebp(
  imageData: ImageData,
  options: WebpEncodeOptions,
): Promise<Uint8Array> {
  const { default: encode } = await loadEncoder();
  const quality = Math.round(Math.min(1, Math.max(0, options.quality)) * 100);
  const buffer = await encode(imageData, { quality });
  return new Uint8Array(buffer);
}
