# apps/web — reglas

Un solo worker con dos superficies: el **storefront** (`slug.tucatalogo.live/`) y el **panel del dueño** (`slug.tucatalogo.live/panel-admin/*`). React Router v8 framework mode. Datos solo por service binding (`packages/api-client`); el navegador nunca llama al API.

## Común
- Resolución de tienda por el `Host`. En dev/local `?siteId` sustituye al host (también en `/panel-admin`); en prod se rechaza con 400 + log. El slug se valida contra los reservados (defensa en profundidad).
- Tema e injector desde el loader con `packages/themes`: CSS vars en el `<head>`, claro por defecto, oscuro por cookie, sin parpadeo. Tema inválido en D1 → 500 + log, nunca un tema por defecto; el color lo define el tema (`store.primary_color` legado no se lee). En storefront el `<head>` lleva `<style data-theme-tokens>`; en `/panel-admin` solo `<style data-admin-tokens>` (`renderAdminCss({ surface: "panel-admin", primaryColor })`), sin `data-theme` ni fuentes decorativas.
- Mobile-first, texto en español, estados de carga, vacío y error en toda pantalla.

## Storefront
- Layout **vitrina** (`layouts/vitrina/*.html` solo como referencia, no se sirve): shell con barra de contacto opcional (`store.address`/`store.phone`; si ambos son null no se renderiza), header sticky con marca, nav Inicio (`/`) y Catálogo (`/catalogo`), buscador global y modo claro/oscuro, y footer sin newsletter ni redes.
- 404 si la tienda no existe, está `suspended` o fue eliminada, sin distinguir el motivo.
- `/` es la home tipo linktree (#10): logo (si hay), nombre, bio (si hay; sin placeholders cuando faltan datos) y botones-enlace apilados de ancho completo en orden de `sortOrder`. Acepta `http://`/`https://` (con `target="_blank"` y `rel="noopener noreferrer"`) y rutas internas `/...` (conservando `?siteId` en dev/local); un esquema peligroso, `//` o `/\` nunca se renderiza. El fondo usa el gradiente `--bg-home` del tema activo (claro/oscuro por SSR). `/productos` responde 301 a `/catalogo` conservando la query; ningún enlace interno genera `/productos`.
- `/catalogo` es la única página de catálogo: búsqueda `q`, filtro de `Categoría` y `Precio máximo` (sidebar sticky ≥1024px y popover Radix en móvil con borrador, Limpiar/Cancelar/Aplicar y badge de filtros activos), orden (`sort`: default/price-asc/price-desc), paginación de 24, grilla 2 columnas móvil / 3 escritorio, estados vacíos (`Esa categoría no existe`, `No encontramos productos`, `Todavía no hay productos publicados`). `Precio máximo` se escribe en unidades de la moneda de la tienda y viaja como `?maxPrice=` en unidad mínima (`42` → `4200`); un `maxPrice` vacío o inválido en la URL se descarta en el frontend y nunca se reenvía al API; un valor inválido en el input muestra error accesible (`aria-invalid`, `aria-describedby`, `role="alert"`; distingue rango y decimales) y no navega; el error se limpia al cambiar la URL del catálogo. Filtrar, ordenar, buscar o limpiar conserva el scroll (`preventScrollReset`; `shouldRevalidate` del root omite revalidar si solo cambia la query del catálogo); la paginación sube al inicio. Requiere JS para la conversión: sin JS el campo no aplica filtro y el resto de la query se conserva. Los filtros, el orden y la página viven en la query GET compartible y conservan `?siteId` en dev/local.
- Producto por slug: carrusel, nombre, precio formateado con la moneda de la tienda y botón de WhatsApp.
- WhatsApp: `https://wa.me/<número>?text=<mensaje>` con la plantilla (`{producto}`, `{precio}`, `{tienda}`), sin inyección. Sin número configurado, no se muestra.
- No renderizar productos con `is_active = 0` o `is_deleted = 1`.
- SEO por tienda y producto: título, metadatos, Open Graph, canonical de `/` (home con bio o descripción por tienda) y de `/catalogo` con filtros, `sitemap.xml` (`/`, `/catalogo`, `/catalogo?category=<slug>`, `/producto/<slug>`) y `robots.txt`. El `noindex` lógico de fuera de producción se aplica igual que en el catálogo.
- Imágenes con dimensiones explícitas y `loading="lazy"` salvo el primer slide. Carruseles y popover usables con teclado y `aria` correcto.
- Lighthouse móvil ≥ 90 en rendimiento y accesibilidad.

## `/panel-admin`
- Rutas de este worker, sin `basename` propio ni worker aparte. Sesión host-only del reino `store`.
- Login (correo + contraseña), "olvidé mi contraseña" y restablecimiento.
- Productos: listado con búsqueda; crear/editar (nombre, precio, categoría, descripción, hasta 8 imágenes con orden); activar/ocultar (`is_active`); eliminación lógica (`is_deleted`).
- Categorías: CRUD con slug único por tienda.
- Hero: hasta 10 slides con imagen desktop y mobile, texto y CTA opcionales (`cta_url` solo http/https); reordenar y activar/desactivar.
- `/panel-admin/enlaces`: CRUD de los enlaces de la home linktree (lista, crear, editar, eliminar con confirmación, reordenar con `sortOrder`), validado con `storeLinkCreateSchema`/`storeLinkUpdateSchema` de `@tucatalogo/types` (rechaza `javascript:`, `data:`, `mailto:`, `//` y `/\`; entrada inválida = 400, nunca 500). Tope 10 del contrato: la UI avisa y deshabilita el alta, y el API responde `LINK_LIMIT_REACHED`.
- `/panel-admin/settings`: datos y logo; bio de la home (`bio`, max 300, vacío = `null`); tema con selector accesible reutilizable (`ThemeSelector`/`ThemePreview` de `@tucatalogo/ui`) y preview aislada por tarjeta (5 temas, el color lo fija el tema; escribe `themeId`, sin color de tienda); moneda; contacto opcional (Dirección max 160, Teléfono max 30, vacío = `null` y se oculta en la barra del storefront); WhatsApp (número y plantilla); suspender tienda; eliminar tienda (contraseña + escribir el slug). La página no inyecta CSS de temas ni `@font-face` decorativas a nivel de página: cada preview declara lo suyo dentro de su contenedor aislado.
- Suspensión: el owner solo reactiva si `suspendedBy = owner`. Si suspendió el console, se muestra el motivo y no se ofrece reactivar. El panel sigue accesible con la tienda suspendida.
- Tema de administración **neutral en todas las rutas** (settings incluida) con el color primario del tema de la tienda como acento puntual (foco, ítem activo, botón primario); sin sesión, base neutra explícita `PANEL_BASE_ACCENT`; no hereda la tipografía decorativa del storefront.
- Imágenes: valida 2 MB y normaliza en el navegador a WebP full 1600 + thumb 600, sin EXIF, antes de subir; la api revalida.
- Formularios con los schemas Zod compartidos, errores accesibles, confirmación explícita en acciones destructivas.
