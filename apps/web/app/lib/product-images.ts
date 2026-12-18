import { validateSourceImage } from "./image-normalize";

/** Tope del contrato (`productImageFormSchema.alt` max 180). */
export const PRODUCT_IMAGE_ALT_MAX = 180;

const ALT_FALLBACK_NAME = "Imagen del producto";

/**
 * Texto alternativo calculado por el panel (#104): `${nombre} ${posición}`
 * (1-based) o `Imagen del producto ${posición}` si el nombre está vacío. El
 * nombre se recorta para que el total nunca supere el tope del contrato.
 */
export function productImageAlt(productName: string, position: number): string {
  const suffix = ` ${position}`;
  const base = productName.trim() || ALT_FALLBACK_NAME;
  const room = PRODUCT_IMAGE_ALT_MAX - suffix.length;
  return `${base.slice(0, room).trimEnd()}${suffix}`;
}

/**
 * Posición (1-based) que ocupará el siguiente archivo de la cola: las imágenes
 * que había al empezar el lote + las subidas con éxito del lote + 1. Un
 * archivo descartado (p. ej. falla al normalizar) no consume posición.
 */
export function nextUploadPosition(startCount: number, uploaded: number): number {
  return startCount + uploaded + 1;
}

export interface ProductImageQueuePlan {
  /** Archivos válidos que caben, en el orden elegido. */
  files: File[];
  /** Errores accesibles (archivo inválido o cupos agotados), en español. */
  errors: string[];
}

/**
 * Decide qué archivos entran en la cola de subida: descarta los inválidos con
 * su error (sin consumir cupo) y acepta solo hasta los cupos restantes; el
 * exceso se avisa, nunca se descarta en silencio.
 */
export function planProductImageQueue(
  chosen: File[],
  currentCount: number,
  maxImages: number,
): ProductImageQueuePlan {
  const remaining = Math.max(0, maxImages - currentCount);
  const files: File[] = [];
  const errors: string[] = [];
  let overflow = 0;

  for (const file of chosen) {
    const invalid = validateSourceImage(file);
    if (invalid) {
      errors.push(`${file.name}: ${invalid}`);
      continue;
    }
    if (files.length < remaining) files.push(file);
    else overflow += 1;
  }

  if (overflow > 0) {
    errors.push(
      remaining === 0
        ? `Este producto ya tiene ${maxImages} imágenes. Elimina una antes de subir otra.`
        : `Máximo ${maxImages} imágenes por producto: solo se añaden ${files.length} y se descartan ${overflow}.`,
    );
  }

  return { files, errors };
}
