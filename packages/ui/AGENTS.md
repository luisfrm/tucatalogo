# packages/ui — reglas

Componentes globales con Radix + CVA + Tailwind v4.

- Los componentes consumen solo variables CSS (tokens semánticos de `packages/themes`). Nada de colores, radios ni fuentes fijos.
- `ThemePreview` y `ThemeSelector` son la única vía para previsualizar un tema de tienda: emiten las variables + fuentes de su tema con `renderThemePreviewCss` dentro de un contenedor aislado (`data-theme`, `data-color-mode`, `isolation: isolate`), nunca como hoja global. `ThemeSelector` usa radios nativos en `fieldset`/`legend`, foco visible y textos en español; escribe `themeId`, no color.
- Contraste WCAG AA, mobile-first, accesibles por teclado.
- Los componentes compuestos (como `Select`) se importan como **un único componente** desde `@tucatalogo/ui`, pasando `items` y props (`value`, `defaultValue`, `onValueChange`, `onClick`, `placeholder`, etc.) por parámetro. Las primitivas internas de Radix quedan encapsuladas aquí y no se importan desde las apps.
- Cada componente contempla sus estados (deshabilitado, cargando, error) cuando aplica.
- `ResponsiveModal` es el modal responsive sobre `@radix-ui/react-dialog`: bottom sheet con handle y drag-to-close (umbral ~120px, snap-back) en móvil y diálogo centrado en escritorio. La variante se resuelve con CSS (`lg:`, sin `window` en el render inicial ni detección de viewport en SSR) y declara `aria-modal="true"` con `DialogTitle`/`aria-label`.
