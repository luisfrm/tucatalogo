import { describe, expect, it } from "vitest";

import { actionRequest, dataRequestUrl } from "../src/testing/action-request";

describe("actionRequest (helper solo de tests)", () => {
  it("fabrica una Request POST a .data con _routes y conserva la query", () => {
    const request = actionRequest(
      "https://luna.localhost/panel-admin/productos?q=zapatos&siteId=luna",
      { body: new FormData() },
    );

    const url = new URL(request.url);
    expect(request.method).toBe("POST");
    expect(url.pathname).toBe("/panel-admin/productos.data");
    expect(url.searchParams.get("q")).toBe("zapatos");
    expect(url.searchParams.get("siteId")).toBe("luna");
    expect(url.searchParams.get("_routes")).toBe("panel-admin/productos");
  });

  it("no duplica .data ni _routes si la URL ya los trae", () => {
    expect(
      dataRequestUrl("https://luna.localhost/panel-admin/productos.data?_routes=panel-admin%2Fproductos"),
    ).toBe("https://luna.localhost/panel-admin/productos.data?_routes=panel-admin%2Fproductos");
  });

  it("acepta method personalizado y URL relativa", () => {
    const request = actionRequest("/panel-admin/settings", { method: "PATCH" });
    expect(request.method).toBe("PATCH");
    expect(new URL(request.url).pathname).toBe("/panel-admin/settings.data");
  });
});
