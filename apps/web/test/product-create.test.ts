import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = {
  requestId: "req-1",
  api: { id: "api-client" },
  environment: "local",
  appDomain: "tucatalogo.live",
  isProduction: false,
  allowSiteId: true,
  noindex: true,
  secure: false,
};

const mocks = vi.hoisted(() => ({
  createPanelProduct: vi.fn(),
  uploadPanelProductImage: vi.fn(),
  listPanelCategories: vi.fn(),
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
  submit: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    Form: ({ children, ...props }: Record<string, unknown>) =>
      createElement("form", props, children as React.ReactNode),
    Link: ({ children, to, ...props }: Record<string, unknown>) =>
      createElement(
        "a",
        { href: typeof to === "string" ? to : "#", ...props },
        children as React.ReactNode,
      ),
    useSubmit: () => mocks.submit,
    useNavigation: () => ({ state: "idle" }),
    useNavigate: () => mocks.navigate,
    useFetcher: () => ({
      data: undefined,
      state: "idle",
      Form: ({ children, ...props }: Record<string, unknown>) =>
        createElement("form", props, children as React.ReactNode),
    }),
  };
});

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    createPanelProduct: mocks.createPanelProduct,
    uploadPanelProductImage: mocks.uploadPanelProductImage,
    listPanelCategories: mocks.listPanelCategories,
    readStoreSession: mocks.readStoreSession,
    getPanelStore: mocks.getPanelStore,
  };
});

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: () => runtime,
  resolveStoreRequest: () => ({
    slug: "luna",
    siteId: null,
    surface: "panel-admin",
    runtime,
  }),
  throwApiFailure: vi.fn(),
  fail: vi.fn(),
}));

import { ApiClientError, ApiTransportError } from "@tucatalogo/api-client";
import { actionRequest } from "@tucatalogo/shared/testing";

import {
  ProductForm,
  isProductCreateSuccess,
  resetProductCreateForm,
  shouldShowPriceClientError,
} from "../app/components/panel/product-form";
import { action } from "../app/routes/panel-admin/product-new";
import formSource from "../app/components/panel/product-form.tsx?raw";
import routeSource from "../app/routes/panel-admin/product-new.tsx?raw";

const product = { id: "prod-1", name: "Sandalias rojas", slug: "sandalias-rojas" };

function webpFile(name = "full.webp", bytes = [1, 2, 3]) {
  return new File([Uint8Array.from(bytes)], name, { type: "image/webp" });
}

function productRequest(
  extra: Record<string, string | File> = {},
): Request {
  const form = new FormData();
  form.set("intent", "create");
  form.set("name", "Sandalias rojas");
  form.set("slug", "sandalias-rojas");
  form.set("price", "49,90");
  form.set("categoryId", "");
  form.set("description", "Hechas a mano");
  form.set("isActive", "true");
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return actionRequest("https://luna.localhost/panel-admin/productos/nuevo?siteId=luna", {
    method: "POST",
    body: form,
  });
}

function withImage(index: number): Record<string, string | File> {
  return {
    [`image-${index}-full`]: webpFile("full.webp"),
    [`image-${index}-thumb`]: webpFile("thumb.webp", [4, 5]),
    [`image-${index}-alt`]: "Sandalias rojas de frente",
    [`image-${index}-width`]: "1600",
    [`image-${index}-height`]: "1600",
  };
}

function actionResult(result: unknown) {
  const value = result as {
    init?: { status?: number };
    data?: {
      ok?: boolean;
      intent?: string;
      code?: string;
      reason?: string;
      status?: number;
      fieldErrors?: Record<string, string>;
      createdProductHref?: string;
    };
  };
  return {
    status: value instanceof Response ? value.status : value.init?.status,
    location: value instanceof Response ? value.headers.get("location") : null,
    data: value instanceof Response ? null : value.data,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readStoreSession.mockResolvedValue({
    data: {
      user: { id: "u-1", name: "Dueña", email: "owner@example.test" },
      store: { id: "store-1", slug: "luna", name: "Luna", status: "active" },
      role: "owner",
      expiresAt: "2026-12-31T00:00:00.000Z",
    },
  });
  mocks.getPanelStore.mockResolvedValue({ currency: "USD" });
  mocks.createPanelProduct.mockResolvedValue(product);
  mocks.uploadPanelProductImage.mockResolvedValue({ id: "img-1" });
  mocks.listPanelCategories.mockResolvedValue({ items: [] });
});

