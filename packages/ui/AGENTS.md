# packages/ui — reglas

Componentes globales con Radix + CVA + Tailwind v4.

- Los componentes consumen solo variables CSS (tokens semánticos de `packages/themes`). Nada de colores, radios ni fuentes fijos.
- Contraste WCAG AA, mobile-first, accesibles por teclado.
- Los componentes compuestos (como `Select`) se importan como **un único componente** desde `@tucatalogo/ui`, pasando `items` y props (`value`, `defaultValue`, `onValueChange`, `onClick`, `placeholder`, etc.) por parámetro. Las primitivas internas de Radix quedan encapsuladas aquí y no se importan desde las apps.
- Cada componente contempla sus estados (deshabilitado, cargando, error) cuando aplica.
