import { describe, expect, it } from "vitest";

import {
  MEMBER_ERROR_REASONS,
  memberInviteCreateSchema,
  type SlugCheckReason,
} from "@tucatalogo/types";

import {
  defaultErrorCopy,
  reasonField,
  resolveConsoleApiError,
  resolveErrorCopy,
  resolveFieldErrors,
  resolveSignupApiError,
  resolveSlugCheckCopy,
  resolveSuccessCopy,
} from "../src/libs/error-copy";

/** Copia literal de los mapas locales que existían antes de #59 (contrato de textos). */
const WEB_ERRORS: Record<string, string> = {
  VALIDATION_ERROR: "Revisa los datos del formulario.",
  UNAUTHORIZED: "Tu sesión caducó. Vuelve a iniciar sesión.",
  INVALID_CREDENTIALS: "Email o contraseña incorrectos.",
  FORBIDDEN: "No tienes permiso para esta acción.",
  STORE_MISMATCH: "Ese email no es el dueño de esta tienda.",
  STORE_SUSPENDED_BY_ADMIN:
    "La tienda fue suspendida por el equipo de TuCatálogo. No puedes reactivarla desde el panel.",
  NOT_FOUND: "No encontramos el elemento que buscabas.",
  CONFLICT: "Los datos coinciden con otro elemento existente.",
  GONE: "Este recurso ya no está disponible.",
  RATE_LIMITED: "Demasiados intentos. Espera unos minutos antes de volver a probar.",
  INTERNAL: "El servicio no está disponible en este momento. Inténtalo de nuevo.",
  STORAGE_ERROR: "El servicio de imágenes no está disponible en este momento.",
  SERVICE_UNAVAILABLE: "El servicio no está disponible en este momento. Inténtalo de nuevo.",
  SLUG_TAKEN: "Ese identificador ya está en uso.",
  CATEGORY_SLUG_TAKEN: "Esa categoría ya existe en tu tienda.",
  PRODUCT_SLUG_TAKEN: "Ese identificador de producto ya está en uso.",
  EMAIL_TAKEN: "Ese correo ya está registrado.",
  CATEGORY_NOT_FOUND: "La categoría seleccionada no existe.",
  THEME_UNAVAILABLE: "El tema seleccionado no está disponible.",
  INVALID_PASSWORD: "La contraseña no es correcta.",
  CONFIRM_SLUG_MISMATCH: "El identificador no coincide con el de tu tienda.",
  LINK_LIMIT_REACHED: "No puedes tener más de 10 enlaces.",
  IMAGE_TYPE_INVALID: "La imagen debe llegar en formato WebP.",
  IMAGE_MISSING: "Falta la imagen.",
  IMAGE_TOO_LARGE: "La imagen supera el máximo de 2 MB.",
  IMAGE_DIMENSIONS_INVALID: "Las dimensiones de la imagen no son válidas.",
  IMAGE_LIMIT_REACHED: "Ya alcanzaste el máximo de imágenes.",
  HERO_LIMIT_REACHED: "Alcanzaste el máximo de slides.",
  HERO_CTA_INCOMPLETE: "El botón necesita texto y enlace, o ninguno de los dos.",
  REORDER_MISMATCH: "El orden cambió mientras editabas. Recarga e inténtalo de nuevo.",
  OTP_COOLDOWN: "Espera un momento antes de pedir otro código.",
  RESET_LINK_INVALID: "El enlace no es válido o caducó. Pide uno nuevo.",
  MISSING_ID: "No encontramos el elemento.",
  CONFIRM_REQUIRED: "Marca la confirmación para continuar.",
  REORDER_EXTREME: "El elemento ya está en el extremo.",
  UNKNOWN_INTENT: "Acción no reconocida.",
};

