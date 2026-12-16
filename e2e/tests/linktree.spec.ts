import { test, expect, type Page } from "@playwright/test";

import { panelUrl, storefrontUrl } from "../lib/config";
import { panelStatePath, readState } from "../lib/state";

/**
 * Home linktree (#10): bio en settings, CRUD/orden de enlaces en
 * `/panel-admin/enlaces`, render público con gradiente del tema y botones
 * seguros (internas conservan ruta, externas con noopener), 404 y sitemap.
 * Desde #17 la home ocupa el viewport sin header/footer/barra del shell.
 * Desde #26 el contenido arranca arriba (tipo Linktree), sin centrado vertical.
 * Desde #28 la home es una pantalla fija sin scroll vertical ni horizontal;
 * el contenido que excede la pantalla queda recortado.
 */
test.use({ storageState: panelStatePath() });

const store = readState().disposable;
const base = storefrontUrl(store.slug);

async function measureHome(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector("main");
    const content = main?.firstElementChild as HTMLElement | null;
    const mainRect = main?.getBoundingClientRect();
    const contentRect = content?.getBoundingClientRect();
    const mainStyle = main ? getComputedStyle(main) : null;
    // Intento de desplazamiento en ambos ejes (#28): debe quedar en 0.
    window.scrollTo(0, 0);
    window.scrollTo(400, 400);
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    window.scrollTo(0, 0);
    return {
      innerHeight: window.innerHeight,
      innerWidth: window.innerWidth,
      documentScrollHeight: document.documentElement.scrollHeight,
      documentScrollWidth: document.documentElement.scrollWidth,
      bodyScrollHeight: document.body.scrollHeight,
      bodyScrollWidth: document.body.scrollWidth,
      scrollX,
      scrollY,
      mainHeight: mainRect?.height ?? 0,
      mainWidth: mainRect?.width ?? 0,
      mainTop: mainRect?.top ?? 0,
      mainOverflowX: mainStyle?.overflowX ?? "",
      mainOverflowY: mainStyle?.overflowY ?? "",
      mainBackgroundImage: main ? getComputedStyle(main).backgroundImage : "",
      contentTop: contentRect?.top ?? null,
      contentPaddingTop: content ? parseFloat(getComputedStyle(content).paddingTop) : 0,
      contentClass: content?.className ?? "",
      contentWidth: contentRect?.width ?? 0,
    };
  });
}

