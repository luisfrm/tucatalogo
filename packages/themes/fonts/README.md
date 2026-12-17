# Fuentes self-hosted

Ficheros `woff2`, subset **latino** (el `unicode-range` exacto está en
`THEME_FONTS` de `src/fonts.ts`), variable cuando la familia lo permite.
Nunca se carga Google Fonts en runtime: se sirven desde este directorio.

| Tema | Títulos | Cuerpo | Mono | Ficheros |
| --- | --- | --- | --- | --- |
| `rose` | Fraunces (`100 900`) | Overpass (`400 700`) | Azeret Mono (`400 500`) | `fraunces-latin.woff2`, `overpass-latin.woff2`, `azeret-mono-latin.woff2` |
| `nude-studio` | Cormorant Garamond (`300 700`) | Inter (`100 900`) | sistema | `cormorant-garamond-latin.woff2`, `inter-latin.woff2` |
| `velvet-noir` | Playfair Display (`400 900`) | Raleway (`400 700`) | Spline Sans Mono (`400 500`) | `playfair-display-latin.woff2`, `raleway-latin.woff2`, `spline-sans-mono-latin.woff2` |
| `sol-de-verano` | Fredoka (`300 700`) | Nunito (`200 900`) | sistema | `fredoka-latin.woff2`, `nunito-latin.woff2` |
| `urban-slate` | Outfit (`100 900`) | Outfit | sistema | `outfit-latin.woff2` |

Total: 12 ficheros, ~452 KB. Rosé y Velvet Noir cargan 3 familias; los otros 3
temas, como máximo dos (Urban Slate, una). Figtree sigue disponible para la
marca (commercial/console).

## Licencias

Todas son **SIL Open Font License 1.1 (OFL)**. El texto completo de cada
familia está en `licenses/<slug>-OFL.txt`, descargado del repositorio oficial
`google/fonts` (`ofl/<familia>/OFL.txt`). Copyright de cada familia en el campo
`copyright` de `THEME_FONTS`.

## Cómo servirlas

1. `renderFontFaceCss({ families })` genera el CSS `@font-face` con
   `font-display: swap`; `renderFontFaceStyleTag()` lo devuelve listo para el
   `<head>`. La ruta pública por defecto es `/fonts`
   (`FONT_BASE_PATH`), configurable con `basePath`.
2. Los `.woff2` se publican como assets estáticos: copiar el contenido de este
   directorio a `public/fonts` de la app, o importarlos con
   `@tucatalogo/themes/fonts/<fichero>.woff2?url` (export `./fonts/*`).
3. `themePreloadLinks(themeId)` devuelve los `<link rel="preload">` de las
   familias del tema (PLAN §9.6: solo lo que se usa en el primer viewport; 3 en
   Rosé y Velvet Noir).
4. Los `@font-face` de las **12** familias se pueden emitir una vez en un CSS
   global; el navegador solo descarga las que la página usa. Para el storefront,
   limitar a las del tema con `families` evita cualquier descarga extra.

```ts
// En el <head> del storefront (SSR)
const boot = renderThemeBootstrap({ themeId, mode });
// boot.styleTag       → <style> con las variables del tema
// boot.preloadLinks   → <link rel="preload"> de las familias del tema
// boot.htmlAttributes → data-theme="..." data-color-mode="..."
```

## Sustituciones con métricas ajustadas (marca)

`commercial` y `console` usan el par de marca Fraunces + Figtree y, además de
las caras reales, registran una cara de sustitución sin descarga
(`THEME_FONT_FALLBACKS`, `renderBrandFontFaceCss()`):

| Familia real | Cara local | `size-adjust` | `ascent-override` | `descent-override` |
| --- | --- | --- | --- | --- |
| Fraunces (`100 900`) | `local("Georgia")` | `107.25%` | `91.19%` | `23.78%` |
| Figtree (`300 900`) | `local("Arial")` | `100%` | `95%` | `25%` |

Cómo se obtienen (no se copian a mano: se derivan en `src/fonts.ts`):

- `size-adjust` = ancho de la webfont ÷ ancho de la cara local, medido en
  Chromium **sobre los textos y cuerpos reales** de la landing (40/28/24/18/16
  px, con `letter-spacing` y `font-optical-sizing: auto`). Fraunces tiene eje
  `opsz`: medir una única muestra a 400 px la estrecha y da una base falsa.
- `ascent/descent-override` = métrica `hhea` de la webfont (Fraunces
  1956/-510 sobre 2000; Figtree 950/-250 sobre 1000) ÷ `size-adjust`, porque el
  override se aplica sobre el em ya escalado.
- `local()` solo casa con **nombres de familia instalados**: `local("Serif")` o
  `local("Georgia Pro")` no resuelven y dejan la cara sin `src` (sin ajuste).
  Por eso la lista solo contiene nombres reales y medidos.

El `@font-face` de sustitución no declara `font-weight`, así que cubre 400 y es
la cara que se usa también con los titulares de 600 (Georgia Regular, no
Georgia Bold). `font-display` se queda en **`swap`**: con las métricas
corregidas el intercambio no mueve el layout y el `h1` nunca se queda sin
pintar. `block` retrasa el LCP ~200 ms en 1.6 Mbps y `optional` deja el `h1`
pintado con Georgia de forma permanente en esa misma conexión.

## Reemplazar o añadir familias

1. Descargar el `woff2` del subset latino y su `OFL.txt`.
2. Registrar la familia en `THEME_FONTS` (`src/fonts.ts`) con peso,
   `unicode-range`, licencia y copyright.
3. Apuntarla en `THEME_FONT_SLUGS` del tema y actualizar `fontFamilies` y los
   tokens `fontHeading` / `fontBody` de `src/themes/<tema>.ts`.

Los tests de `test/fonts.test.ts` verifican que Rosé y Velvet Noir declaren 3
familias, el resto como máximo dos, que todas existan en el registro y que el
CSS lleve `font-display: swap` y la licencia.
