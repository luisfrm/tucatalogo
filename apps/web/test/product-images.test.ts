import { productImageFormSchema } from "@tucatalogo/types";
import { describe, expect, it } from "vitest";

import { IMAGE_INPUT_MAX_BYTES } from "../app/lib/image-normalize";
import {
  PRODUCT_IMAGE_ALT_MAX,
  nextUploadPosition,
  planProductImageQueue,
  productImageAlt,
} from "../app/lib/product-images";

function file(name: string, type = "image/jpeg", size = 1024): File {
  const blob = new File([Uint8Array.from([1])], name, { type });
  Object.defineProperty(blob, "size", { value: size });
  return blob;
}

describe("productImageAlt (alt calculado por posición)", () => {
  it("usa «${nombre} ${posición}» con índice 1-based", () => {
    expect(productImageAlt("Pantalón animal print", 1)).toBe("Pantalón animal print 1");
    expect(productImageAlt("Sandalias", 4)).toBe("Sandalias 4");
  });

  it("recorta espacios del nombre", () => {
    expect(productImageAlt("  Sandalias rojas  ", 2)).toBe("Sandalias rojas 2");
  });

  it("con nombre vacío usa el fallback indexado", () => {
    expect(productImageAlt("", 3)).toBe("Imagen del producto 3");
    expect(productImageAlt("   ", 1)).toBe("Imagen del producto 1");
  });

  it("nunca supera 180 caracteres y conserva la posición al final", () => {
    const alt = productImageAlt("a".repeat(400), 8);
    expect(PRODUCT_IMAGE_ALT_MAX).toBe(180);
    expect(alt.length).toBeLessThanOrEqual(180);
    expect(alt.endsWith(" 8")).toBe(true);
  });

  it("el alt calculado siempre pasa el contrato productImageFormSchema", () => {
    for (const name of ["Pantalón", "", "x".repeat(300)]) {
      expect(productImageFormSchema.safeParse({ alt: productImageAlt(name, 1) }).success).toBe(true);
    }
  });
});

describe("nextUploadPosition (posición del siguiente archivo de la cola)", () => {
  it("sin imágenes previas: 1.º archivo → 1, 2.º → 2", () => {
    expect(nextUploadPosition(0, 0)).toBe(1);
    expect(nextUploadPosition(0, 1)).toBe(2);
  });

  it("con 3 existentes: 1.º archivo → 4, 2.º → 5", () => {
    expect(nextUploadPosition(3, 0)).toBe(4);
    expect(nextUploadPosition(3, 1)).toBe(5);
  });

  it("solo cuentan las subidas con éxito: un archivo descartado no deja hueco", () => {
    // 3 existentes, el 1.º falló al normalizar (uploaded sigue en 0): el 2.º ocupa la 4.
    expect(nextUploadPosition(3, 0)).toBe(4);
    // Último cupo del tope de 8.
    expect(nextUploadPosition(6, 1)).toBe(8);
  });

  it("combinado con productImageAlt da el alt de la posición que ocupará", () => {
    expect(productImageAlt("Pantalón animal print", nextUploadPosition(3, 1))).toBe(
      "Pantalón animal print 5",
    );
  });
});

describe("planProductImageQueue (cola secuencial con cupos)", () => {
  it("acepta todos los archivos válidos si caben", () => {
    const files = [file("a.jpg"), file("b.png", "image/png"), file("c.webp", "image/webp")];
    const plan = planProductImageQueue(files, 2, 8);
    expect(plan.files).toEqual(files);
    expect(plan.errors).toEqual([]);
  });

  it("solo acepta hasta los cupos restantes y avisa del exceso", () => {
    const files = [file("a.jpg"), file("b.jpg"), file("c.jpg"), file("d.jpg")];
    const plan = planProductImageQueue(files, 6, 8);
    expect(plan.files).toEqual(files.slice(0, 2));
    expect(plan.errors).toHaveLength(1);
    expect(plan.errors[0]).toMatch(/8 imágenes/);
    expect(plan.errors[0]).toMatch(/2/);
  });

  it("un archivo inválido se descarta con su error sin consumir cupo", () => {
    const gif = file("anim.gif", "image/gif");
    const big = file("enorme.jpg", "image/jpeg", IMAGE_INPUT_MAX_BYTES + 1);
    const ok1 = file("ok1.jpg");
    const ok2 = file("ok2.jpg");
    const plan = planProductImageQueue([gif, ok1, big, ok2], 6, 8);
    expect(plan.files).toEqual([ok1, ok2]);
    expect(plan.errors).toHaveLength(2);
    expect(plan.errors[0]).toContain("anim.gif");
    expect(plan.errors[1]).toContain("enorme.jpg");
  });

  it("sin cupos no acepta nada y explica el límite", () => {
    const plan = planProductImageQueue([file("a.jpg")], 8, 8);
    expect(plan.files).toEqual([]);
    expect(plan.errors).toHaveLength(1);
    expect(plan.errors[0]).toMatch(/8 imágenes/);
  });

  it("sin archivos no hace nada", () => {
    expect(planProductImageQueue([], 0, 8)).toEqual({ files: [], errors: [] });
  });
});
