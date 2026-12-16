import { test, expect, type Locator } from "@playwright/test";

import { COMMERCIAL_URL, QA_STORE, storefrontUrl } from "../lib/config";
import { readState } from "../lib/state";

/**
 * Storefront público (PLAN §15.1, layout vitrina #7):
 * catálogo en `/catalogo` (sidebar en escritorio, modal bottom sheet en móvil), Ficha con
 * precio/WhatsApp, modo oscuro por cookie, SEO y 404 idéntico para slug
 * inexistente, reservado o suspendido.
 */
const state = readState();
const store = state.disposable;
const CATEGORY_SLUG = store.categorySlug ?? "sandalias";

/**
 * Espera a que el modal termine su animación de apertura (sheet desde abajo en
 * móvil, diálogo en escritorio) antes de medir boundingBox o arrastrar (#41).
 */
async function waitForModalSettled(dialog: Locator) {
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("data-state", "open");
  await dialog.evaluate(async (el) => {
    await Promise.all(
      el.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}

test("publica el catálogo en /catalogo con shell, filtros y ficha", async ({ page }) => {
  const base = storefrontUrl(store.slug);

  await test.step("`/` es la home linktree (sin 302) y `/productos` redirige a `/catalogo` con su query", async () => {
    const home = await page.goto(base);
    expect(home?.status()).toBe(200);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(store.storeName);
    // `innerHTML()` porque el contenido de <style> no es innerText (toContainText daría "").
    const homeTokens = await page.locator("style[data-theme-tokens]").innerHTML();
    expect(homeTokens).toContain("--bg-home: linear-gradient(");

    await page.goto(`${base}/productos?q=producto-e2e-1`);
    await expect(page).toHaveURL(/\/catalogo\?q=producto-e2e-1$/);

    await page.goto(`${base}/productos?maxPrice=4200`);
    await expect(page).toHaveURL(/\/catalogo\?maxPrice=4200$/);
  });

  await test.step("shell vitrina: cabecera, búsqueda, navegación y footer", async () => {
    const response = await page.goto(`${base}/catalogo`);
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("data-theme", store.themeId ?? "nude-studio");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const header = page.locator("header");
    await expect(header).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navegación principal" })).toHaveCount(0);
    await expect(header.getByRole("link")).toHaveCount(1);
    await expect(header.getByRole("link")).toHaveAttribute("href", "/");
    await expect(page.locator('form[role="search"][action="/catalogo"] input[name="q"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Limpiar búsqueda" })).toHaveCount(0);

    // Botón de modo solo icono (mismo control que el panel, #40): el nombre
    // accesible es su aria-label y el target mide al menos 40 px.
    const modeToggle = page.getByRole("button", { name: /modo oscuro/i });
    await expect(modeToggle).toBeVisible();
    await expect(modeToggle).toHaveText("");
    const modeBox = await modeToggle.boundingBox();
    expect(modeBox?.width).toBeGreaterThanOrEqual(40);
    expect(modeBox?.height).toBeGreaterThanOrEqual(40);

    // Fuera de alcance: sin Bolso/Agregar/Envío gratis/Instagram/newsletter/chatbot.
    await expect(page.getByText("Bolso")).toHaveCount(0);
    await expect(page.getByText("Agregar")).toHaveCount(0);
    await expect(page.getByText(/Envío gratis/i)).toHaveCount(0);
    await expect(page.getByText(/Instagram/i)).toHaveCount(0);
    await expect(page.getByText(/newsletter/i)).toHaveCount(0);
    await expect(page.getByText(/Chatbot/i)).toHaveCount(0);

    const footer = page.locator("footer");
    await expect(footer.getByRole("link", { name: "Inicio", exact: true })).toHaveCount(0);
    await expect(footer.getByRole("link", { name: "Catálogo", exact: true })).toHaveCount(0);
    await expect(footer).toContainText("Catálogo");
    await expect(footer).toContainText(`© ${new Date().getFullYear()}`);
    await expect(footer).toContainText(/Precios en [A-Z]{3}/);
    await expect(page.getByRole("button", { name: "Abrir menú de navegación" })).toHaveCount(0);
  });

  await test.step("escritorio 1280: sidebar de filtros, contador, orden y grilla de productos", async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${base}/catalogo`);

    const aside = page.locator('aside[aria-label="Filtros de producto"]');
    await expect(aside).toBeVisible();
    await expect(aside.getByRole("heading", { name: "Categoría" })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Todos" })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Sandalias", exact: true })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Limpiar" })).toHaveAttribute("href", "/catalogo");

    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: /Ordenar/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Filtros", exact: true })).toBeHidden();

    expect(await page.locator('a[href^="/producto/"]').count()).toBe(10);

    // Card del catálogo rediseñada: heading de card, precio y categoría real debajo.
    const catalogCard = page.locator('a[href="/producto/producto-e2e-1"]').first();
    await expect(
      catalogCard.getByRole("heading", { level: 2, name: "Producto E2E 1" }),
    ).toBeVisible();
    await expect(catalogCard).toContainText("Sandalias");
    await expect(catalogCard).toContainText(/49,90/);

    // El orden conserva categoría y búsqueda.
    await page.goto(`${base}/catalogo?category=${CATEGORY_SLUG}&q=producto`);
    await page.getByRole("combobox", { name: /Ordenar/ }).click();
    await page.getByRole("option", { name: "Mayor precio" }).click();
    await expect(page).toHaveURL(/\/catalogo\?/);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("sort"))
      .toBe("price-desc");
    const url = new URL(page.url());
    expect(url.searchParams.get("category")).toBe(CATEGORY_SLUG);
    expect(url.searchParams.get("q")).toBe("producto");

    // Cambiar el orden conserva también maxPrice.
    await page.goto(`${base}/catalogo?category=${CATEGORY_SLUG}&maxPrice=5000`);
    await page.getByRole("combobox", { name: /Ordenar/ }).click();
    await page.getByRole("option", { name: "Mayor precio" }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("sort"))
      .toBe("price-desc");
    const sortedUrl = new URL(page.url());
    expect(sortedUrl.searchParams.get("maxPrice")).toBe("5000");
    expect(sortedUrl.searchParams.get("category")).toBe(CATEGORY_SLUG);
  });

  await test.step("escritorio: filtro Precio máximo (unidad mayor → ?maxPrice= mínimo)", async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${base}/catalogo`);

    const aside = page.locator('aside[aria-label="Filtros de producto"]');
    const price = aside.getByRole("textbox", { name: /Precio máximo/ });
    await expect(price).toBeVisible();
    await expect(price).toHaveAttribute("type", "text");
    await expect(price).toHaveAttribute("inputmode", "decimal");
    await expect(aside.getByRole("button", { name: "Aplicar" })).toHaveCount(0);

    // Valor inválido con Enter y con blur: error accesible junto al input, no navega ni borra el filtro.
    await price.fill("-5");
    await price.press("Enter");
    await expect(aside.getByRole("alert")).toBeVisible();
    await expect(price).toHaveAttribute("aria-invalid", "true");
    await expect(page).toHaveURL(/\/catalogo$/);

    await price.fill("abc");
    await price.blur();
    await expect(aside.getByRole("alert")).toBeVisible();
    await expect(price).toHaveAttribute("aria-invalid", "true");
    await expect(page).toHaveURL(/\/catalogo$/);

    // 49 EUR = 4900 (unidad mínima) queda por debajo de los productos de 49,90.
    await price.fill("49");
    await price.press("Enter");
    await expect
      .poll(() => new URL(page.url()).searchParams.get("maxPrice"))
      .toBe("4900");
    await expect(page.getByText("No encontramos productos", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Quitar filtros" })).toBeVisible();

    // 50 EUR = 5000 incluye los 10 productos (49,90) y el campo refleja el valor al recargar.
    await page.goto(`${base}/catalogo?maxPrice=5000`);
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(aside.getByRole("textbox", { name: /Precio máximo/ })).toHaveValue("50");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp("maxPrice=5000"),
    );

    // Al perder el foco (blur) aplica solo si el valor difiere del aplicado.
    await page.goto(`${base}/catalogo`);
    const blurPrice = aside.getByRole("textbox", { name: /Precio máximo/ });
    await blurPrice.fill("50");
    await blurPrice.blur();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("maxPrice"))
      .toBe("5000");

    // Vaciar el campo y salir aplica (quita maxPrice de la URL).
    await page.goto(`${base}/catalogo?maxPrice=5000`);
    const clearPrice = aside.getByRole("textbox", { name: /Precio máximo/ });
    await clearPrice.fill("");
    await clearPrice.blur();
    await expect
      .poll(() => new URL(page.url()).searchParams.has("maxPrice"))
      .toBe(false);

    // maxPrice corrupto en la URL se descarta en el frontend: 200 y sin filtro de precio.
    const corrupt = await page.goto(`${base}/catalogo?maxPrice=abc`);
    expect(corrupt?.status()).toBe(200);
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(aside.getByRole("textbox", { name: /Precio máximo/ })).toHaveValue("");
  });

  await test.step("búsqueda global y estados vacíos", async () => {
    await page.goto(`${base}/catalogo`);
    const search = page.locator('form[role="search"][action="/catalogo"] input[name="q"]');
    await search.fill("Producto E2E 10");
    await search.press("Enter");
    await expect
      .poll(() => new URL(page.url()).searchParams.get("q"))
      .toBe("Producto E2E 10");
    await expect(page.getByText("1 producto", { exact: true })).toBeVisible();
    await expect(page.locator('a[href="/producto/producto-e2e-10"]')).toBeVisible();
    await expect(page.locator('a[href="/producto/producto-e2e-1"]')).toHaveCount(0);

    const missing = await page.goto(`${base}/catalogo?q=zzzz`);
    expect(missing?.status()).toBe(200);
    await expect(page.getByText("No encontramos productos", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Quitar filtros" })).toBeVisible();

    const badCategory = await page.goto(`${base}/catalogo?category=no-existe`);
    expect(badCategory?.status()).toBe(200);
    await expect(page.getByText("Esa categoría no existe", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver todos los productos" })).toBeVisible();

    await page.goto(`${base}/catalogo?category=${CATEGORY_SLUG}`);
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();

    // Buscar con el buscador global conserva maxPrice junto a q.
    await page.goto(`${base}/catalogo?maxPrice=5000`);
    const searchWithPrice = page.locator(
      'form[role="search"][action="/catalogo"] input[name="q"]',
    );
    await searchWithPrice.fill("Producto E2E 1");
    await searchWithPrice.press("Enter");
    await expect
      .poll(() => new URL(page.url()).searchParams.get("q"))
      .toBe("Producto E2E 1");
    const searchedUrl = new URL(page.url());
    expect(searchedUrl.searchParams.get("maxPrice")).toBe("5000");
    expect(searchedUrl.searchParams.get("q")).toBe("Producto E2E 1");
  });

  await test.step("ficha de producto con precio en la moneda de la tienda y WhatsApp", async () => {
    const response = await page.goto(`${base}/producto/producto-e2e-1`);
    expect(response?.status()).toBe(200);

    await expect(page.getByRole("heading", { name: "Producto E2E 1", level: 1, exact: true })).toBeVisible();
    await expect(page.getByText(/COP/).first()).toBeVisible();

    const gallery = page.locator('img[src*="/media/stores/"]');
    expect(await gallery.count()).toBeGreaterThan(0);

    const whatsapp = page.getByRole("link", { name: "Pedir por WhatsApp" });
    await expect(whatsapp).toBeVisible();
    const href = (await whatsapp.getAttribute("href")) ?? "";
    expect(href.startsWith("https://wa.me/584141234567?text=")).toBe(true);
    const decoded = decodeURIComponent(href);
    expect(decoded).toContain("Producto E2E 1");
    expect(decoded).toContain(store.storeName);

    // #28 caso negativo: `/producto` conserva su scroll normal (el bloqueo es
    // solo de la home `/`).
    const productScroll = await page.evaluate(() => {
      const filler = document.createElement("div");
      filler.style.height = `${window.innerHeight * 2}px`;
      document.body.appendChild(filler);
      window.scrollTo(0, 300);
      const result = {
        innerHeight: window.innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
        bodyOverflowY: getComputedStyle(document.body).overflowY,
        scrollY: window.scrollY,
      };
      filler.remove();
      window.scrollTo(0, 0);
      return result;
    });
    expect(productScroll.scrollHeight).toBeGreaterThan(productScroll.innerHeight);
    expect(productScroll.bodyOverflowY).not.toBe("hidden");
    expect(productScroll.scrollY).toBeGreaterThan(0);
  });

  await test.step("modo oscuro por cookie (SSR, sin parpadeo)", async () => {
    await page.goto(`${base}/catalogo`);
    await expect(page.locator("html")).toHaveAttribute("data-color-mode", "light");

    await page.getByRole("button", { name: "Activar modo oscuro" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-color-mode", "dark");
    const darkTokens = await page.locator("style[data-theme-tokens]").textContent();
    expect(darkTokens).toContain('[data-color-mode="dark"]');
    expect(darkTokens).toContain("--color-bg");
    expect(darkTokens).toContain("--bg-home: linear-gradient(");

    await page.getByRole("button", { name: "Activar modo claro" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-color-mode", "light");
  });

  await test.step("SEO: sitemap con / y /catalogo (sin /productos) y robots", async () => {
    await page.goto(`${base}/sitemap.xml`);
    const sitemap = await page.locator("body").innerText();
    expect(sitemap).toContain(`${base}/<`);
    expect(sitemap).toContain(`${base}/catalogo<`);
    expect(sitemap).toContain(`/catalogo?category=${CATEGORY_SLUG}`);
    expect(sitemap).toContain("producto-e2e-1");
    expect(sitemap).not.toContain("/productos");

    const robots = await page.goto(`${base}/robots.txt`);
    expect(robots?.status()).toBe(200);
    const robotsBody = await page.locator("body").innerText();
    // En local la tienda lleva `Disallow: /`; en producción publica el sitemap.
    expect(robotsBody).toContain("User-agent: *");
    expect(robotsBody).toContain("Disallow: /");
  });
});

test("catálogo: el trigger de Ordenar cierra al pulsarlo abierto (toggle), con foco, reapertura y teclado intactos", async ({
  page,
}) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${base}/catalogo?category=${CATEGORY_SLUG}&q=producto`);

  const trigger = page.locator("#catalog-sort");
  const listbox = page.getByRole("listbox");
  const sortParam = () => new URL(page.url()).searchParams.get("sort");

  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toHaveAttribute("data-state", "closed");

  await test.step("mouse: pulsar de nuevo el trigger abierto lo cierra sin reabrir ni navegar", async () => {
    await trigger.click();
    await expect(listbox).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(trigger).toHaveAttribute("data-state", "open");

    await trigger.click();
    await expect(listbox).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toHaveAttribute("data-state", "closed");
    await expect(trigger).toBeFocused();
    expect(sortParam()).toBeNull();

    // Reabrir funciona tras el toggle.
    await trigger.click();
    await expect(listbox).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  await test.step("touch/pen: pointerdown cierra y el click del mismo gesto no reabre", async () => {
    const dispatchPointerTap = (pointerType: "touch" | "pen", pointerId: number) =>
      trigger.evaluate(
        (element, payload) => {
          const target = element as HTMLElement;
          const init = {
            bubbles: true,
            cancelable: true,
            button: 0,
            pointerId: payload.pointerId,
            pointerType: payload.pointerType,
            isPrimary: true,
          };
          target.dispatchEvent(new PointerEvent("pointerdown", init));
          target.dispatchEvent(new PointerEvent("pointerup", init));
          target.dispatchEvent(
            new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, detail: 1 }),
          );
        },
        { pointerType, pointerId },
      );

    // Cerrar el Select abierto con un tap touch completo (pointerdown → pointerup → click).
    await dispatchPointerTap("touch", 11);
    await expect(listbox).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    // Abrir con pen (Radix abre en el click) y cerrar con el tap siguiente.
    await dispatchPointerTap("pen", 12);
    await expect(listbox).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    await dispatchPointerTap("pen", 13);
    await expect(listbox).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  await test.step("teclado: Enter/flechas abren, Escape cierra y devuelve el foco, seleccionar sigue funcionando", async () => {
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(listbox).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await expect(listbox).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    await page.keyboard.press("ArrowDown");
    await expect(listbox).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(listbox).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(listbox).toBeVisible();
    await page.getByRole("option", { name: "Mayor precio" }).click();
    await expect(listbox).toHaveCount(0);
    await expect.poll(sortParam).toBe("price-desc");
  });

  await test.step("click fuera sigue cerrando el Select", async () => {
    await trigger.click();
    await expect(listbox).toBeVisible();
    await page.getByRole("heading", { level: 1 }).click();
    await expect(listbox).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

test("catálogo: filtros conservan el scroll sin recargar ni llamar al API", async ({ page }) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${base}/catalogo`);
  await expect(page.getByText("10 productos", { exact: true })).toBeVisible();

  const apiRequests: string[] = [];
  const documentRequests: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.startsWith("http://127.0.0.1:9797") && !url.includes("/media/")) {
      apiRequests.push(url);
    }
    if (request.resourceType() === "document") documentRequests.push(url);
  });

  await page.evaluate(() => {
    (window as unknown as { __spaMarker?: string }).__spaMarker = "vivo";
    window.scrollTo(0, 420);
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);

  const expectSpaAndScroll = async () => {
    expect(
      await page.evaluate(() => (window as unknown as { __spaMarker?: string }).__spaMarker),
    ).toBe("vivo");
    expect(documentRequests, "sin recarga de documento").toEqual([]);
    expect(apiRequests, "el navegador no llama al API").toEqual([]);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  };

  const aside = page.locator('aside[aria-label="Filtros de producto"]');

  await test.step("categoría en el sidebar", async () => {
    await aside.getByRole("link", { name: "Sandalias", exact: true }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("category"))
      .toBe(CATEGORY_SLUG);
    await expectSpaAndScroll();
  });

  await test.step("precio máximo desde el sidebar", async () => {
    const price = aside.getByRole("textbox", { name: /Precio máximo/ });
    await price.fill("50");
    await price.press("Enter");
    await expect
      .poll(() => new URL(page.url()).searchParams.get("maxPrice"))
      .toBe("5000");
    await expectSpaAndScroll();
  });

  await test.step("orden desde el selector (sin desplazar antes de cambiar)", async () => {
    await page.evaluate(() => {
      const trigger = document.querySelector('[role="combobox"]');
      (trigger as HTMLElement | null)?.focus({ preventScroll: true });
    });
    await page.keyboard.press("Enter");
    await page.getByRole("option", { name: "Mayor precio" }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("sort"))
      .toBe("price-desc");
    await expectSpaAndScroll();
  });

  await test.step("búsqueda desde la cabecera", async () => {
    const search = page.locator('form[role="search"][action="/catalogo"] input[name="q"]');
    await search.fill("Producto E2E");
    await search.press("Enter");
    await expect
      .poll(() => new URL(page.url()).searchParams.get("q"))
      .toBe("Producto E2E");
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expectSpaAndScroll();
  });

  await test.step("Limpiar filtros desde el sidebar", async () => {
    await aside.getByRole("link", { name: "Limpiar" }).click();
    await expect(page).toHaveURL(/\/catalogo$/);
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expectSpaAndScroll();
  });
});

test("buscador del storefront: X para limpiar conserva filtros, enfoca y no navega en /producto", async ({
  page,
}) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 1280, height: 800 });

  const search = page.locator('form[role="search"][action="/catalogo"] input[name="q"]');
  const clear = page.getByRole("button", { name: "Limpiar búsqueda" });

  await test.step("sin texto no hay X", async () => {
    await page.goto(`${base}/catalogo?category=${CATEGORY_SLUG}&maxPrice=5000&sort=price-desc`);
    await expect(search).toHaveValue("");
    await expect(clear).toHaveCount(0);
  });

  await test.step("con ?q= muestra la X; limpiar quita q/page, conserva filtros y enfoca", async () => {
    await page.goto(
      `${base}/catalogo?category=${CATEGORY_SLUG}&maxPrice=5000&sort=price-desc&q=Producto%20E2E&page=2`,
    );
    await expect(search).toHaveValue("Producto E2E");
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await expect(clear).toHaveCount(0);
    await expect
      .poll(() => {
        const url = new URL(page.url());
        return {
          q: url.searchParams.get("q"),
          page: url.searchParams.get("page"),
          category: url.searchParams.get("category"),
          maxPrice: url.searchParams.get("maxPrice"),
          sort: url.searchParams.get("sort"),
        };
      })
      .toEqual({
        q: null,
        page: null,
        category: CATEGORY_SLUG,
        maxPrice: "5000",
        sort: "price-desc",
      });
  });

  await test.step("teclear muestra la X y Enter sigue enviando GET a /catalogo", async () => {
    await expect(clear).toHaveCount(0);
    await search.fill("Producto E2E");
    await expect(clear).toBeVisible();
    await search.press("Enter");
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("Producto E2E");
    await expect(clear).toBeVisible();
  });

  await test.step("en /producto limpia y enfoca sin navegar; Enter envía a /catalogo", async () => {
    await page.goto(`${base}/producto/producto-e2e-1`);
    const productoUrl = page.url();
    await search.fill("Producto E2E");
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    expect(page.url()).toBe(productoUrl);
    await expect(clear).toHaveCount(0);

    await search.fill("Producto E2E");
    await search.press("Enter");
    await expect.poll(() => new URL(page.url()).pathname).toBe("/catalogo");
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("Producto E2E");
  });
});

test("catálogo: URL compartida, recarga directa y quitar filtros conservan scroll normal", async ({
  page,
}) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 1280, height: 800 });

  const direct = await page.goto(`${base}/catalogo?category=${CATEGORY_SLUG}&maxPrice=5000`);
  expect(direct?.status()).toBe(200);
  await expect(page.getByText("10 productos", { exact: true })).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 350));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(250);

  const aside = page.locator('aside[aria-label="Filtros de producto"]');
  await aside.getByRole("link", { name: "Todos" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has("category")).toBe(false);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(250);

  await page.reload();
  await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);

  // Empty state con poca altura de ventana: "Quitar filtros" mantiene la posición.
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto(`${base}/catalogo?q=zzzz`);
  await expect(page.getByRole("link", { name: "Quitar filtros" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const beforeClear = await page.evaluate(() => window.scrollY);
  expect(beforeClear, "el empty state debe poder desplazarse").toBeGreaterThan(0);
  await page.getByRole("link", { name: "Quitar filtros" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has("q")).toBe(false);
  await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test("catálogo: chips móviles y modal conservan el scroll", async ({ page }) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/catalogo`);
  await expect(page.getByText("10 productos", { exact: true })).toBeVisible();

  const trigger = page.getByRole("button", { name: "Filtros", exact: true });
  const dialog = page.getByRole("dialog", { name: "Filtros" });

  // El modal atrapa el foco y bloquea el scroll de fondo: se desplaza antes de
  // abrirlo y se abre con clic programático para no forzar scroll del trigger.
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await trigger.evaluate((el) => (el as HTMLElement).click());
  await waitForModalSettled(dialog);
  await dialog.getByText("Sandalias", { exact: true }).click();
  await dialog.getByRole("button", { name: "Aplicar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("category")).toBe(CATEGORY_SLUG);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);

  // Chip de categoría (clic programático para no desplazar antes de medir).
  await page
    .getByRole("navigation", { name: "Categorías" })
    .getByRole("link", { name: "Todos" })
    .evaluate((link) => (link as HTMLElement).click());
  await expect.poll(() => new URL(page.url()).searchParams.has("category")).toBe(false);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
});

test("Precio máximo: error accesible con maxPrice válido previo sin navegar ni tocar la grilla", async ({
  page,
}) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${base}/catalogo?maxPrice=4200`);
  const aside = page.locator('aside[aria-label="Filtros de producto"]');
  const price = aside.getByRole("textbox", { name: /Precio máximo/ });
  await expect(price).toHaveValue("42");
  await expect(page.getByText("No encontramos productos", { exact: true })).toBeVisible();

  const urlBefore = page.url();
  const mainBefore = await page.locator("main").innerText();

  await price.fill("10.999");
  await price.press("Enter");

  const alert = aside.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("entre 0 y 1 000 000");
  await expect(alert).toContainText("2 decimales");
  await expect(price).toHaveAttribute("aria-invalid", "true");
  await expect(price).toHaveAttribute("aria-describedby", "filtro-precio-maximo-error");
  await expect(page.locator("#filtro-precio-maximo-error")).toHaveCount(1);
  expect(page.url()).toBe(urlBefore);
  await expect(page.getByText("No encontramos productos", { exact: true })).toBeVisible();
  expect(await page.locator("main").innerText()).toBe(mainBefore);
});

test("Precio máximo: el error se limpia al navegar por categoría o búsqueda", async ({ page }) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${base}/catalogo`);
  const aside = page.locator('aside[aria-label="Filtros de producto"]');
  const price = aside.getByRole("textbox", { name: /Precio máximo/ });

  await price.fill("1000000000");
  await price.press("Enter");
  await expect(aside.getByRole("alert")).toBeVisible();
  await expect(price).toHaveAttribute("aria-invalid", "true");

  await aside.getByRole("link", { name: "Sandalias", exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("category")).toBe(CATEGORY_SLUG);
  await expect(aside.getByRole("alert")).toHaveCount(0);
  await expect(price).not.toHaveAttribute("aria-invalid", "true");

  await price.fill("1000000000");
  await price.press("Enter");
  await expect(aside.getByRole("alert")).toBeVisible();

  const search = page.locator('form[role="search"][action="/catalogo"] input[name="q"]');
  await search.fill("Producto E2E");
  await search.press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("Producto E2E");
  await expect(aside.getByRole("alert")).toHaveCount(0);
  await expect(price).not.toHaveAttribute("aria-invalid", "true");

  // Modal móvil: un cambio de URL del catálogo con el error visible lo limpia.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/catalogo`);
  const trigger = page.getByRole("button", { name: "Filtros", exact: true });
  const dialog = page.getByRole("dialog", { name: "Filtros" });
  await trigger.click();
  await waitForModalSettled(dialog);
  const mobilePrice = dialog.getByRole("textbox", { name: /Precio máximo/ });
  await mobilePrice.fill("1000000000");
  await dialog.getByRole("button", { name: "Aplicar" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(mobilePrice).toHaveAttribute("aria-invalid", "true");

  await page.locator('form[role="search"] input[name="q"]').evaluate((input) => {
    (input as HTMLInputElement).value = "Producto E2E";
  });
  await page.locator('form[role="search"]').evaluate((form) => {
    (form as HTMLFormElement).requestSubmit();
  });
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("Producto E2E");
  if ((await dialog.count()) > 0) {
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await expect(mobilePrice).not.toHaveAttribute("aria-invalid", "true");
  } else {
    await trigger.click();
    await expect(dialog.getByRole("alert")).toHaveCount(0);
  }
});

test("Precio máximo: blur válido navega y conserva maxPrice al buscar, ordenar y cambiar de página", async ({
  page,
}) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 1280, height: 800 });

  const maxPriceParam = () => new URL(page.url()).searchParams.get("maxPrice");
  const searchInput = () =>
    page.locator('form[role="search"][action="/catalogo"] input[name="q"]');

  await test.step("teclear 50 y clicar el buscador aplica maxPrice; Enter conserva ambos", async () => {
    await page.goto(`${base}/catalogo`);
    const aside = page.locator('aside[aria-label="Filtros de producto"]');
    await aside.getByRole("textbox", { name: /Precio máximo/ }).fill("50");
    await searchInput().click();
    await expect.poll(maxPriceParam).toBe("5000");

    const search = searchInput();
    await search.fill("Producto E2E");
    await search.press("Enter");
    await expect
      .poll(() => new URL(page.url()).searchParams.get("q"))
      .toBe("Producto E2E");
    const url = new URL(page.url());
    expect(url.searchParams.get("maxPrice")).toBe("5000");
    expect(url.searchParams.get("q")).toBe("Producto E2E");
  });

  await test.step("teclear 50 y clicar un chip conserva el maxPrice pendiente", async () => {
    await page.goto(`${base}/catalogo`);
    const aside = page.locator('aside[aria-label="Filtros de producto"]');
    await aside.getByRole("textbox", { name: /Precio máximo/ }).fill("50");
    await aside.getByRole("link", { name: "Sandalias", exact: true }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("category"))
      .toBe(CATEGORY_SLUG);
    const url = new URL(page.url());
    expect(url.searchParams.get("category")).toBe(CATEGORY_SLUG);
    expect(url.searchParams.get("maxPrice")).toBe("5000");
  });

  await test.step("teclear 50 y Tab aplica en blur; cambiar Ordenar conserva maxPrice", async () => {
    await page.goto(`${base}/catalogo`);
    const aside = page.locator('aside[aria-label="Filtros de producto"]');
    await aside.getByRole("textbox", { name: /Precio máximo/ }).fill("50");
    await page.keyboard.press("Tab");
    await expect.poll(maxPriceParam).toBe("5000");

    const sort = page.getByRole("combobox", { name: /Ordenar/ });
    await sort.click();
    await expect.poll(maxPriceParam).toBe("5000");
    const option = page.getByRole("option", { name: "Mayor precio" });
    if (!(await option.isVisible())) {
      await sort.click();
    }
    await expect(option).toBeVisible();
    await option.click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("sort"))
      .toBe("price-desc");
    const url = new URL(page.url());
    expect(url.searchParams.get("maxPrice")).toBe("5000");
    expect(url.searchParams.get("sort")).toBe("price-desc");
  });

  await test.step("cambiar de página conserva maxPrice", async () => {
    // El fixture tiene 10 productos (<24 por página): se usa la página fuera de
    // rango y su enlace a la primera página, que conserva la query del catálogo.
    await page.goto(`${base}/catalogo?maxPrice=5000&page=2`);
    await expect(
      page.getByText("Esta página del catálogo está vacía", { exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Ir a la primera página" }).click();
    await expect.poll(() => new URL(page.url()).searchParams.has("page")).toBe(false);
    expect(maxPriceParam()).toBe("5000");
  });
});

test("móvil 390: modal de filtros (bottom sheet 90dvh) con borrador, Limpiar/Cancelar/Aplicar y badge", async ({
  page,
}) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/catalogo`);

  const trigger = page.getByRole("button", { name: "Filtros", exact: true });
  const dialog = page.getByRole("dialog", { name: "Filtros" });

  await expect(page.locator('aside[aria-label="Filtros de producto"]')).toBeHidden();
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
  await expect(page.locator("#catalog-sort")).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Categorías" })).toBeVisible();

  await test.step("abrir, foco dentro, bottom sheet 90dvh, aplicar categoría y badge", async () => {
    await trigger.click();
    await expect(
      page.locator('button[aria-haspopup="dialog"]', { hasText: "Filtros" }),
    ).toHaveAttribute("aria-expanded", "true");
    await waitForModalSettled(dialog);
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(dialog.getByRole("heading", { name: "Filtros" })).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: "Ordenar" })).toBeVisible();
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);

    const box = await dialog.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(Math.abs(box!.width - viewport!.width), "ancho completo").toBeLessThanOrEqual(1);
    expect(
      Math.abs(box!.y + box!.height - viewport!.height),
      "anclado abajo",
    ).toBeLessThanOrEqual(1);
    expect(Math.abs(box!.height - viewport!.height * 0.9), "altura 90dvh").toBeLessThanOrEqual(2);

    await dialog.getByText("Sandalias", { exact: true }).click();
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/catalogo\\?category=${CATEGORY_SLUG}`));
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveText("1");
  });

  await test.step("recargar conserva la selección aplicada; Limpiar solo vacía el borrador", async () => {
    await page.reload();
    await trigger.click();
    await waitForModalSettled(dialog);
    await expect(dialog.getByRole("radio", { name: "Sandalias" })).toBeChecked();

    await dialog.getByRole("button", { name: "Limpiar" }).click();
    await expect(dialog.getByRole("radio", { name: "Sandalias" })).not.toBeChecked();
    await expect(page).toHaveURL(new RegExp(`/catalogo\\?category=${CATEGORY_SLUG}`));

    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/catalogo$/);
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveCount(0);
  });

  await test.step("Cancelar descarta el borrador; Escape cierra y devuelve el foco", async () => {
    await trigger.click();
    await waitForModalSettled(dialog);
    await dialog.getByText("Sandalias", { exact: true }).click();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/catalogo$/);
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveCount(0);

    await trigger.click();
    await waitForModalSettled(dialog);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  await test.step("Precio máximo en el modal: borrador, Aplicar, badge y Limpiar", async () => {
    await trigger.click();
    await waitForModalSettled(dialog);
    const price = dialog.getByRole("textbox", { name: /Precio máximo/ });
    await expect(price).toBeVisible();
    await expect(price).toHaveAttribute("type", "text");
    await expect(price).toHaveAttribute("inputmode", "decimal");

    // Valor inválido: error accesible en el modal, no navega ni cierra.
    await price.fill("-5");
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(price).toHaveAttribute("aria-invalid", "true");
    await expect(dialog).toBeVisible();

    await price.fill("abc");
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(dialog).toBeVisible();

    await price.fill("50");
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("maxPrice"))
      .toBe("5000");
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveText("1");

    // Al reabrir muestra el valor aplicado; con categoría el badge cuenta 2.
    await page.reload();
    await trigger.click();
    await waitForModalSettled(dialog);
    await expect(dialog.getByRole("textbox", { name: /Precio máximo/ })).toHaveValue("50");
    await dialog.getByText("Sandalias", { exact: true }).click();
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("category"))
      .toBe(CATEGORY_SLUG);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("maxPrice"))
      .toBe("5000");
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveText("2");

    // Limpiar vacía el borrador sin cambiar la URL; Aplicar quita ambos filtros.
    await trigger.click();
    await waitForModalSettled(dialog);
    await dialog.getByRole("button", { name: "Limpiar" }).click();
    await expect(dialog.getByRole("textbox", { name: /Precio máximo/ })).toHaveValue("");
    await expect(page).toHaveURL(/maxPrice=5000/);
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => new URL(page.url()).searchParams.has("maxPrice"))
      .toBe(false);
    await expect
      .poll(() => new URL(page.url()).searchParams.has("category"))
      .toBe(false);
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveCount(0);
  });

  await test.step("drag-to-close: snap-back por debajo del umbral (~120px) y cierre al superarlo", async () => {
    await trigger.click();
    await waitForModalSettled(dialog);
    const handle = dialog.locator("[data-responsive-modal-handle]");
    const initial = await dialog.boundingBox();
    expect(initial).not.toBeNull();
    const initialY = initial!.y;

    const startDrag = async (deltaY: number, from: Locator = handle) => {
      const targetBox = await from.boundingBox();
      expect(targetBox).not.toBeNull();
      const cx = targetBox!.x + targetBox!.width / 2;
      const cy = targetBox!.y + targetBox!.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx, cy + deltaY, { steps: 5 });
    };

    await startDrag(40);
    await expect
      .poll(async () => (await dialog.boundingBox())?.y ?? -1)
      .toBeGreaterThan(initialY + 20);
    await page.mouse.up();
    await expect
      .poll(async () => Math.round((await dialog.boundingBox())?.y ?? -999))
      .toBe(Math.round(initialY));
    await expect(dialog).toBeVisible();

    await startDrag(140);
    await expect
      .poll(async () => (await dialog.boundingBox())?.y ?? -1)
      .toBeGreaterThan(initialY + 100);
    await page.mouse.up();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/catalogo$/);
  });

  await test.step("drag desde el header cierra; el botón X no inicia drag", async () => {
    const openAndMeasure = async () => {
      await trigger.click();
      await waitForModalSettled(dialog);
      const box = await dialog.boundingBox();
      expect(box).not.toBeNull();
      return box!.y;
    };
    const dragFrom = async (from: Locator, deltaY: number) => {
      const targetBox = await from.boundingBox();
      expect(targetBox).not.toBeNull();
      const cx = targetBox!.x + targetBox!.width / 2;
      const cy = targetBox!.y + targetBox!.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx, cy + deltaY, { steps: 5 });
    };

    // Arrastrar desde el título del header (zona superior) cierra el modal.
    const headerY = await openAndMeasure();
    await dragFrom(dialog.getByRole("heading", { name: "Filtros" }), 140);
    await expect
      .poll(async () => (await dialog.boundingBox())?.y ?? -1)
      .toBeGreaterThan(headerY + 100);
    await page.mouse.up();
    await expect(dialog).toHaveCount(0);

    // Pulsar el botón X no inicia drag ni cierra el modal por arrastre.
    const closeY = await openAndMeasure();
    const closeButton = dialog.getByRole("button", { name: "Cerrar" });
    await dragFrom(closeButton, 140);
    await expect
      .poll(async () => Math.round((await dialog.boundingBox())?.y ?? -999))
      .toBe(Math.round(closeY));
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    await closeButton.click();
    await expect(dialog).toHaveCount(0);
  });

  await test.step("reduced motion: el modal abre sin animación y cierra sin transición", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await trigger.click();
    await waitForModalSettled(dialog);
    const styles = await dialog.evaluate((el) => {
      const computed = getComputedStyle(el);
      return {
        animationName: computed.animationName,
        transitionProperty: computed.transitionProperty,
      };
    });
    expect(styles.animationName).toBe("none");
    expect(styles.transitionProperty).toBe("none");
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });
});

