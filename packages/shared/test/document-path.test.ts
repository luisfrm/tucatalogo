import { describe, expect, it } from "vitest";

import {
  documentPath,
  documentPathname,
  documentUrl,
  normalizeDocumentPathname,
} from "../src/libs/document-path";

describe("documentPath", () => {
  it("quita el sufijo .data del pathname de una request de datos", () => {
    const request = new Request("https://demo.localhost/panel-admin/productos.data");
    expect(documentPath(request)).toBe("/panel-admin/productos");
    expect(documentPathname(request)).toBe("/panel-admin/productos");
  });

  it("conserva la query y quita solo el parámetro _routes", () => {
    const request = new Request(
      "https://demo.localhost/panel-admin/productos.data?q=zapatos&page=2&_routes=panel-admin%2Fproductos",
    );
    expect(documentPath(request)).toBe("/panel-admin/productos?q=zapatos&page=2");
  });

  it("conserva el hash y la query sin _routes en una URL", () => {
    const url = new URL(
      "https://demo.localhost/panel-admin/productos.data?q=zapatos&_routes=a&page=2#top",
    );
    expect(documentPath(url)).toBe("/panel-admin/productos?q=zapatos&page=2#top");
    expect(documentUrl(url).href).toBe(
      "https://demo.localhost/panel-admin/productos?q=zapatos&page=2#top",
    );
  });

  it("deja la ruta intacta cuando no hay .data ni _routes", () => {
    const request = new Request("https://demo.localhost/panel-admin/productos?q=zapatos");
    expect(documentPath(request)).toBe("/panel-admin/productos?q=zapatos");
  });

  it("no toca .data que no está al final del pathname", () => {
    expect(normalizeDocumentPathname("/panel-admin/productos.data/extra")).toBe(
      "/panel-admin/productos.data/extra",
    );
    expect(normalizeDocumentPathname("/panel-admin/productos")).toBe("/panel-admin/productos");
    expect(documentPathname(new Request("https://demo.localhost/panel-admin/data"))).toBe(
      "/panel-admin/data",
    );
    expect(documentPathname(new Request("https://demo.localhost/panel-admin/productos.datax"))).toBe(
      "/panel-admin/productos.datax",
    );
  });

  it("normaliza los casos borde del pathname", () => {
    expect(normalizeDocumentPathname("/panel-admin.data")).toBe("/panel-admin");
    expect(normalizeDocumentPathname("/.data")).toBe("/");
    expect(normalizeDocumentPathname("/data")).toBe("/data");
  });

  it("elimina _routes repetido y deja la URL sin ? cuando no queda query", () => {
    const request = new Request(
      "https://demo.localhost/panel-admin/productos?_routes=a&_routes=b",
    );
    expect(documentPath(request)).toBe("/panel-admin/productos");
  });
});
