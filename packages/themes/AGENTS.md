# packages/themes — reglas

Tokens, fuentes, metadata del picker y motor OKLCH. Lo consumen `apps/web` y `apps/commercial`.

## Temas de tienda (5, claro + oscuro)
- **Rosé** (`#321F1A`, por defecto): paleta, tipografía y radios del layout vitrina (`layouts/rose/*.html`). **Nude Studio**: neutros cálidos, serif elegante. **Velvet Noir**: oscuro-glam con acentos dorados. **Sol de Verano**: vivo, radios grandes. **Urban Slate**: gris/pizarra, radios mínimos.
- Mismo layout y grilla en todos; cambian paleta, tipografías, radios, bordes, sombras, botones y tarjetas.
- Todos definen el mismo set de tokens semánticos (`--color-*`, `--font-*`, `--radius-*`, `--border-width`, `--shadow-*`). Ninguna variante usa hex directos.
- El color lo lleva el tema y no es customizable por tienda (decisión del dueño, issue #6); `store.primary_color` legado no se lee.
- Exporta tokens por tema y modo, fuentes self-hosted (woff2, subset latino, licencia documentada) y metadata para el picker.

## Superficies de administración
- `/panel-admin`: neutral con el color primario del **tema** de la tienda (`getTheme(themeId).defaultPrimaryColor`) como acento; sin sesión, base neutra explícita.
- Console: neutral, densidad alta.
- Commercial: neutra orientada a conversión (CTA `#8E5F67` con texto blanco; `#C09299` como acento).

## Motor OKLCH e injector
- Hex → OKLCH → derivados (hover, subtle, ring, on-primary), ajustando L/C hasta AA (4.5:1 texto, 3:1 UI). Determinista y testeable. Se conserva para temas custom futuros y previews; el storefront no lo alimenta con el color de la tienda.
- Injector SSR: tema + modo → bloque `<style>` con CSS vars en el `<head>`, `color-scheme` incluido. Claro por defecto, oscuro por cookie, resuelto antes del primer pintado (sin FOUC).
- **Sin fallback a un tema por defecto**: tema o color inválido al leer → 500 + log; al escribir → 400.
- WhatsApp y precio con tokens propios y contraste AA. El color del tema nunca degrada la legibilidad.

## Reglas
- Contraste verificado por script en los 10 pares tema/modo (texto, botones, enlaces, foco).
- Fuentes: **3 familias autorizadas para Rosé por decisión del dueño** (issue #6): Fraunces (títulos), Overpass (cuerpo/UI) y Azeret Mono (mono), `font-display: swap`, preload solo de lo que se usa en el primer viewport. El resto de temas mantiene máximo 2 familias y su `--font-mono` de sistema. La marca (commercial/console) mantiene Fraunces + Figtree.
- Afina los temas con la skill `ui-ux-pro-max` (verificada en `skills-lock.json`).