test("móvil 390: Ordenar vive en el modal, se aplica con Aplicar, se descarta con Cancelar y Limpiar no lo cambia", async ({
  page,
}) => {
  const base = storefrontUrl(store.slug);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/catalogo`);

  await expect(page.locator("#catalog-sort")).toBeHidden();
  const trigger = page.getByRole("button", { name: "Filtros", exact: true });
  const dialog = page.getByRole("dialog", { name: "Filtros" });

  await trigger.click();
  await waitForModalSettled(dialog);
  const sort = dialog.locator("#mobile-filter-sort");
  await expect(sort).toBeVisible();
  await expect(sort).toHaveAttribute("aria-expanded", "false");

  await test.step("toggle en el modal: cerrar el Select no cierra el diálogo", async () => {
    await sort.click();
    await expect(page.getByRole("listbox")).toBeVisible();
    await expect(sort).toHaveAttribute("aria-expanded", "true");
    await expect(sort).toHaveAttribute("data-state", "open");

    await sort.click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(sort).toHaveAttribute("aria-expanded", "false");
    await expect(sort).toHaveAttribute("data-state", "closed");
    await expect(sort).toBeFocused();
    await expect(dialog).toBeVisible();
    await expect(sort).toContainText("Por defecto");
  });

  await sort.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.getByRole("option", { name: "Mayor precio" }).click();

  // Limpiar no cambia el orden del borrador.
  await dialog.getByRole("button", { name: "Limpiar" }).click();
  await expect(dialog.getByRole("combobox", { name: "Ordenar" })).toContainText("Mayor precio");

  await dialog.getByRole("button", { name: "Aplicar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("sort")).toBe("price-desc");

  // Cancelar descarta el cambio de orden sin tocar la URL.
  await trigger.click();
  await waitForModalSettled(dialog);
  const sortAgain = dialog.getByRole("combobox", { name: "Ordenar" });
  await expect(sortAgain).toContainText("Mayor precio");
  await sortAgain.click();
  await page.getByRole("option", { name: "Menor precio" }).click();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("sort")).toBe("price-desc");
});

test("slug inexistente, reservado o producto inexistente devuelven 404 controlado", async ({
  page,
}) => {
  const unknown = await page.goto(storefrontUrl("no-existe-e2e"));
  expect(unknown?.status()).toBe(404);
  await expect(page.getByText(/no encontramos|no existe|404/i).first()).toBeVisible();

  for (const reserved of ["admin", "console", "tucatalogo", "api"]) {
    const response = await page.goto(storefrontUrl(reserved));
    expect(response?.status(), `slug reservado ${reserved}`).toBe(404);
  }

  const missingProduct = await page.goto(`${storefrontUrl(store.slug)}/producto/no-existe`);
  expect(missingProduct?.status()).toBe(404);

  // El formulario de registro responde con un motivo tipado, nunca 500.
  const slugCheck = await page.goto(`${COMMERCIAL_URL}/registro/slug-check?slug=admin`);
  expect(slugCheck?.status()).toBe(200);
  const payload = JSON.parse(await page.locator("body").innerText());
  expect(payload.available).toBe(false);
  expect(payload.reason).toBeTruthy();
});

test("la tienda de referencia qa-store sigue intacta y accesible", async ({ page }) => {
  const base = storefrontUrl(QA_STORE.slug);
  const response = await page.goto(base);
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: QA_STORE.storeName, level: 1 }),
  ).toBeVisible();
  // `/` es la home linktree sin chrome del storefront (#17); el catálogo vive en `/catalogo`.
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.locator("footer")).toHaveCount(0);
  await expect(page.getByRole("main")).toHaveCount(1);

  const catalog = await page.goto(`${base}/catalogo`);
  expect(catalog?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Catálogo", exact: true })).toBeVisible();
});