const WEB_SUCCESS: Record<string, string> = {
  "store-saved": "Datos de la tienda guardados.",
  "logo-updated": "Logo actualizado.",
  "logo-deleted": "Logo eliminado.",
  "store-suspended": "La tienda quedó suspendida. El catálogo público muestra 404.",
  "store-reactivated": "La tienda volvió a estar activa.",
  "product-created": "Producto creado.",
  "product-updated": "Producto actualizado.",
  "product-deleted": "Producto eliminado del catálogo.",
  "product-status": "Visibilidad del producto actualizada.",
  "product-reordered": "Orden de productos actualizado.",
  "image-uploaded": "Imagen añadida.",
  "image-deleted": "Imagen eliminada.",
  "image-updated": "Texto alternativo actualizado.",
  "images-reordered": "Orden de imágenes actualizado.",
  "category-created": "Categoría creada.",
  "category-updated": "Categoría actualizada.",
  "category-deleted": "Categoría eliminada. Sus productos quedaron sin categoría.",
  "category-reordered": "Orden de categorías actualizado.",
  "hero-created": "Slide añadido al hero.",
  "hero-updated": "Slide actualizado.",
  "hero-deleted": "Slide eliminado.",
  "hero-reordered": "Orden del hero actualizado.",
  "hero-images-updated": "Imágenes del slide reemplazadas.",
  "link-created": "Enlace añadido a la página de inicio.",
  "link-updated": "Enlace actualizado.",
  "link-deleted": "Enlace eliminado.",
  "link-reordered": "Orden de los enlaces actualizado.",
  "password-reset": "Contraseña actualizada. Inicia sesión con la nueva.",
  "forgot-sent":
    "Si ese correo tiene una cuenta en esta tienda, recibirás un enlace para restablecer la contraseña. El enlace caduca en 30 minutos.",
};

const COMMERCIAL_SLUG_REASONS: Record<string, string> = {
  empty: "Escribe el identificador de tu tienda.",
  format: "Solo minúsculas, números y guiones; entre 2 y 63 caracteres, sin guion al final.",
  reserved: "Ese identificador está reservado. Prueba con otro.",
  taken: "Ese identificador ya está en uso. Prueba con otro.",
  quarantined: "Ese identificador no estará libre hasta dentro de un tiempo. Prueba con otro.",
};

const COMMERCIAL_REASONS: Record<string, string> = {
  SLUG_TAKEN: "Ese identificador acaba de ocuparse. Prueba con otro.",
  SLUG_RESERVED: "Ese identificador está reservado. Prueba con otro.",
  SLUG_QUARANTINED:
    "Ese identificador no estará libre hasta dentro de un tiempo (90 días tras borrar una tienda). Prueba con otro.",
  SLUG_FORMAT: "El identificador solo admite minúsculas, números y guiones.",
  STORE_SLUG_INVALID: "El identificador no es válido. Revisa el formato.",
  EMAIL_TAKEN: "Ese email ya tiene una cuenta. Inicia sesión en tu panel o usa otro email.",
  OTP_INVALID: "El código no es correcto. Revisa los 6 dígitos.",
  OTP_EXPIRED: "El código caducó. Pide uno nuevo.",
  OTP_ATTEMPTS_EXHAUSTED: "Agotaste los intentos de este código. Pide uno nuevo.",
  OTP_COOLDOWN: "Espera unos segundos antes de pedir otro código.",
  TURNSTILE_FAILED: "No pudimos verificar que no eres un robot. Vuelve a intentarlo.",
  THEME_UNAVAILABLE: "Ese tema no está disponible. Elige otro.",
  CONFIG_MISSING: "El registro no está disponible ahora mismo. Inténtalo más tarde.",
};

const COMMERCIAL_REASON_FIELDS: Record<string, string> = {
  SLUG_TAKEN: "slug",
  SLUG_RESERVED: "slug",
  SLUG_QUARANTINED: "slug",
  SLUG_FORMAT: "slug",
  STORE_SLUG_INVALID: "slug",
  EMAIL_TAKEN: "email",
  OTP_INVALID: "code",
  OTP_EXPIRED: "code",
  OTP_ATTEMPTS_EXHAUSTED: "code",
  TURNSTILE_FAILED: "turnstileToken",
  THEME_UNAVAILABLE: "theme",
};

const COMMERCIAL_CODES: Record<string, string> = {
  RATE_LIMITED: "Hiciste demasiadas solicitudes. Espera un minuto y vuelve a intentarlo.",
  SERVICE_UNAVAILABLE: "El registro no está disponible ahora mismo. Inténtalo más tarde.",
};

