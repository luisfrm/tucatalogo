# `@tucatalogo/themes`

Sistema de diseño de TuCatálogo: los temas de tienda registrados en `THEME_MANIFEST` (claro + oscuro), las
tres superficies de administración, el motor de color OKLCH y el injector SSR.
Sin dependencias de runtime más allá de `@tucatalogo/types` (solo tipos).

## Contrato

Cada tema define **el mismo** conjunto de 31 tokens (`THEME_TOKEN_KEYS`), que se
emiten como variables CSS (`THEME_TOKEN_CSS_VARS`). Ningún tema ni componente
introduce un hex fuera de los tokens.

```
--color-bg | --color-surface | --color-surface-2
--color-text | --color-text-muted | --color-text-inverse
--color-primary | --color-on-primary | --color-primary-hover | --color-primary-subtle
--color-accent | --color-accent-on
--color-border | --color-border-strong | --color-ring
--color-price | --color-whatsapp | --color-on-whatsapp
--color-success | --color-warning | --color-danger
--font-heading | --font-body
--radius-sm | --radius-md | --radius-lg | --radius-full
--border-width
--shadow-sm | --shadow-md | --shadow-lg
```

## Temas de tienda

| id | Carácter | Títulos / cuerpo / mono | Radios |
| --- | --- | --- | --- |
| `rose` (default, `#321F1A`) | Cálido y editorial, paleta del layout vitrina | Fraunces / Overpass / Azeret Mono | 4/12/16/9999 px; tarjeta 8 px, botón pill, input 8 px, buscador/Filtros 12 px |
| `nude-studio` | Neutros cálidos, editorial | Cormorant Garamond / Inter / sistema | finos |
| `velvet-noir` | Monocromo editorial de alto contraste | Playfair Display / Raleway / Spline Sans Mono | 0/4/8/9999 px; tarjeta/input 2 px, botón/buscador pill |
| `sol-de-verano` | Vivo y cálido | Fredoka / Nunito / sistema | muy grandes |
| `urban-slate` | Grises y azul pizarra | Outfit / Outfit / sistema | mínimos |