test("edita bio y enlaces en el panel y los publica en la home linktree", async ({ page }) => {
  test.setTimeout(180_000);

  await test.step("guarda la bio en /panel-admin/settings", async () => {
    await page.goto(panelUrl(store.slug, "settings"));
    const bio = page.getByLabel("Bio de la página de inicio");
    await bio.fill("Zapatos hechos a mano en Bogotá.");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText(/Datos de la tienda guardados/)).toBeVisible();
  });

  await test.step("crea, valida, reordena, edita y elimina enlaces", async () => {
    await page.goto(panelUrl(store.slug, "enlaces"));
    await expect(page.getByRole("heading", { name: "Enlaces" })).toBeVisible();

    await page.locator("#link-label").fill("Catálogo");
    await page.locator("#link-url").fill("/catalogo");
    await page.getByRole("button", { name: "Añadir enlace" }).click();
    // Espera determinista del efecto: el toast es el mismo en ambas altas y
    // puede seguir visible del alta anterior.
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.getByText("Enlace añadido a la página de inicio.")).toBeVisible();
    await expect(page.locator("#link-label")).toHaveValue("");
    await expect(page.locator("#link-url")).toHaveValue("");

    await page.locator("#link-label").fill("Instagram");
    await page.locator("#link-url").fill("https://example.com/instagram");
    await page.getByRole("button", { name: "Añadir enlace" }).click();
    await expect(page.locator("article")).toHaveCount(2);
    await expect(page.getByText("Enlace añadido a la página de inicio.")).toBeVisible();
    await expect(page.locator("#link-label")).toHaveValue("");
    await expect(page.locator("#link-url")).toHaveValue("");

    await page.locator("#link-label").fill("Malo");
    await page.locator("#link-url").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Añadir enlace" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /El enlace debe empezar/ })).toBeVisible();
    await expect(page.locator("article")).toHaveCount(2);
    // Un fallo no limpia lo escrito.
    await expect(page.locator("#link-label")).toHaveValue("Malo");
    await expect(page.locator("#link-url")).toHaveValue("javascript:alert(1)");

    await page.getByRole("button", { name: "Bajar Catálogo" }).click();
    await expect(page.getByText("Orden de los enlaces actualizado.")).toBeVisible();

    const instagram = page.locator("article").filter({ hasText: "Instagram" });
    await instagram.getByText("Editar texto o URL").click();
    await instagram.locator('input[name="label"]').fill("Tienda en Instagram");
    await instagram.getByRole("button", { name: "Guardar" }).click();
    await expect(page.locator("article").filter({ hasText: "Tienda en Instagram" })).toBeVisible();
    await expect(page.getByText("Enlace actualizado.")).toBeVisible();
    // Reorder/update comparten fetcher con el alta: su éxito no limpia sus campos.
    await expect(page.locator("#link-label")).toHaveValue("Malo");
    await expect(page.locator("#link-url")).toHaveValue("javascript:alert(1)");
  });

  await test.step("la home pública muestra logo/nombre/bio y botones en orden con URLs seguras", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const response = await page.goto(base);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(store.storeName);
    await expect(page.getByText("Zapatos hechos a mano en Bogotá.")).toBeVisible();

    const tokens = await page.locator("style[data-theme-tokens]").innerHTML();
    expect(tokens).toContain("--bg-home:");

    // #17: home sin chrome del storefront y con landmark `main`.
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.locator("footer")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Contacto de la tienda" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Saltar al contenido" })).toHaveCount(0);
    await expect(page.getByRole("main")).toHaveCount(1);

    const assertFullscreenHome = async (label: string, expectedPaddingTop: number) => {
      const metrics = await measureHome(page);
      // #28: pantalla fija (`h-dvh`): el `<main>` mide exactamente el viewport.
      expect(metrics.mainHeight, label).toBeCloseTo(metrics.innerHeight, 0);
      expect(metrics.mainTop, label).toBeLessThanOrEqual(0);
      expect(metrics.mainOverflowY, label).toBe("hidden");
      expect(metrics.mainOverflowX, label).toBe("hidden");
      // #28: sin scroll vertical ni horizontal en el documento. El `body` y
      // `app.css` usan `dvh` (no `100vh`) para cubrir móvil real con barra de
      // URL visible, donde `100vh > innerHeight`; aquí `vh == dvh` en headless,
      // por eso el caso se cubre también en `root-shell.test.ts`.
      expect(metrics.documentScrollHeight, label).toBeLessThanOrEqual(metrics.innerHeight);
      expect(metrics.bodyScrollHeight, label).toBeLessThanOrEqual(metrics.innerHeight);
      expect(metrics.documentScrollWidth, label).toBeLessThanOrEqual(metrics.innerWidth);
      expect(metrics.bodyScrollWidth, label).toBeLessThanOrEqual(metrics.innerWidth);
      expect(metrics.scrollX, label).toBe(0);
      expect(metrics.scrollY, label).toBe(0);
      expect(metrics.mainBackgroundImage, label).toContain("linear-gradient");
      expect(metrics.contentClass, label).toContain("max-w-md");
      expect(metrics.contentWidth, label).toBeLessThanOrEqual(448);
      // #26: contenido arriba, alineado con el padding superior del bloque.
      expect(metrics.contentTop, label).toBeGreaterThanOrEqual(0);
      expect(metrics.contentTop, label).toBeLessThanOrEqual(2);
      expect(metrics.contentPaddingTop, label).toBeCloseTo(expectedPaddingTop, 0);
    };

    // #28: con contenido largo la home sigue sin scroll; el exceso se recorta.
    const assertLongContentIsClipped = async (label: string) => {
      const overflow = await page.evaluate(() => {
        const main = document.querySelector("main");
        const content = main?.firstElementChild as HTMLElement | null;
        if (!main || !content) return null;
        const filler = document.createElement("div");
        filler.style.height = `${window.innerHeight * 2}px`;
        content.appendChild(filler);
        window.scrollTo(0, 0);
        window.scrollTo(300, 600);
        const result = {
          innerHeight: window.innerHeight,
          innerWidth: window.innerWidth,
          documentScrollHeight: document.documentElement.scrollHeight,
          bodyScrollHeight: document.body.scrollHeight,
          mainClientHeight: main.clientHeight,
          mainScrollHeight: main.scrollHeight,
          mainHeight: main.getBoundingClientRect().height,
          mainTop: main.getBoundingClientRect().top,
          contentTop: content.getBoundingClientRect().top,
          scrollX: window.scrollX,
          scrollY: window.scrollY,
        };
        window.scrollTo(0, 0);
        filler.remove();
        return result;
      });
      expect(overflow, label).not.toBeNull();
      expect(overflow!.documentScrollHeight, label).toBeLessThanOrEqual(overflow!.innerHeight);
      expect(overflow!.bodyScrollHeight, label).toBeLessThanOrEqual(overflow!.innerHeight);
      // El contenido interno sí desborda y queda recortado por `overflow-hidden`.
      expect(overflow!.mainScrollHeight, label).toBeGreaterThan(overflow!.mainClientHeight);
      expect(overflow!.mainHeight, label).toBeLessThanOrEqual(overflow!.innerHeight);
      expect(overflow!.mainTop, label).toBeLessThanOrEqual(0);
      expect(overflow!.contentTop, label).toBeGreaterThanOrEqual(0);
      expect(overflow!.scrollX, label).toBe(0);
      expect(overflow!.scrollY, label).toBe(0);
    };

    // Móvil 390×844 (viewport fijado arriba) y escritorio 1280×900.
    await assertFullscreenHome("home móvil", 40);
    await assertLongContentIsClipped("home móvil contenido largo");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(base);
    await assertFullscreenHome("home escritorio", 56);
    await assertLongContentIsClipped("home escritorio contenido largo");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base);

    // El reorden los dejó: Tienda en Instagram (externo) antes que Catálogo (interno).
    const linktreeLinks = page.locator("nav[aria-label='Enlaces de la tienda']");
    const external = linktreeLinks.getByRole("link", { name: "Tienda en Instagram" });
    await expect(external).toHaveAttribute("href", "https://example.com/instagram");
    await expect(external).toHaveAttribute("target", "_blank");
    await expect(external).toHaveAttribute("rel", /noopener/);
    expect(await external.innerText()).toBeTruthy();
    const articles = await linktreeLinks.locator("a").allInnerTexts();
    expect(articles).toEqual(["Tienda en Instagram", "Catálogo"]);

    const catalog = linktreeLinks.getByRole("link", { name: "Catálogo" });
    await expect(catalog).toHaveAttribute("href", "/catalogo");
    const box = await catalog.boundingBox();
    expect(box?.width).toBeGreaterThan(300);
    await catalog.click();
    await expect(page).toHaveURL(/\/catalogo$/);

    // #28 caso negativo: `/catalogo` conserva su scroll normal.
    const catalogScroll = await page.evaluate(() => {
      const filler = document.createElement("div");
      filler.style.height = `${window.innerHeight * 2}px`;
      filler.dataset.e2eScroll = "true";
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
    expect(catalogScroll.scrollHeight).toBeGreaterThan(catalogScroll.innerHeight);
    expect(catalogScroll.bodyOverflowY).not.toBe("hidden");
    expect(catalogScroll.scrollY).toBeGreaterThan(0);
    // `/producto` conserva su scroll normal; queda cubierto en
    // `e2e/tests/storefront.spec.ts` (ficha de producto) para no duplicar datos.

    // SEO de la home: canonical, título por tienda y sitemap con `/`.
    await page.goto(base);
    await expect(page).toHaveTitle(new RegExp(store.storeName));
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(canonical?.endsWith("/")).toBe(true);
    await page.goto(`${base}/sitemap.xml`);
    const sitemap = await page.locator("body").innerText();
    expect(sitemap).toContain(`${base}/<`);
  });

  await test.step("elimina un enlace con confirmación y desaparece de la home", async () => {
    await page.goto(panelUrl(store.slug, "enlaces"));
    const edited = page.locator("article").filter({ hasText: "Tienda en Instagram" });
    await edited.getByRole("button", { name: "Eliminar" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar enlace" }).click();
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.getByText("Enlace eliminado.")).toBeVisible();

    await page.goto(base);
    const linktreeLinks = page.locator("nav[aria-label='Enlaces de la tienda']");
    await expect(
      linktreeLinks.getByRole("link", { name: "Tienda en Instagram" }),
    ).toHaveCount(0);
    await expect(linktreeLinks.getByRole("link", { name: "Catálogo" })).toBeVisible();
  });

  await test.step("una tienda inexistente responde 404 sin distinguir el motivo", async () => {
    const missing = await page.goto(storefrontUrl("no-existe-linktree-e2e"));
    expect(missing?.status()).toBe(404);
    await expect(page.getByText(/no encontramos|no existe|404/i).first()).toBeVisible();
  });
});
