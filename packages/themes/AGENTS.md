# packages/themes — reglas

Tokens, fuentes, metadata del picker y motor OKLCH. Lo consumen `apps/web` y `apps/commercial`.

## Temas de tienda (5, claro + oscuro)
- **Rosé** (`#321F1A`, por defecto): paleta, tipografía y radios del layout vitrina (`layouts/vitrina/*.html`). **Nude Studio**: neutros cálidos, serif elegante. **Velvet Noir**: oscuro-glam con acentos dorados. **Sol de Verano**: vivo, radios grandes. **Urban Slate**: gris/pizarra, radios mínimos.
- Mismo layout y grilla en todos; cambian paleta, tipografías, radios, bordes, sombras, botones y tarjetas.
- Todos definen el mismo set de tokens semánticos (`--color-*`, `--font-*`, `--radius-*`, `--border-width`, `--shadow-*`). Ninguna variante usa hex directos.
- El color lo lleva el tema y no es customizable por tienda (decisión del dueño, issue #6); `store.primary_color` legado no se lee.
- **Emisor único por tema**: cada tema declara en su módulo (`src/themes/<id>.ts`) los 31 tokens de `THEME_TOKEN_KEYS` por modo y sus **ExtraVars** aditivas en `styleVars` (`--font-mono`, `--radius-card`, `--radius-button`, `--radius-input`, `--radius-search`, `--color-surface-container`, `--color-surface-container-high`, `--font-heading-weight`, `--tracking-heading`, `--hero-overlay`, `--bg-home`). Una ExtraVar puede ser un string (igual en claro y oscuro) o un par `{ light, dark }` cuando depende del modo, como `--bg-home`, `--color-surface-container` y `--color-surface-container-high` (definidas por los 5 temas en ambos modos). `--radius-input` (8px en Rosé) aplica a inputs de formulario y grupos `[input][button]`; `--radius-search` (12px en Rosé) al buscador del navbar y al botón `Filtros`; los otros 4 temas usan valores coherentes con su escala de radios. `emitThemeCss(themeId, mode)` devuelve el bloque completo `selector { color-scheme; <31 vars>; <ExtraVars resueltas para el modo> }`; `themeExtraVars(themeId, mode)` expone la copia resuelta; ninguna app ni otro archivo del paquete declara variables CSS de temas de tienda por su cuenta. El contrato de 31 claves no cambia al añadir ExtraVars.
- Exporta tokens por tema y modo, fuentes self-hosted (woff2, subset latino, licencia documentada) y metadata para el picker.

## Superficies de administración
- `/panel-admin`: neutral en **todas** sus rutas (incluida `/panel-admin/settings`), con el color primario del **tema** de la tienda (`getTheme(themeId).defaultPrimaryColor`) como acento puntual (foco, ítem activo, botón primario); sin sesión, base neutra explícita `PANEL_BASE_ACCENT`.
- Los previews de tema usan `ThemePreview`/`ThemeSelector` (`packages/ui`), que montan `renderThemePreviewCss` (variables + fuentes del tema) dentro de un contenedor aislado (`data-theme`, `data-color-mode`, `isolation: isolate`). Nunca se inyecta una hoja global con los 5 temas ni fuentes decorativas a nivel de página en el panel.
- Console: neutral, densidad alta, identidad de marca compartida con commercial (acento oscuro AA sobre `surface`).
- Commercial: neutra orientada a conversión (identidad de marca compartida con console; tokens en `admin.ts`).

## Motor OKLCH e injector
- Hex → OKLCH → derivados (hover, subtle, ring, on-primary), ajustando L/C hasta AA (4.5:1 texto, 3:1 UI). Determinista y testeable. Se conserva para temas custom futuros y previews; el storefront no lo alimenta con el color de la tienda.
- Injector SSR: tema + modo → bloque `<style>` con CSS vars en el `<head>`, `color-scheme` incluido. Claro por defecto, oscuro por cookie, resuelto antes del primer pintado (sin FOUC). Selector `[data-theme="<id>"]` (claro) y `[data-theme="<id>"][data-color-mode="dark"]` (oscuro).
- `renderThemePreviewCss({ themeId, mode })` emite solo las `@font-face` de las familias de ese tema + el bloque de `emitThemeCss`; se usa dentro del contenedor del preview. `renderThemeCssFor`/`renderThemeStyleTagFor` siguen disponibles para el storefront y casos explícitos.
- **Sin fallback a un tema por defecto**: tema o color inválido al leer → 500 + log; al escribir → 400. En previews, un tema inválido lanza `ThemeNotAvailableError` (el route responde 500 + log).
- WhatsApp y precio con tokens propios y contraste AA. El color del tema nunca degrada la legibilidad.

## Reglas
- Contraste verificado por script con **una única lista canónica** de reglas AA en los 10 pares tema/modo y en las superficies admin (`panel-admin` con los 5 acentos de tema y la base neutra, `console` y `commercial`) en claro y oscuro. La misma lista incluye las reglas de la home linktree (`text`, `textMuted` y `primary` sobre todos los stops hex de `--bg-home`) y las de las superficies ExtraVar (`text` y `textMuted` sobre `--color-surface-container` y `--color-surface-container-high`) en los 10 pares tema/modo.
- Fuentes: **3 familias autorizadas para Rosé por decisión del dueño** (issue #6): Fraunces (títulos), Overpass (cuerpo/UI) y Azeret Mono (mono), `font-display: swap`, preload solo de lo que se usa en el primer viewport. El resto de temas mantiene máximo 2 familias y su `--font-mono` de sistema. La marca (commercial/console) mantiene Fraunces + Figtree.
- Ningún componente de `packages/ui` ni de las apps introduce hex directos de temas; los swatches del picker salen de la metadata.
- Afina los temas con la skill `ui-ux-pro-max` (verificada en `skills-lock.json`).