describe("action de /panel-admin/productos/nuevo", () => {
  it("crea un solo producto y asocia las imágenes en la misma petición", async () => {
    const result = actionResult(
      await action({ request: productRequest(withImage(0)), params: {}, context: {} } as never),
    );

    expect(mocks.createPanelProduct).toHaveBeenCalledTimes(1);
    expect(mocks.createPanelProduct).toHaveBeenCalledWith(runtime.api, {
      storeSlug: "luna",
      cookie: undefined,
      clientIp: undefined,
    }, {
      name: "Sandalias rojas",
      slug: "sandalias-rojas",
      description: "Hechas a mano",
      priceMinor: 4990,
      categoryId: null,
      isActive: true,
    });

    expect(mocks.uploadPanelProductImage).toHaveBeenCalledTimes(1);
    const [, , productId, upload] = mocks.uploadPanelProductImage.mock.calls[0] as [
      unknown,
      unknown,
      string,
      FormData,
    ];
    expect(productId).toBe("prod-1");
    expect(upload.get("alt")).toBe("Sandalias rojas de frente");
    expect(upload.get("width")).toBe("1600");
    expect(upload.get("height")).toBe("1600");
    expect((upload.get("full") as File).type).toBe("image/webp");
    expect((upload.get("thumb") as File).type).toBe("image/webp");

    expect(result.status).toBeUndefined();
    expect(result.location).toBeNull();
    expect(result.data).toMatchObject({
      ok: true,
      intent: "product-create",
      code: "product-created",
    });
    expect(result.data?.createdProductHref).toBeUndefined();
  });

  it("sin imágenes crea y responde éxito de datos, sin subir nada ni redirigir", async () => {
    const result = actionResult(
      await action({ request: productRequest(), params: {}, context: {} } as never),
    );

    expect(mocks.createPanelProduct).toHaveBeenCalledTimes(1);
    expect(mocks.uploadPanelProductImage).not.toHaveBeenCalled();
    expect(result.status).toBeUndefined();
    expect(result.location).toBeNull();
    expect(result.data).toMatchObject({
      ok: true,
      intent: "product-create",
      code: "product-created",
    });
  });

  it("muestra el mensaje de validación 4xx que devuelve el API", async () => {
    mocks.createPanelProduct.mockRejectedValueOnce(
      new ApiClientError(400, "VALIDATION_ERROR", "Ese slug ya está ocupado.", "SLUG_TAKEN"),
    );

    const result = actionResult(
      await action({ request: productRequest(), params: {}, context: {} } as never),
    );

    expect(result.status).toBe(400);
    expect(result.data?.ok).toBe(false);
    expect(result.data?.intent).toBe("product-create");
    expect(result.data?.code).toBe("VALIDATION_ERROR");
    expect(result.data?.reason).toBe("SLUG_TAKEN");
  });

  it("un fallo real de transporte/infra (5xx) no se presenta como error de validación", async () => {
    mocks.createPanelProduct.mockRejectedValueOnce(new ApiTransportError("connection refused"));

    const result = actionResult(
      await action({ request: productRequest(), params: {}, context: {} } as never),
    );

    expect(result.status).toBeGreaterThanOrEqual(500);
    expect(result.status).not.toBe(400);
    expect(result.data?.ok).toBe(false);
    expect(result.data?.fieldErrors ?? {}).toEqual({});
    expect(result.data?.code).toBe("SERVICE_UNAVAILABLE");
    expect(result.data?.status).toBe(503);
  });

  it("reporta un fallo al subir una imagen y no lo da por exitoso", async () => {
    mocks.uploadPanelProductImage.mockRejectedValueOnce(
      new ApiClientError(400, "VALIDATION_ERROR", "La imagen no es válida.", "INVALID_IMAGE"),
    );

    const result = actionResult(
      await action({ request: productRequest(withImage(0)), params: {}, context: {} } as never),
    );

    expect(result.status).toBe(400);
    expect(result.data?.ok).toBe(false);
    expect(result.data?.code).toBe("VALIDATION_ERROR");
    expect(result.data?.reason).toBe("INVALID_IMAGE");
    expect(result.data?.createdProductHref).toBe("/panel-admin/productos/prod-1");
  });

  it("un fallo 5xx al subir una imagen queda como error de infraestructura", async () => {
    mocks.uploadPanelProductImage.mockRejectedValueOnce(new ApiTransportError("timeout"));

    const result = actionResult(
      await action({ request: productRequest(withImage(0)), params: {}, context: {} } as never),
    );

    expect(result.status).toBeGreaterThanOrEqual(500);
    expect(result.status).not.toBe(400);
    expect(result.data?.ok).toBe(false);
    expect(result.data?.code).toBe("SERVICE_UNAVAILABLE");
    expect(result.data?.createdProductHref).toBe("/panel-admin/productos/prod-1");
  });

  it("valida las imágenes antes de crear el producto", async () => {
    const invalid = withImage(0);
    invalid["image-0-full"] = new File([Uint8Array.from([1])], "full.png", { type: "image/png" });

    const result = actionResult(
      await action({ request: productRequest(invalid), params: {}, context: {} } as never),
    );

    expect(result.status).toBe(400);
    expect(mocks.createPanelProduct).not.toHaveBeenCalled();
    expect(result.data?.code).toBe("IMAGE_TYPE_INVALID");
  });

  it("un submit sin precio bloquea el alta y devuelve el error de validación", async () => {
    const result = actionResult(
      await action({
        request: productRequest({ price: "" }),
        params: {},
        context: {},
      } as never),
    );

    expect(result.status).toBe(400);
    expect(mocks.createPanelProduct).not.toHaveBeenCalled();
    expect(result.data?.ok).toBe(false);
    expect(result.data?.code).toBe("VALIDATION_ERROR");
    expect(result.data?.fieldErrors?.priceMinor).toBe("Escribe el precio.");
  });
});

