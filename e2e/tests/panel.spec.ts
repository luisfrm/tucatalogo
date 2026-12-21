import { test, expect } from "@playwright/test";

import { panelUrl, storefrontUrl } from "../lib/config";
import { loginPanel, logoutPanel, savePanelSession } from "../lib/flows";
import { heroFixtures, productFixture } from "../lib/media";
import { waitForResetUrl } from "../lib/outbox";
import { patchState, readState } from "../lib/state";

/**
 * Panel del dueño (PLAN §15.1 #2, #3, #5, #6 y §15.2):
 * login, categoría, 10 productos con imágenes, hero con 2 slides
 * (escritorio + móvil), tema/moneda/WhatsApp (sin color de tienda), suspensión del owner y
 * recuperación de contraseña.
 *
 * **Sin `mode: "serial"` ni aserciones de axe**: este proyecto es dependencia de
 * `storefront`, `axe` y `console`, así que nada de lo que pase aquí puede
 * saltarse proyectos enteros. Las auditorías de accesibilidad del panel viven en
 * `axe.spec.ts` (proyecto del que nadie depende) y aquí solo queda el flujo.
 */
const PRODUCT_COUNT = 10;

test("publica el catálogo completo desde el panel", async ({ page }) => {
  test.setTimeout(300_000);
  const state = readState();
  const store = state.disposable;
  const base = storefrontUrl(store.slug);

  await test.step("login del dueño", async () => {
    await loginPanel(page, store.slug, store.email, store.password);
    await savePanelSession(page);
    // El chrome del panel muestra solo el nombre de la tienda; la URL pública vive en el dashboard.
    await expect(page.getByRole("link", { name: store.storeName, exact: true })).toBeVisible();
    await expect(page.locator("aside")).not.toContainText(store.slug);
    await expect(page.getByText("Dashboard", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Dirección")).toHaveCount(0);
    await expect(page.getByText(`https://${store.slug}.tucatalogo.live`, { exact: true })).toBeVisible();
  });

  await test.step("crea una categoría", async () => {
    await page.goto(panelUrl(store.slug, "categorias"));
    await page.locator("#category-name").fill("Sandalias");
    await page.locator("#category-slug").fill("sandalias");
    await page.getByRole("button", { name: "Crear categoría" }).click();
    await expect(page.getByText("Categoría creada.")).toBeVisible();
    await expect(page.locator("#category-name")).toHaveValue("");
    await expect(page.locator("#category-slug")).toHaveValue("");
    // `slugTouched` vuelve a false: el slug se autogenera del nombre otra vez.
    await page.locator("#category-name").fill("Botas");
    await expect(page.locator("#category-slug")).toHaveValue("botas");
    await expect(page.getByRole("listitem").filter({ hasText: "Sandalias" })).toBeVisible();
    patchState({ disposable: { ...store, categorySlug: "sandalias" } });
  });

  await test.step(`crea ${PRODUCT_COUNT} productos con el formulario`, async () => {
    for (let index = 1; index <= PRODUCT_COUNT; index += 1) {
      const name = `Producto E2E ${index}`;
      const slug = `producto-e2e-${index}`;

      await page.goto(panelUrl(store.slug, "productos/nuevo"));
      await page.locator('form input[name="name"]').first().fill(name);
      await page.locator('form input[name="slug"]').first().fill(slug);
      await page.locator('form input[name="price"]').first().fill("49,90");
      const category = page.getByRole("combobox", { name: "Categoría" });
      if (index === 1) {
        // Toggle: pulsar el trigger abierto lo cierra sin perder la selección.
        await category.click();
        const openCategory = page.locator('form [role="combobox"][aria-expanded="true"]');
        await expect(page.getByRole("listbox")).toBeVisible();
        await expect(openCategory).toHaveCount(1);
        await openCategory.click();
        await expect(page.getByRole("listbox")).toHaveCount(0);
        await expect(category).toHaveAttribute("aria-expanded", "false");
        await expect(category).toBeFocused();
      }
      await category.click();
      await page.getByRole("option", { name: "Sandalias" }).click();
      await page
        .locator('form textarea[name="description"]')
        .first()
        .fill(`Descripción de ${name}. Producto creado por el E2E del MVP.`);

      if (index === 1) {
        // Alta con imagen desde el formulario: un solo POST por `.data` crea el
        // producto y sube la imagen. Nunca debe quedar en un falso error.
        const fixture = await productFixture(page, "producto-1");
        await page.locator('form input[type="file"]').first().setInputFiles(fixture);
        await expect(page.getByText(/Elegir imágenes \(1\/8\)/)).toBeVisible();
      }

      await page.getByRole("button", { name: "Crear producto" }).click();

      // El alta no navega: se queda en «Nuevo producto», avisa y limpia todo.
      await expect(page).toHaveURL(/\/panel-admin\/productos\/nuevo(\?|$)/, {
        timeout: 30_000,
      });
      await expect(page.getByText("Producto creado.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Crear producto" })).toBeVisible();
      await expect(page.locator('form input[name="name"]').first()).toHaveValue("");
      await expect(page.locator('form input[name="slug"]').first()).toHaveValue("");
      await expect(page.locator('form input[name="price"]').first()).toHaveValue("");
      await expect(page.locator('form input[name="categoryId"]')).toHaveValue("");
      await expect(page.locator('form input[name="isActive"]')).toHaveValue("true");
      await expect(page.locator('form textarea[name="description"]').first()).toHaveValue("");
      await expect(page.getByText(/Elegir imágenes \(0\/8\)/)).toBeVisible();
      await expect(page.locator('form img[alt^="Vista previa"]')).toHaveCount(0);
      await expect(page.locator('form input[type="file"]').first()).toHaveJSProperty(
        "value",
        "",
      );
      if (index === 1) {
        await expect(page.getByText(/No pudimos crear el producto/)).toHaveCount(0);
      }
    }

    await page.goto(panelUrl(store.slug, "productos"));
    await expect(page.getByText(`${PRODUCT_COUNT} productos`, { exact: false }).first()).toBeVisible();
    const productIds: string[] = [];
    for (let index = 1; index <= PRODUCT_COUNT; index += 1) {
      const row = page.locator("tr", { hasText: `Producto E2E ${index}` }).first();
      const editHref = await row.getByRole("link", { name: "Editar" }).getAttribute("href");
      expect(editHref, `ficha de Producto E2E ${index}`).toMatch(/^\/panel-admin\/productos\/[^/?]+/);
      productIds.push(editHref!.split("/").pop()!.split("?")[0]!);
    }
    expect(productIds).toHaveLength(PRODUCT_COUNT);
    patchState({
      disposable: {
        ...readState().disposable,
        productId: productIds[0],
        productSlug: "producto-e2e-1",
        productIds,
      },
    });
  });

  await test.step("sube imágenes reales (normalizadas a WebP en el navegador)", async () => {
    const first = readState().disposable;
    await page.goto(panelUrl(store.slug, `productos/${first.productId}`));
    await expect(page.getByRole("heading", { name: "Producto E2E 1", level: 1, exact: true })).toBeVisible();
    await expect(page.getByText(/1 de 8 imágenes/).first()).toBeVisible();

    // Dropzone único (#104): sin input de alt ni botón «Subir imagen». Dos
    // archivos a la vez se suben en cola, cada uno con el alt de su posición.
    await expect(page.locator("#product-image-alt")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Subir imagen", exact: true })).toHaveCount(0);
    const fixtures = [
      await productFixture(page, "sandalias-1"),
      await productFixture(page, "sandalias-2"),
    ];
    await page.locator("#product-image-file").setInputFiles(fixtures);
    await expect(page.getByText(/Imagen añadida/)).toBeVisible({
      timeout: 60_000,
    });

    // Producto E2E 1 ya traía 1 imagen del alta; suman 3 tras la cola de dos.
    await expect(page.getByText(/3 de 8 imágenes/).first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#product-image-file")).toHaveValue("");
    for (const position of [1, 2, 3]) {
      await expect(page.locator(`img[alt="Producto E2E 1 ${position}"]`)).toHaveCount(1);
    }
    await expect(page.getByText("Portada", { exact: true })).toHaveCount(1);

    // La X roja pide confirmación explícita: cancelar no borra nada.
    await page.getByRole("button", { name: "Eliminar imagen 3", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByText(/3 de 8 imágenes/).first()).toBeVisible();
    const mediaSrc = await page.locator('img[src*="/media/stores/"]').first().getAttribute("src");
    expect(mediaSrc, "la imagen servida debe salir de MEDIA_BASE_URL").toBeTruthy();

    // La ruta dev-only `/media/*` sirve el objeto real de R2 (WebP).
    const mediaResponse = await page.request.get(mediaSrc!);
    expect(mediaResponse.status()).toBe(200);
    expect(mediaResponse.headers()["content-type"]).toContain("image/webp");

    // Un segundo producto con una imagen para comprobar la grilla pública.
    await page.goto(panelUrl(store.slug, `productos/${first.productIds![1]}`));
    const secondFixture = await productFixture(page, "producto-2");
    await page.locator("#product-image-file").setInputFiles(secondFixture);
    await expect(page.getByText(/Imagen añadida/)).toBeVisible({
      timeout: 60_000,
    });
  });

  await test.step("Ocultar/Mostrar y reordenar en la lista no dejan .data en la URL", async () => {
    await page.goto(panelUrl(store.slug, "productos"));
    const row = page.locator("tr", { hasText: "Producto E2E 2" }).first();

    await row.getByRole("button", { name: "Ocultar", exact: true }).click();
    await expect(page).toHaveURL(/\/panel-admin\/productos(\?|$)/, { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(page.url()).not.toContain("_routes");
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByText("Visibilidad del producto actualizada.")).toBeVisible();
    await expect(row.getByText("Oculto")).toBeVisible();

    await row.getByRole("button", { name: "Mostrar", exact: true }).click();
    await expect(page).toHaveURL(/\/panel-admin\/productos(\?|$)/, { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByText("Visibilidad del producto actualizada.")).toBeVisible();

    await page.getByRole("button", { name: "Subir Producto E2E 2" }).first().click();
    await expect(page).toHaveURL(/\/panel-admin\/productos(\?|$)/, { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByText("Orden de productos actualizado.")).toBeVisible();
  });

  await test.step("editar y cambiar visibilidad en la ficha no dejan .data en la URL", async () => {
    const first = readState().disposable;
    const editPath = `/panel-admin/productos/${first.productId}`;
    await page.goto(panelUrl(store.slug, `productos/${first.productId}`));

    await page
      .locator('textarea[name="description"]')
      .fill("Descripción actualizada en el E2E del MVP.");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page).toHaveURL(new RegExp(`${editPath}(\\?|$)`), { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(page.url()).not.toContain("_routes");
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByText("Producto actualizado.")).toBeVisible();

    await page.getByRole("button", { name: "Ocultar en la tienda" }).click();
    await expect(page).toHaveURL(new RegExp(`${editPath}(\\?|$)`), { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByText("Visibilidad del producto actualizada.")).toBeVisible();

    await page.getByRole("button", { name: "Mostrar en la tienda" }).click();
    await expect(page).toHaveURL(new RegExp(`${editPath}(\\?|$)`), { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByText("Visibilidad del producto actualizada.")).toBeVisible();
  });

  await test.step("borrar un producto redirige a la lista canónica sin .data", async () => {
    await page.goto(panelUrl(store.slug, "productos/nuevo"));
    await page.locator('form input[name="name"]').first().fill("Producto E2E Borrar");
    await page.locator('form input[name="slug"]').first().fill("producto-e2e-borrar");
    await page.locator('form input[name="price"]').first().fill("10,00");
    await page.getByRole("button", { name: "Crear producto" }).click();
    await expect(page).toHaveURL(/\/panel-admin\/productos\/nuevo(\?|$)/, {
      timeout: 30_000,
    });
    await expect(page.getByText("Producto creado.")).toBeVisible();
    expect(page.url()).not.toContain(".data");

    await page.goto(panelUrl(store.slug, "productos"));
    await page
      .locator("tr", { hasText: "Producto E2E Borrar" })
      .first()
      .getByRole("link", { name: "Editar" })
      .click();
    await expect(page).toHaveURL(/\/panel-admin\/productos\/(?!nuevo$)[^/?]+(\?|$)/, {
      timeout: 30_000,
    });
    expect(page.url()).not.toContain(".data");

    await page.getByText("Quiero eliminar este producto", { exact: true }).click();
    await page.getByLabel(/Confirmo que quiero eliminar/).check();
    await page.getByRole("button", { name: "Eliminar producto" }).click();
    await expect(page).toHaveURL(/\/panel-admin\/productos(\?|$)/, { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(page.url()).not.toContain("_routes");
    await expect(page.getByText("Producto eliminado del catálogo.")).toBeVisible();
  });

  await test.step("crea 2 slides de hero (escritorio + móvil)", async () => {
    await page.goto(panelUrl(store.slug, "hero"));
    await expect(page.getByRole("heading", { name: "Hero" })).toBeVisible();

    for (const index of [1, 2]) {
      const [desktop, mobile] = await heroFixtures(page, `hero-${index}`);
      await page.locator("#hero-desktop").setInputFiles(desktop);
      await page.locator("#hero-mobile").setInputFiles(mobile);
      await page.locator("#hero-title").fill(`Colección E2E ${index}`);
      await page.locator("#hero-subtitle").fill("Sandalias hechas a mano");
      await page.getByRole("button", { name: "Añadir slide" }).click();
      await expect(page.getByText(/Slide añadido al hero/)).toBeVisible({
        timeout: 60_000,
      });
      // Alta de slide: textos vacíos, inputs file nativos limpios y sin previews.
      await expect(page.locator("#hero-title")).toHaveValue("");
      await expect(page.locator("#hero-subtitle")).toHaveValue("");
      await expect(page.locator("#hero-cta-label")).toHaveValue("");
      await expect(page.locator("#hero-cta-url")).toHaveValue("");
      await expect(page.locator("#hero-desktop")).toHaveValue("");
      await expect(page.locator("#hero-mobile")).toHaveValue("");
      await expect(page.getByAltText("Vista previa de recorte")).toHaveCount(0);
    }

    await expect(page.getByText(/2 de 10 slides|2 slides/).first()).toBeVisible();
  });

  await test.step("el storefront publica productos e imágenes en /catalogo", async () => {
    // `/` es la home linktree (#10); el hero no se muestra en el storefront (#7).
    await page.goto(base);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(store.storeName);
    await expect(page.getByRole("region", { name: "Destacados de la tienda" })).toHaveCount(0);
    // Sin dirección ni teléfono guardados todavía, la barra de contacto no se renderiza.
    await expect(page.getByRole("region", { name: "Contacto de la tienda" })).toHaveCount(0);
    await page.goto(`${base}/catalogo`);
    await expect(page).toHaveURL(/\/catalogo$/);

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(`${PRODUCT_COUNT} productos`, { exact: true })).toBeVisible();
    const card = page.locator('a[href="/producto/producto-e2e-1"]').first();
    await expect(card.locator("img")).toBeVisible();
    await expect(card.getByRole("heading", { level: 2, name: "Producto E2E 1" })).toBeVisible();
    await expect(card).toContainText("Sandalias");
    await expect(card).toContainText(/49,90/);

    // Ficha de producto con precio formateado y sin WhatsApp todavía.
    await card.click();
    await expect(page.getByRole("heading", { name: "Producto E2E 1", level: 1, exact: true })).toBeVisible();
    await expect(page.locator("article > div.grid").getByText(/49,90/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedir por WhatsApp" })).toHaveCount(0);

    // SEO: sitemap y robots responden (navegación real: `page.request` no
    // resuelve `*.localhost` en Node).
    const sitemap = await page.goto(`${base}/sitemap.xml`);
    expect(sitemap?.status()).toBe(200);
    const sitemapHtml = await page.content();
    expect(sitemapHtml).toContain("producto-e2e-1");
    expect(sitemapHtml).toContain("/catalogo");
    expect(sitemapHtml).not.toContain("/productos");
  });

  await test.step("cambia tema, moneda y WhatsApp y lo verifica en la tienda", async () => {
    await page.goto(panelUrl(store.slug, "settings"));

    // Ajustes usa la misma superficie neutra del panel; los previews de tema
    // viven aislados en sus propias tarjetas, no como hoja global.
    await expect(page.locator("html")).toHaveAttribute("data-surface", "panel-admin");
    expect(await page.locator("html").getAttribute("data-theme")).toBeNull();
    await expect(page.locator("style[data-admin-tokens]")).toHaveCount(1);
    await expect(page.locator("style[data-theme-tokens]")).toHaveCount(0);
    await expect(page.locator('[data-theme][data-color-mode]')).toHaveCount(5);
    await expect(page.locator('input[name="themeId"]')).toHaveCount(5);

    await expect(page.locator('input[name="primaryColor"]')).toHaveCount(0);
    await expect(page.locator('input[type="color"]')).toHaveCount(0);
    await page.locator('input[name="themeId"][value="nude-studio"]').check({ force: true });
    const currency = page.getByRole("combobox", { name: "Moneda" });
    await currency.click();
    const openCurrency = page.locator('form [role="combobox"][aria-expanded="true"]');
    await expect(page.getByRole("listbox")).toBeVisible();
    await openCurrency.click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(currency).toHaveAttribute("aria-expanded", "false");
    await expect(currency).toBeFocused();
    await currency.click();
    await page.getByRole("option", { name: /^COP\b/ }).click();
    // Phone and WhatsApp use a calling code selector + local number: WhatsApp
    // defaults to +58 (empty) and Phone uses "Otro" with the full number.
    await expect(page.getByRole("combobox", { name: "Código de país de WhatsApp" })).toHaveText(
      "+58",
    );
    await page.getByLabel("WhatsApp", { exact: true }).fill("4141234567");
    await page
      .locator('textarea[name="whatsappMessageTemplate"]')
      .fill("Hola {tienda}, quiero {producto} por {precio}.");
    await page.locator('input[name="address"]').fill("Av. Álvaro Obregón 185, Col. Roma Norte, CDMX");
    await page.getByRole("combobox", { name: "Código de país del teléfono" }).click();
    await page.getByRole("option", { name: "Otro", exact: true }).click();
    await page.getByLabel("Teléfono", { exact: true }).fill("+52 55 4820 9130");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Datos de la tienda guardados.")).toBeVisible();
    expect(page.url()).not.toContain(".data");
    expect(new URL(page.url()).search).toBe("");

    patchState({
      disposable: {
        ...readState().disposable,
        themeId: "nude-studio",
      },
    });

    // `/` es la home linktree con su gradiente del tema (#10) y sin chrome del shell (#17).
    await page.goto(base);
    await expect(page).toHaveURL(/\/$/);
    // El injector SSR deja el tema en el HTML inicial (sin FOUC).
    await expect(page.locator("html")).toHaveAttribute("data-theme", "nude-studio");
    await expect(page.locator("html")).toHaveAttribute("data-color-mode", "light");
    const tokens = await page.locator("style[data-theme-tokens]").innerHTML();
    expect(tokens).toContain("--color-primary");
    expect(tokens).toContain("--bg-home");
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.locator("footer")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Contacto de la tienda" })).toHaveCount(0);

    // La barra de contacto (store.address / store.phone guardados arriba) sigue en
    // `/catalogo` y `/producto`, con su header y footer.
    await page.goto(`${base}/catalogo`);
    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
    await expect(page.getByText("Av. Álvaro Obregón 185, Col. Roma Norte, CDMX")).toBeVisible();
    await expect(page.getByText("+52 55 4820 9130")).toBeVisible();

    await page.goto(`${base}/producto/producto-e2e-1`);
    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
    await expect(page.getByText("Av. Álvaro Obregón 185, Col. Roma Norte, CDMX")).toBeVisible();
    await expect(page.getByText("+52 55 4820 9130")).toBeVisible();
    await expect(page.getByText(/COP/).first()).toBeVisible();
    const whatsapp = page.getByRole("link", { name: "Pedir por WhatsApp" });
    await expect(whatsapp).toBeVisible();
    const href = await whatsapp.getAttribute("href");
    expect(href).toContain("https://wa.me/584141234567");
    expect(decodeURIComponent(href!)).toContain("Producto E2E 1");
    expect(decodeURIComponent(href!)).toContain("Tienda E2E");
  });

  await test.step("suspensión del owner: 404 público y panel accesible con banner", async () => {
    await page.goto(panelUrl(store.slug, "settings"));
    await page.getByText("Suspender la tienda", { exact: true }).first().click();
    await page.locator("#suspend-reason").fill("Prueba E2E de suspensión del dueño");
    await page.getByLabel(/Entiendo que la tienda dejará de ser pública/).check();
    await page.getByRole("button", { name: "Suspender tienda" }).click();
    await expect(page.getByText(/La tienda quedó suspendida/)).toBeVisible();
    expect(page.url()).not.toContain(".data");
    expect(new URL(page.url()).search).toBe("");

    const storefront = await page.goto(base);
    expect(storefront?.status(), "storefront suspendido").toBe(404);

    const panel = await page.goto(panelUrl(store.slug));
    expect(panel?.status(), "el panel sigue accesible con la tienda suspendida").toBe(200);
    await expect(
      page.getByText("Tu tienda está suspendida", { exact: false }).first(),
    ).toBeVisible();

    await page.goto(panelUrl(store.slug, "settings"));
    await page.getByRole("button", { name: "Reactivar tienda" }).click();
    await expect(page.getByText(/La tienda volvió a estar activa/)).toBeVisible();
    expect(new URL(page.url()).search).toBe("");
    expect((await page.goto(base))?.status()).toBe(200);
  });

  await test.step("sesión caducada → login → vuelve a la página original sin .data", async () => {
    await page.goto(panelUrl(store.slug));
    await page.context().clearCookies();

    await page.getByRole("link", { name: "Productos", exact: true }).click();
    await expect(page).toHaveURL(/\/panel-admin\/login(\?|$)/, { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(decodeURIComponent(page.url())).not.toContain("_routes");
    const loginUrl = new URL(page.url());
    expect(loginUrl.searchParams.get("redirectTo")).toBe("/panel-admin/productos");

    await page.locator("#login-email").fill(store.email);
    await page.locator("#login-password").fill(store.password);

    // Durante el envío el botón conserva su nombre accesible (el spinner es
    // aria-hidden) y marca aria-busy sin cambiar el label por "Entrando…".
    const loginDataPattern = /\/panel-admin\/login\.data/;
    let loginIntercepted = false;
    await page.route(loginDataPattern, async (route) => {
      loginIntercepted = true;
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    const submitButton = page.getByRole("button", { name: "Iniciar sesión", exact: true });
    await expect(submitButton).toHaveAttribute("aria-busy", "true");
    await expect(submitButton).toContainText("Iniciar sesión");
    expect(loginIntercepted).toBe(true);
    await expect(page).toHaveURL(/\/panel-admin\/productos(\?|$)/, { timeout: 30_000 });
    await page.unroute(loginDataPattern);
    expect(page.url()).not.toContain(".data");
    expect(decodeURIComponent(page.url())).not.toContain("_routes");
    expect(new URL(page.url()).search).toBe("");
  });

  await test.step("modo del panel unificado y logout desde el sidebar (móvil y teclado)", async () => {
    await page.goto(panelUrl(store.slug, "productos"));

    const panelToggle = page.getByRole("button", { name: "Activar modo oscuro" });
    await expect(panelToggle).toBeVisible();
    await expect(panelToggle).toHaveText("");
    const toggleBox = await panelToggle.boundingBox();
    expect(toggleBox?.width).toBeGreaterThanOrEqual(40);
    expect(toggleBox?.height).toBeGreaterThanOrEqual(40);
    await panelToggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-color-mode", "dark");

    const panelCookies = await page.context().cookies();
    expect(
      panelCookies.find((cookie) => cookie.name === "panel_color_mode")?.value,
    ).toBe("dark");
    expect(panelCookies.find((cookie) => cookie.name === "color_mode")).toBeUndefined();

    // El modo del panel no toca la cookie ni el modo del storefront del mismo host.
    await page.goto(`${base}/catalogo`);
    await expect(page.locator("html")).toHaveAttribute("data-color-mode", "light");
    await expect(page.getByRole("button", { name: "Activar modo oscuro" })).toBeVisible();

    await page.goto(panelUrl(store.slug, "productos"));
    await page.getByRole("button", { name: "Activar modo claro" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-color-mode", "light");

    // En móvil el logout también vive en el diálogo del menú, junto a Ver tienda.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Abrir menú del panel" }).click();
    const menu = page.getByRole("dialog");
    await expect(menu.getByRole("link", { name: "Ver tienda", exact: true })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Cerrar sesión", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    // Escritorio: «Cerrar sesión» está en el sidebar (no en el header) y
    // responde a Enter igual que al clic; la sesión termina en el login.
    await page.setViewportSize({ width: 1280, height: 720 });
    const logout = page.getByRole("button", { name: "Cerrar sesión", exact: true });
    await expect(logout).toBeVisible();
    await expect(page.getByRole("button", { name: "Salir", exact: true })).toHaveCount(0);
    await logout.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/panel-admin\/login(\?|$)/, { timeout: 30_000 });
    expect(page.url()).not.toContain(".data");
    expect(page.url()).not.toContain("_routes");
  });
});

test("recupera la contraseña de extremo a extremo", async ({ page }) => {
  test.setTimeout(180_000);
  const state = readState();
  const store = state.disposable;
  const newPassword = store.passwordAfterReset!;

  await loginPanel(page, store.slug, store.email, store.password);
  await logoutPanel(page, store.slug);

  await page.goto(panelUrl(store.slug, "login"));
  await page.getByRole("link", { name: "Olvidé mi contraseña" }).click();
  await page.locator("#forgot-email").fill(store.email);
  await page.getByRole("button", { name: "Enviar enlace" }).click();
  await expect(page.getByText("Revisa tu correo")).toBeVisible();

  const resetUrl = await waitForResetUrl(store.email);
  expect(resetUrl).toContain("/panel-admin/reset-password?token=");

  await page.goto(resetUrl);
  await expect(page.getByRole("heading", { name: "Nueva contraseña" })).toBeVisible();
  await page.locator("#reset-password").fill(newPassword);
  await page.locator("#reset-password-confirmation").fill(newPassword);
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();

  await expect(page).toHaveURL(/\/panel-admin\/login\?ok=password-reset/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Entra a tu tienda" })).toBeVisible();

  // La contraseña antigua ya no sirve y la nueva sí.
  await page.locator("#login-email").fill(store.email);
  await page.locator("#login-password").fill(store.password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByText("Email o contraseña incorrectos.")).toBeVisible();

  await page.locator("#login-password").fill(newPassword);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(new RegExp(`${store.slug}\\.localhost:5173/panel-admin/?$`), {
    timeout: 30_000,
  });
  await savePanelSession(page);

  patchState({ disposable: { ...readState().disposable, password: newPassword } });
});