/** Textos que la consola mostraba desde `AUTH_MESSAGES`/`CATALOG_MESSAGES`/`error-handler` del API. */
const CONSOLE_ERRORS: Record<string, string> = {
  UNAUTHORIZED: "Inicia sesión para continuar.",
  INVALID_CREDENTIALS: "Email o contraseña incorrectos.",
  STORE_MISMATCH: "No tienes acceso a esta tienda.",
  NOT_FOUND: "Recurso no encontrado.",
  GONE: "El alta inicial ya se completó.",
  RATE_LIMITED: "Demasiados intentos. Inténtalo más tarde.",
  INTERNAL: "Error interno. Inténtalo de nuevo.",
  STORAGE_ERROR: "No pudimos guardar los archivos. Inténtalo de nuevo.",
  SERVICE_UNAVAILABLE: "Configuración incompleta en el servidor.",
  CATEGORY_NOT_FOUND: "La categoría no existe.",
  VALIDATION_ERROR: "Revisa los datos del formulario.",
  INVALID_PASSWORD: "La contraseña no es correcta.",
  CONFIRM_SLUG_MISMATCH: "El identificador no coincide con el de la tienda.",
  STORE_SLUG_MISSING: "Falta el identificador de la tienda.",
  STORE_SLUG_INVALID: "El identificador de la tienda no es válido.",
  STORE_NOT_FOUND: "La tienda no existe.",
  CONSOLE_STORE_NOT_FOUND: "La tienda no existe.",
  CONFIG_MISSING: "Configuración incompleta en el servidor.",
  RESET_TOKEN_INVALID: "El enlace no es válido o caducó. Pide uno nuevo.",
  INIT_CONSUMED: "El alta inicial ya se completó.",
  TWO_FACTOR_REQUIRED: "Falta el segundo factor.",
  TWO_FACTOR_INVALID: "El código de verificación no es válido.",
  TWO_FACTOR_ALREADY_ENABLED: "El 2FA ya está activo.",
  TWO_FACTOR_NOT_ENABLED: "La autenticación en dos pasos no está activa.",
  TWO_FACTOR_SETUP_REQUIRED: "Primero inicia la configuración del autenticador.",
  ENROLLMENT_TOKEN_INVALID: "El proceso de alta del 2FA caducó. Vuelve a empezar.",
};