describe("ProductForm — alta con imágenes por el mecanismo de datos del router", () => {
  it("no usa fetch manual a la URL del documento y envía con useSubmit a .data", () => {
    expect(formSource).not.toMatch(/\bfetch\s*\(/);
    expect(formSource).not.toContain("window.location.href");
    expect(formSource).not.toContain("responseMode");
    expect(formSource).toContain("useSubmit");
    expect(formSource).toContain('encType: "multipart/form-data"');
    expect(formSource).toContain("normalizeProductImage");
  });

  it("el action retira la rama responseMode: json y el intent upload-image muerto", () => {
    expect(routeSource).not.toContain("responseMode");
    expect(routeSource).not.toContain('intent === "upload-image"');
  });

  it("muestra en el formulario el mensaje de error de validación del action", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm as never, {
        mode: "create",
        categories: [],
        currency: "USD",
        actionData: {
          ok: false,
          intent: "product-create",
          code: "VALIDATION_ERROR",
          fieldErrors: { slug: "Ese slug ya está ocupado." },
        },
      } as never),
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain("Ese slug ya está ocupado.");
    expect(html).toContain("Crear producto");
    expect(html).toMatch(/enc?type="multipart\/form-data"/i);
  });

  it("ofrece enlace al producto creado si falla una imagen tras crearlo", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm as never, {
        mode: "create",
        categories: [],
        currency: "USD",
        actionData: {
          ok: false,
          intent: "product-create",
          code: "SERVICE_UNAVAILABLE",
          fieldErrors: {},
          createdProductHref: "/panel-admin/productos/prod-1",
        },
      } as never),
    );

    expect(html).toContain("El producto se creó, pero falló una imagen");
    expect(html).toContain('href="/panel-admin/productos/prod-1"');
  });

  it("en alta el éxito se anuncia con toast de Sonner y no con alerta inline", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm as never, {
        mode: "create",
        categories: [],
        currency: "USD",
        actionData: {
          ok: true,
          intent: "product-create",
          code: "product-created",
        },
      } as never),
    );

    expect(html).not.toContain("Producto creado.");
    expect(html).not.toContain("Ahora puedes añadir imágenes");
    expect(html).not.toContain("No se guardó el producto");
    expect(formSource).not.toContain("PanelToast");
    expect(formSource).toContain("suppressToast: showInlineError");
  });

  it("reconoce solo el éxito de creación para limpiar el formulario", () => {
    expect(
      isProductCreateSuccess({ ok: true, intent: "product-create", code: "product-created" }),
    ).toBe(true);
    expect(isProductCreateSuccess({ ok: true, intent: "product-edit", code: "product-updated" })).toBe(
      false,
    );
    expect(isProductCreateSuccess({ ok: false, intent: "product-create", code: "VALIDATION_ERROR" })).toBe(
      false,
    );
    expect(isProductCreateSuccess(undefined)).toBe(false);
  });

  it("resetea todos los campos, imágenes, estados e input file del alta", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const calls: Array<[string, unknown]> = [];
    const fileInput = { value: "C:\\fakepath\\foto.webp" };
    const staged = [{ previewUrl: "blob:preview-1" }, { previewUrl: "blob:preview-2" }];

    resetProductCreateForm(
      {
        setName: (value) => calls.push(["name", value]),
        setSlug: (value) => calls.push(["slug", value]),
        setSlugTouched: (value) => calls.push(["slugTouched", value]),
        setDescription: (value) => calls.push(["description", value]),
        setPrice: (value) => calls.push(["price", value]),
        setPriceTouched: (value) => calls.push(["priceTouched", value]),
        setPriceSubmitAttempted: (value) => calls.push(["priceSubmitAttempted", value]),
        setCategoryId: (value) => calls.push(["categoryId", value]),
        setIsActive: (value) => calls.push(["isActive", value]),
        setStagedImages: (value) => calls.push(["stagedImages", value]),
        setUploadStatus: (value) => calls.push(["uploadStatus", value]),
        setClientError: (value) => calls.push(["clientError", value]),
        setNormalizing: (value) => calls.push(["normalizing", value]),
      },
      staged,
      fileInput,
    );

    expect(calls).toEqual([
      ["name", ""],
      ["slug", ""],
      ["slugTouched", false],
      ["description", ""],
      ["price", ""],
      ["priceTouched", false],
      ["priceSubmitAttempted", false],
      ["categoryId", ""],
      ["isActive", true],
      ["stagedImages", []],
      ["uploadStatus", null],
      ["clientError", null],
      ["normalizing", false],
    ]);
    expect(revoke).toHaveBeenCalledWith("blob:preview-1");
    expect(revoke).toHaveBeenCalledWith("blob:preview-2");
    expect(fileInput.value).toBe("");
    revoke.mockRestore();
  });

  it("conecta el reset al éxito de creación en el efecto y revoca al desmontar", () => {
    expect(formSource).toContain("isProductCreateSuccess(activeActionData)");
    expect(formSource).toContain("resetProductCreateForm(");
    expect(formSource).toContain("URL.revokeObjectURL");
  });
});

