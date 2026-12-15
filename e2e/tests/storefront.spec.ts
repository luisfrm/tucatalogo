import { test, expect } from "@playwright/test";

import { COMMERCIAL_URL, QA_STORE, storefrontUrl } from "../lib/config";
import { readState } from "../lib/state";

/**
 * Storefront público (PLAN §15.1, layout vitrina #7):
 * catálogo en `/catalogo` (sidebar en escritorio, popover en móvil), Ficha con
 * precio/WhatsApp, modo oscuro por cookie, SEO y 404 idéntico para slug
 * inexistente, reservado o suspendido.
 */
const state = readState();
const store = state.disposable;
const CATEGORY_SLUG = store.categorySlug ?? "sandalias";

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
    await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Inicio" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Catálogo" })).toBeVisible();
    await expect(page.locator('form[role="search"][action="/catalogo"] input[name="q"]')).toBeVisible();

    // Botón de modo con texto visible en español.
    await expect(page.getByRole("button", { name: /modo oscuro/i })).toBeVisible();

    // Fuera de alcance: sin Bolso/Agregar/Envío gratis/Instagram/newsletter/chatbot.
    await expect(page.getByText("Bolso")).toHaveCount(0);
    await expect(page.getByText("Agregar")).toHaveCount(0);
    await expect(page.getByText(/Envío gratis/i)).toHaveCount(0);
    await expect(page.getByText(/Instagram/i)).toHaveCount(0);
    await expect(page.getByText(/newsletter/i)).toHaveCount(0);
    await expect(page.getByText(/Chatbot/i)).toHaveCount(0);

    await expect(page.locator("footer").getByRole("link", { name: "Inicio" })).toBeVisible();
    await expect(page.locator("footer").getByRole("link", { name: "Catálogo" })).toBeVisible();
    await expect(page.locator("footer")).toContainText(`© ${new Date().getFullYear()}`);
  });

  await test.step("escritorio 1280: sidebar de filtros, contador, orden y grilla de productos", async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${base}/catalogo`);

    const aside = page.locator('aside[aria-label="Filtros de producto"]');
    await expect(aside).toBeVisible();
    await expect(aside.getByRole("heading", { name: "Categoría" })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Todas" })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Sandalias (10)" })).toBeVisible();
    await expect(aside.getByRole("link", { name: "Limpiar" })).toHaveAttribute("href", "/catalogo");

    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: /Ordenar/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Filtros", exact: true })).toBeHidden();

    expect(await page.locator('a[href^="/producto/"]').count()).toBe(10);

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
    const price = aside.getByRole("spinbutton", { name: /Precio máximo/ });
    await expect(price).toBeVisible();
    await expect(price).toHaveAttribute("type", "number");
    await expect(price).toHaveAttribute("min", "0");
    await expect(price).toHaveAttribute("max", "1000000");
    await expect(price).toHaveAttribute("step", "0.01");
    await expect(price).toHaveAttribute("inputmode", "decimal");

    // Valor inválido: error accesible junto al input, no navega ni borra el filtro.
    await price.fill("-5");
    await aside.getByRole("button", { name: "Aplicar" }).click();
    await expect(aside.getByRole("alert")).toBeVisible();
    await expect(price).toHaveAttribute("aria-invalid", "true");
    await expect(page).toHaveURL(/\/catalogo$/);

    // 49 EUR = 4900 (unidad mínima) queda por debajo de los productos de 49,90.
    await price.fill("49");
    await aside.getByRole("button", { name: "Aplicar" }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("maxPrice"))
      .toBe("4900");
    await expect(page.getByText("No encontramos productos", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Quitar filtros" })).toBeVisible();

    // 50 EUR = 5000 incluye los 10 productos (49,90) y el campo refleja el valor al recargar.
    await page.goto(`${base}/catalogo?maxPrice=5000`);
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(aside.getByRole("spinbutton", { name: /Precio máximo/ })).toHaveValue("50");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp("maxPrice=5000"),
    );

    // Vaciar el campo y aplicar quita maxPrice de la URL.
    await aside.getByRole("spinbutton", { name: /Precio máximo/ }).fill("");
    await aside.getByRole("button", { name: "Aplicar" }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.has("maxPrice"))
      .toBe(false);

    // maxPrice corrupto en la URL se descarta en el frontend: 200 y sin filtro de precio.
    const corrupt = await page.goto(`${base}/catalogo?maxPrice=abc`);
    expect(corrupt?.status()).toBe(200);
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(aside.getByRole("spinbutton", { name: /Precio máximo/ })).toHaveValue("");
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

test("móvil 390: popover de filtros con borrador, Limpiar/Cancelar/Aplicar y badge", async ({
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
  await expect(page.getByRole("combobox", { name: /Ordenar/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Categorías" })).toBeVisible();

  await test.step("abrir, foco dentro, aplicar categoría y badge", async () => {
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(dialog).toBeVisible();
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);

    await dialog.getByText("Sandalias (10)", { exact: true }).click();
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/catalogo\\?category=${CATEGORY_SLUG}`));
    await expect(page.getByText("10 productos", { exact: true })).toBeVisible();
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveText("1");
  });

  await test.step("recargar conserva la selección aplicada; Limpiar solo vacía el borrador", async () => {
    await page.reload();
    await trigger.click();
    await expect(dialog.getByRole("radio", { name: "Sandalias (10)" })).toBeChecked();

    await dialog.getByRole("button", { name: "Limpiar" }).click();
    await expect(dialog.getByRole("radio", { name: "Sandalias (10)" })).not.toBeChecked();
    await expect(page).toHaveURL(new RegExp(`/catalogo\\?category=${CATEGORY_SLUG}`));

    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/catalogo$/);
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveCount(0);
  });

  await test.step("Cancelar descarta el borrador; Escape cierra y devuelve el foco", async () => {
    await trigger.click();
    await dialog.getByText("Sandalias (10)", { exact: true }).click();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/catalogo$/);
    await expect(trigger.locator('span[aria-hidden="true"]')).toHaveCount(0);

    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  await test.step("Precio máximo en el popover: borrador, Aplicar, badge y Limpiar", async () => {
    await trigger.click();
    const price = dialog.getByRole("spinbutton", { name: /Precio máximo/ });
    await expect(price).toBeVisible();
    await expect(price).toHaveAttribute("type", "number");
    await expect(price).toHaveAttribute("min", "0");
    await expect(price).toHaveAttribute("max", "1000000");
    await expect(price).toHaveAttribute("step", "0.01");
    await expect(price).toHaveAttribute("inputmode", "decimal");

    // Valor inválido: error accesible en el popover, no navega ni cierra.
    await price.fill("-5");
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(price).toHaveAttribute("aria-invalid", "true");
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
    await expect(dialog.getByRole("spinbutton", { name: /Precio máximo/ })).toHaveValue("50");
    await dialog.getByText("Sandalias (10)", { exact: true }).click();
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
    await dialog.getByRole("button", { name: "Limpiar" }).click();
    await expect(dialog.getByRole("spinbutton", { name: /Precio máximo/ })).toHaveValue("");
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
  const response = await page.goto(storefrontUrl(QA_STORE.slug));
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: QA_STORE.storeName, level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Catálogo" }).first()).toBeVisible();
});