describe("mapa único de copy de errores por code/reason", () => {
  it("web: cada code/reason del mapa local produce exactamente el mismo texto", () => {
    for (const [key, expected] of Object.entries(WEB_ERRORS)) {
      expect(resolveErrorCopy({ app: "web", code: key }), `code ${key}`).toBe(expected);
      expect(resolveErrorCopy({ app: "web", reason: key }), `reason ${key}`).toBe(expected);
    }
    expect(resolveErrorCopy({ app: "web", code: "CONFLICT", reason: "SLUG_TAKEN" })).toBe(
      "Ese identificador ya está en uso.",
    );
    expect(resolveErrorCopy({ app: "web", code: "CONFLICT", reason: "LINK_LIMIT_REACHED" })).toBe(
      "No puedes tener más de 10 enlaces.",
    );
  });

  it("web: cada code de éxito produce exactamente el mismo texto", () => {
    for (const [code, expected] of Object.entries(WEB_SUCCESS)) {
      expect(resolveSuccessCopy(code), code).toBe(expected);
    }
    expect(resolveSuccessCopy("desconocido")).toBeNull();
    expect(resolveSuccessCopy(null)).toBeNull();
  });

  it("commercial: cada reason, code y motivo de slug-check conserva su texto exacto", () => {
    for (const [reason, expected] of Object.entries(COMMERCIAL_SLUG_REASONS)) {
      expect(resolveSlugCheckCopy(reason as SlugCheckReason), reason).toBe(expected);
    }
    for (const [reason, expected] of Object.entries(COMMERCIAL_REASONS)) {
      expect(resolveErrorCopy({ app: "commercial", reason }), `reason ${reason}`).toBe(expected);
    }
    for (const [code, expected] of Object.entries(COMMERCIAL_CODES)) {
      expect(resolveErrorCopy({ app: "commercial", code }), `code ${code}`).toBe(expected);
    }
    for (const [reason, field] of Object.entries(COMMERCIAL_REASON_FIELDS)) {
      expect(reasonField(reason), `field ${reason}`).toBe(field);
    }
    expect(reasonField("OTP_COOLDOWN")).toBeUndefined();
    expect(reasonField(null)).toBeUndefined();
  });

  it("console: cada code/reason conserva el texto en español que mostraba el API", () => {
    for (const [key, expected] of Object.entries(CONSOLE_ERRORS)) {
      expect(resolveErrorCopy({ app: "console", code: key }), `code ${key}`).toBe(expected);
      expect(resolveErrorCopy({ app: "console", reason: key }), `reason ${key}`).toBe(expected);
    }
  });

  it("commercial: describe el error igual que el mapa local, incluido alias de campo y espera", () => {
    const described = resolveSignupApiError({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "No debe verse este mensaje crudo",
      reason: "TURNSTILE_FAILED",
      details: [{ path: "turnstileToken", message: "Verifica que no eres un robot." }],
    });
    expect(described.message).toBe(
      "No pudimos verificar que no eres un robot. Vuelve a intentarlo.",
    );
    expect(described.errors.turnstileToken).toBe("Verifica que no eres un robot.");
    expect(described.reason).toBe("TURNSTILE_FAILED");

    const theme = resolveSignupApiError({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "crudo",
      reason: "THEME_UNAVAILABLE",
      details: [{ path: "themeId", message: "Tema desconocido" }],
    });
    expect(theme.errors.theme).toBe("Tema desconocido");
    expect(theme.message).toBe("Ese tema no está disponible. Elige otro.");

    const cooldown = resolveSignupApiError({
      status: 429,
      code: "RATE_LIMITED",
      message: "Too many requests",
      reason: "OTP_COOLDOWN",
    });
    expect(cooldown.retryAfterSeconds).toBe(60);
    expect(cooldown.message).toBe("Espera unos segundos antes de pedir otro código.");
  });

  it("console: FORBIDDEN sin motivo usa el fallback de la ruta y no el copy de web", () => {
    expect(resolveErrorCopy({ app: "console", code: "FORBIDDEN" })).toBe(
      "No pudimos completar la solicitud. Inténtalo de nuevo.",
    );
    expect(
      resolveConsoleApiError(
        { status: 403, code: "FORBIDDEN" },
        "No pudimos iniciar la configuración del autenticador.",
      ),
    ).toBe("No pudimos iniciar la configuración del autenticador.");
  });

  it("console: añade la espera del Retry-After en 429 sobre el copy mapeado", () => {
    expect(
      resolveConsoleApiError({
        status: 429,
        code: "RATE_LIMITED",
        retryAfterSeconds: 42,
      }),
    ).toBe("Demasiados intentos. Inténtalo más tarde. Vuelve a intentarlo en 42 s.");
    expect(resolveConsoleApiError({ status: 429, code: "RATE_LIMITED" })).toBe(
      "Demasiados intentos. Inténtalo más tarde.",
    );
  });

  it("code desconocido cae al copy genérico de la app, ignora el mensaje crudo y no lanza", () => {
    expect(
      resolveErrorCopy({
        app: "web",
        code: "CODIGO_RARO",
        fallback: undefined,
      }),
    ).toBe("No pudimos completar la acción. Inténtalo de nuevo.");
    expect(defaultErrorCopy("console")).toBe("No pudimos completar la solicitud. Inténtalo de nuevo.");
    expect(defaultErrorCopy("commercial")).toBe(
      "No pudimos completar la solicitud. Inténtalo de nuevo.",
    );

    const raw = resolveSignupApiError({
      status: 418,
      code: "CODIGO_RARO",
      message: "D1_ERROR: secreto interno",
    });
    expect(raw.message).toBe("No pudimos completar la solicitud. Inténtalo de nuevo.");
    expect(raw.message).not.toContain("D1_ERROR");

    expect(
      resolveConsoleApiError({
        status: 400,
        code: "CODIGO_RARO",
        retryAfterSeconds: 2,
      }),
    ).toBe("No pudimos completar la solicitud. Inténtalo de nuevo.");
    expect(resolveConsoleApiError(null, "Fallo controlado")).toBe("Fallo controlado");
  });

  it("resuelve fieldErrors por campo con su mensaje y nunca usa la clave como texto", () => {
    const errors = resolveFieldErrors({
      fieldErrors: { slug: "Ese slug ya está ocupado.", empty: "" },
      details: [{ path: "slug", message: "Duplicado" }, { path: "email", message: "Email inválido" }],
    });
    expect(errors).toEqual({
      slug: "Ese slug ya está ocupado.",
      email: "Email inválido",
    });
    expect(Object.values(errors)).not.toContain("slug");
    expect(Object.keys(errors)).not.toContain("empty");

    const aliased = resolveFieldErrors({
      details: [{ path: "themeId", message: "Tema desconocido" }],
      aliases: { themeId: "theme" },
    });
    expect(aliased).toEqual({ theme: "Tema desconocido" });
  });
});