El color lo lleva el tema y no es customizable por tienda (enmienda de `PLAN.md` §10.3, decisión del dueño en el issue #6). Rosé y Velvet Noir usan 3 familias (incluyen su `--font-mono`); el resto, como máximo 2, y `--font-mono` de sistema vive en `styleVars`.

`THEME_MANIFEST` (`src/themes/manifest.ts`) es la fuente única de verdad de los temas: de ella derivan `THEME_IDS`, `REGISTRY` y `THEME_FONT_SLUGS`, y `FontSlug` deriva de `THEME_FONTS`. Cada tema declara todas sus variables en su módulo (`src/themes/<id>.ts`): los 31 tokens del contrato por modo más el contrato cerrado de 11 **ExtraVars** (`THEME_EXTRA_VAR_KEYS` en `styleVars`: `--font-mono`, `--radius-card`, `--radius-button`, `--radius-input`, `--radius-search`, `--color-surface-container`, `--color-surface-container-high`, `--font-heading-weight`, `--tracking-heading`, `--hero-overlay`, `--bg-home`). `defineTheme` exige todas las claves canónicas y rechaza claves desconocidas o vacías. Una ExtraVar es un string o un par `{ light, dark }` cuando depende del modo; `--bg-home` (gradiente de fondo de la home linktree) y las superficies `--color-surface-container` (fondo de imagen de card) y `--color-surface-container-high` (hover de chips) se definen así en todos los temas. `--radius-input` (8 px en Rosé) es el radio de inputs de formulario y grupos `[input][button]`; `--radius-search` (12 px en Rosé) el del buscador del navbar y el botón `Filtros`. `emitThemeCss(themeId, mode)` devuelve el bloque completo `selector { color-scheme; <31 vars>; <ExtraVars del modo> }` y `themeExtraVars(themeId, mode)` su copia resuelta; las apps no ensamblan CSS de temas por su cuenta.

```ts
import {
  emitThemeCss, getTheme, listThemeMetadata, renderThemePreviewCss,
  resolveThemeTokens, themeExtraVars,
} from "@tucatalogo/themes";

getTheme("rose");                       // ThemeDefinition (lanza si no existe)
listThemeMetadata();                    // picker: id, nombre, swatches, fuentes, modos
resolveThemeTokens({ themeId, mode });  // tokens estáticos del tema (storefront)
resolveThemeTokens({ themeId, mode, primaryColor }); // motor OKLCH (temas custom/previews)
emitThemeCss("rose", "light");          // bloque [data-theme="rose"] con 31 tokens + ExtraVars
themeExtraVars("rose");                 // copia de las ExtraVars del tema (claro por defecto)
themeExtraVars("rose", "dark");         // ExtraVars resueltas para el modo oscuro (--bg-home)
renderThemePreviewCss({ themeId: "rose", mode: "dark" });
// @font-face de las familias del tema + bloque de emitThemeCss; va dentro del preview
```

## Motor de color

`packages/themes/src/color.ts` (TS puro, sin dependencias):

- `hexToOklch` / `oklchToHex` (gamut mapping por reducción de croma).
- `contrastRatio`, `relativeLuminance`, `meetsContrast` (WCAG 2.x).
- `ensureContrast(color, background, target)` → ajusta L lo mínimo necesario.
- `pickOnColor` → blanco o casi negro por contraste real.
- `derivePrimaryTokens` / `applyPrimaryColor` → primario, hover, subtle, ring,
  on-primary y acento desde el color del cliente.
- Errores tipados: `InvalidColorError` (400 al escribir) y
  `ThemeNotAvailableError` (500 al leer). Nunca hay color ni tema por defecto.

## Injector SSR (sin FOUC)

```ts
import { renderThemeBootstrap } from "@tucatalogo/themes";

const boot = renderThemeBootstrap({ themeId, mode });
// <html {...}> usa boot.htmlAttributes
// <head> recibe boot.styleTag (CSS vars + color-scheme) y boot.preloadLinks
```

El storefront usa los tokens estáticos del tema; no lee ni pasa el
`store.primary_color` legado. `renderThemeBootstrap` sigue aceptando
`primaryColor` opcional para previews y temas custom futuros (motor OKLCH).

`renderThemeCssFor` / `renderThemeStyleTagFor` devuelven solo el bloque de CSS;
`tokensToCssVariables`, `renderThemeCss` y `renderThemeStyleTag` mantienen la
firma anterior para quien ya serializa tokens a mano.

## Superficies de administración (`src/themes/admin.ts`)

```ts
import {
  ADMIN_SURFACES, PANEL_BASE_ACCENT, adminTheme, consoleTheme,
  commercialTheme, resolveAdminTheme, renderAdminStyleTag,
} from "@tucatalogo/themes";

adminTheme("#321F1A", "light");            // panel-admin: neutro + acento del tema de la tienda
consoleTheme("dark");                      // console: neutral, densidad alta
commercialTheme("light");                  // identidad de marca compartida con console
renderAdminStyleTag({ surface: "panel-admin", primaryColor: "#321F1A" });
PANEL_BASE_ACCENT;                         // { light: "#3E4650", dark: "#C7D0DC" } (sin sesión)
```

Usan el mismo contrato de tokens, emiten las 9 ExtraVars de `ADMIN_EXTRA_VAR_KEYS` (`resolveAdminExtraVars`) en claro y oscuro y mantienen tipografía de sistema en `panel-admin` (no heredan la del storefront). `panel-admin` exige `primaryColor` en el injector de bajo nivel: sin color lanza `InvalidColorError`; `apps/web` le pasa el primario del modo activo del tema de la tienda (`defaultPrimaryColor` en claro, `modes.dark.primary` en oscuro, para que el CTA primario se vea claro y no gris) y, sin sesión, la base neutra explícita del panel (`PANEL_BASE_ACCENT`). Todas las rutas del panel (incluida `/panel-admin/settings`) comparten esa superficie neutra; los previews de tema viven aislados en `ThemePreview`/`ThemeSelector` (`packages/ui`), que usan `renderThemePreviewCss` dentro de su contenedor.

## Contraste

La lista canónica de reglas AA de `test/contrast-rules.ts` se aplica a los pares tema/modo (`THEME_IDS` × claro/oscuro) y a las superficies admin en claro y oscuro: `panel-admin` con el acento de cada tema en el modo activo (`defaultPrimaryColor` en claro, `modes.dark.primary` en oscuro) y con `PANEL_BASE_ACCENT`, `console` y `commercial`. Incluye el contraste del borde de foco `--color-primary` (≥3:1 sobre `surface` y `bg`), `HOME_GRADIENT_RULES` (`text`, `textMuted` y `primary` sobre todos los stops hex de `--bg-home` en claro y oscuro) y `EXTRA_SURFACE_CONTRAST_RULES` (`text` y `textMuted` sobre `--color-surface-container` y `--color-surface-container-high` en temas y superficies admin).

## Fuentes

`fonts/` contiene 12 woff2 variables, subset latino, con su `OFL.txt` en
`fonts/licenses`. Ver `fonts/README.md` para servirlas y precargarlas.

## Tests

```bash
pnpm --filter @tucatalogo/themes typecheck
pnpm --filter @tucatalogo/themes test
```

Cubren: todos los temas de `THEME_IDS` × 2 modos con los 31 tokens y las 11 ExtraVars cerradas, consistencia del manifiesto único, emisión de ExtraVars en superficies admin, previews aislados, contraste AA canónico (incluidos foco `--color-primary` y superficies ExtraVar) en temas y superficies admin, determinismo, errores tipados, contrato del CSS del injector y metadata del picker.