function priceInput(html: string): string {
  const match = html.match(/<input[^>]*name="price"[^>]*>/);
  if (!match) throw new Error("No se encontró el input de precio en el HTML renderizado.");
  return match[0];
}

function inputId(tag: string): string {
  const match = tag.match(/\bid="([^"]+)"/);
  if (!match) throw new Error("El input de precio no tiene id.");
  return match[1]!;
}

describe("ProductForm — error de precio solo tras interacción", () => {
  it("en alta, el render inicial no pinta error ni aria-invalid en precio", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm as never, {
        mode: "create",
        categories: [],
        currency: "USD",
      } as never),
    );
    const tag = priceInput(html);
    const id = inputId(tag);

    expect(html).not.toContain("Escribe el precio.");
    expect(tag).not.toContain('aria-invalid="true"');
    expect(tag).toContain(`aria-describedby="${id}-hint"`);
    expect(html).toContain(`id="${id}-hint"`);
    expect(html).not.toContain(`id="${id}-error"`);
  });

  it("en edición con precio cargado válido no pinta error ni aria-invalid", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm as never, {
        mode: "edit",
        categories: [],
        currency: "USD",
        product: {
          id: "prod-1",
          name: "Sandalias rojas",
          slug: "sandalias-rojas",
          priceMinor: 4990,
          currency: "USD",
          description: null,
          categoryId: null,
          isActive: true,
        },
      } as never),
    );
    const tag = priceInput(html);
    const id = inputId(tag);

    expect(html).not.toContain("Escribe el precio.");
    expect(tag).not.toContain('aria-invalid="true"');
    expect(tag).toContain(`aria-describedby="${id}-hint"`);
  });

  it("muestra el error del servidor de precio siempre y apunta al id del error", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm as never, {
        mode: "create",
        categories: [],
        currency: "USD",
        actionData: {
          ok: false,
          intent: "product-create",
          code: "VALIDATION_ERROR",
          fieldErrors: { priceMinor: "Escribe el precio." },
        },
      } as never),
    );
    const tag = priceInput(html);
    const id = inputId(tag);

    expect(html).toContain("Escribe el precio.");
    expect(tag).toContain('aria-invalid="true"');
    expect(tag).toContain(`aria-describedby="${id}-error"`);
    expect(html).toContain(`id="${id}-error"`);
    expect(html).not.toContain(`id="${id}-hint"`);
  });

  it("el error cliente solo se activa con blur/submit o con texto inválido escrito", () => {
    expect(shouldShowPriceClientError({ touched: false, submitAttempted: false, price: "" })).toBe(
      false,
    );
    expect(shouldShowPriceClientError({ touched: true, submitAttempted: false, price: "" })).toBe(
      true,
    );
    expect(shouldShowPriceClientError({ touched: false, submitAttempted: true, price: "" })).toBe(
      true,
    );
    expect(shouldShowPriceClientError({ touched: false, submitAttempted: false, price: "abc" })).toBe(
      true,
    );
  });

  it("conecta blur y submit del formulario al estado de touched del precio", () => {
    expect(formSource).toContain("onBlur={() => setPriceTouched(true)}");
    expect(formSource).toContain("setPriceSubmitAttempted(true)");
    expect(formSource).toContain("shouldShowPriceClientError");
  });
});