describe("store members and invitations copy (E03)", () => {
  const EXPECTED_MEMBER_REASONS: Record<string, string> = {
    INVITATION_INVALID: "La invitación no es válida. Pide una nueva al dueño de la tienda.",
    INVITATION_EXPIRED: "La invitación caducó. Pide al dueño de la tienda que la reenvíe.",
    INVITATION_ALREADY_USED: "Esta invitación ya fue usada. Inicia sesión con tu cuenta.",
    INVITATION_REVOKED: "Esta invitación fue cancelada por el dueño de la tienda.",
    INVITATION_NOT_FOUND: "No encontramos esa invitación.",
    INVITATION_PENDING: "Ya existe una invitación pendiente para ese correo.",
    EMAIL_BELONGS_TO_OTHER_STORE: "Ese correo ya pertenece a otra tienda. Usa otro correo.",
    ALREADY_STORE_MEMBER: "Esa persona ya forma parte del equipo de esta tienda.",
    ROLE_FORBIDDEN: "Tu rol no tiene permiso para realizar esta acción.",
    MEMBER_NOT_FOUND: "No encontramos a ese miembro en la tienda.",
    OWNER_ROLE_IMMUTABLE: "No puedes modificar ni expulsar al dueño de la tienda.",
  };

  const EXPECTED_MEMBER_SUCCESS: Record<string, string> = {
    "member-invited": "Invitación enviada.",
    "invitation-resent": "Invitación reenviada.",
    "invitation-revoked": "Invitación cancelada.",
    "invitation-accepted": "Invitación aceptada. Ya tienes acceso al panel.",
    "member-role-updated": "Rol del miembro actualizado.",
    "member-removed": "Miembro expulsado de la tienda.",
  };

  it("resolves every member/invitation error reason for web and gives reason priority over code", () => {
    for (const reason of Object.values(MEMBER_ERROR_REASONS)) {
      const resolved = resolveErrorCopy({ app: "web", reason });
      expect(resolved, reason).toBe(EXPECTED_MEMBER_REASONS[reason]);
      expect(resolved, reason).not.toBe(defaultErrorCopy("web"));
    }

    expect(resolveErrorCopy({ app: "web", code: "FORBIDDEN", reason: "ROLE_FORBIDDEN" })).toBe(
      EXPECTED_MEMBER_REASONS.ROLE_FORBIDDEN,
    );
    expect(
      resolveErrorCopy({
        app: "web",
        code: "CONFLICT",
        reason: "EMAIL_BELONGS_TO_OTHER_STORE",
      }),
    ).toBe(EXPECTED_MEMBER_REASONS.EMAIL_BELONGS_TO_OTHER_STORE);
    expect(
      resolveErrorCopy({ app: "web", code: "CONFLICT", reason: "ALREADY_STORE_MEMBER" }),
    ).toBe(EXPECTED_MEMBER_REASONS.ALREADY_STORE_MEMBER);
    expect(resolveErrorCopy({ app: "web", code: "GONE", reason: "INVITATION_EXPIRED" })).toBe(
      EXPECTED_MEMBER_REASONS.INVITATION_EXPIRED,
    );
  });

  it("resolves every member/invitation success code via resolveSuccessCopy", () => {
    for (const [code, expected] of Object.entries(EXPECTED_MEMBER_SUCCESS)) {
      expect(resolveSuccessCopy(code), code).toBe(expected);
    }
  });

  it("maps memberInviteCreateSchema validation issues to Spanish fieldErrors", () => {
    const parsed = memberInviteCreateSchema.safeParse({
      email: "bad-email",
      role: "owner",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        path: issue.path.map((segment) => String(segment)).join("."),
        message: issue.message,
      }));
      const fieldErrors = resolveFieldErrors({ details });
      expect(fieldErrors).toEqual({
        email: "Introduce un email válido",
        role: "El rol debe ser editor o lector",
      });
    }
  });
});
