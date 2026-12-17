import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import panelFeedbackSource from "../app/lib/panel-feedback.ts?raw";

import {
  isInfrastructureFailure,
  mutationFeedbackFor,
  panelErrorCopy,
  panelSuccessCopy,
  panelToastFor,
  panelToastId,
  selectLatestFeedbackSource,
  toastForFeedback,
  useMutationFeedback,
  type PanelActionData,
} from "../app/lib/panel-feedback";

describe("copy de feedback del panel por code", () => {
  it("traduce errores por code/reason sin usar mensajes crudos del API", () => {
    expect(panelErrorCopy("VALIDATION_ERROR")).toBe("Revisa los datos del formulario.");
    expect(panelErrorCopy("CONFLICT", "SLUG_TAKEN")).toBe("Ese identificador ya está en uso.");
    expect(panelErrorCopy("CONFLICT", "LINK_LIMIT_REACHED")).toBe(
      "No puedes tener más de 10 enlaces.",
    );
    expect(panelErrorCopy("RATE_LIMITED")).toContain("Demasiados intentos");
    expect(panelErrorCopy("CODIGO_RARO")).toBe(
      "No pudimos completar la acción. Inténtalo de nuevo.",
    );
  });

  it("resuelve mensajes de éxito por code", () => {
    expect(panelSuccessCopy("product-created")).toBe("Producto creado.");
    expect(panelSuccessCopy("product-status")).toBe("Visibilidad del producto actualizada.");
    expect(panelSuccessCopy("product-reordered")).toBe("Orden de productos actualizado.");
    expect(panelSuccessCopy("category-reordered")).toBe("Orden de categorías actualizado.");
    expect(panelSuccessCopy("hero-created")).toBe("Slide añadido al hero.");
    expect(panelSuccessCopy("link-deleted")).toBe("Enlace eliminado.");
    expect(panelSuccessCopy("desconocido")).toBeNull();
  });

  it("distingue fallo de infraestructura de validación", () => {
    expect(isInfrastructureFailure({ ok: false, code: "SERVICE_UNAVAILABLE", status: 503 })).toBe(true);
    expect(isInfrastructureFailure({ ok: false, code: "INTERNAL", status: 500 })).toBe(true);
    expect(isInfrastructureFailure({ ok: false, code: "VALIDATION_ERROR", status: 400 })).toBe(false);
    expect(isInfrastructureFailure({ ok: false, code: "FORBIDDEN", status: 403 })).toBe(false);
    expect(isInfrastructureFailure({ ok: true, code: "product-status" })).toBe(false);
  });

  it("el éxito se resuelve solo por code/mapa o successMessage explícito, nunca por data.message", () => {
    const raw = mutationFeedbackFor({
      ok: true,
      message: "mensaje crudo del servidor",
    });
    expect(raw.message).toBeNull();

    const mapped = mutationFeedbackFor({ ok: true, code: "product-status" });
    expect(mapped.message).toBe("Visibilidad del producto actualizada.");

    const explicit = mutationFeedbackFor(
      { ok: true, message: "mensaje crudo del servidor" },
      { successMessage: "Guardado correctamente." },
    );
    expect(explicit.message).toBe("Guardado correctamente.");
  });

  it("elige el feedback de la respuesta más reciente: fetcher éxito → Form error y viceversa", () => {
    const fetcherSuccess: PanelActionData = { ok: true, code: "product-status" };
    const formError: PanelActionData = {
      ok: false,
      intent: "delete",
      code: "VALIDATION_ERROR",
      status: 400,
      fieldErrors: { confirm: "Falta confirmar." },
    };
    const fetcherReorder: PanelActionData = { ok: true, code: "product-reordered" };

    let selected = selectLatestFeedbackSource(
      { action: undefined, fetcher: undefined, active: undefined },
      undefined,
      fetcherSuccess,
    );
    expect(selected.data).toBe(fetcherSuccess);
    expect(mutationFeedbackFor(selected.data)).toMatchObject({
      tone: "success",
      message: "Visibilidad del producto actualizada.",
    });

    // Llega una acción de <Form> (error) después del éxito del fetcher.
    selected = selectLatestFeedbackSource(selected, formError, fetcherSuccess);
    expect(selected.data).toBe(formError);
    expect(mutationFeedbackFor(selected.data)).toMatchObject({
      tone: "danger",
      message: "Revisa los datos del formulario.",
      fieldErrors: { confirm: "Falta confirmar." },
    });

    // Vuelve una respuesta del fetcher después del error de <Form>.
    selected = selectLatestFeedbackSource(selected, formError, fetcherReorder);
    expect(selected.data).toBe(fetcherReorder);
    expect(mutationFeedbackFor(selected.data)).toMatchObject({
      tone: "success",
      message: "Orden de productos actualizado.",
    });

    // Y al revés: error de <Form> primero, luego éxito del fetcher, luego error de <Form>.
    const actionError: PanelActionData = {
      ok: false,
      intent: "delete-store",
      code: "FORBIDDEN",
      reason: "INVALID_PASSWORD",
      status: 403,
      fieldErrors: { password: "La contraseña no es correcta." },
    };
    let reverse = selectLatestFeedbackSource(
      { action: undefined, fetcher: undefined, active: undefined },
      actionError,
      undefined,
    );
    expect(reverse.data).toBe(actionError);
    expect(mutationFeedbackFor(reverse.data)).toMatchObject({
      tone: "danger",
      message: "La contraseña no es correcta.",
    });

    reverse = selectLatestFeedbackSource(reverse, actionError, fetcherSuccess);
    expect(reverse.data).toBe(fetcherSuccess);
    expect(mutationFeedbackFor(reverse.data).tone).toBe("success");

    const secondActionError: PanelActionData = {
      ok: false,
      intent: "delete-store",
      code: "CONFLICT",
      status: 409,
      fieldErrors: {},
    };
    reverse = selectLatestFeedbackSource(reverse, secondActionError, fetcherSuccess);
    expect(reverse.data).toBe(secondActionError);
    expect(mutationFeedbackFor(reverse.data).tone).toBe("danger");
  });
});

describe("toast de Sonner del panel (#101)", () => {
  it("éxito por code dispara toast.success con el copy del mapa y un id estable", () => {
    const toast = panelToastFor({ ok: true, code: "product-created" });

    expect(toast).toMatchObject({ tone: "success", message: "Producto creado." });
    expect(toast?.id).toBeTruthy();
    expect(panelToastFor({ ok: true, code: "product-created" })?.id).toBe(toast?.id);
    expect(panelToastFor({ ok: true, code: "product-updated" })?.id).not.toBe(toast?.id);
  });

  it("dos respuestas consecutivas con el mismo texto comparten id (se reemplazan, sin apilado)", () => {
    const first = panelToastFor({ ok: true, code: "product-status" });
    const second = panelToastFor({ ok: true, code: "product-status" });

    expect(first).toEqual(second);
    expect(panelToastId("success", "Visibilidad del producto actualizada.")).toBe(first?.id);
  });

  it("error sin fieldErrors muestra toast.error con panelErrorCopy y nunca data.message", () => {
    const toast = panelToastFor({
      ok: false,
      code: "SERVICE_UNAVAILABLE",
      status: 503,
      message: "mensaje crudo del servidor",
    } as PanelActionData);

    expect(toast).toMatchObject({
      tone: "danger",
      message: panelErrorCopy("SERVICE_UNAVAILABLE"),
    });
    expect(toast?.message).not.toContain("mensaje crudo");
  });

  it("error de validación con fieldErrors NO dispara toast (sigue inline)", () => {
    expect(
      panelToastFor({
        ok: false,
        code: "VALIDATION_ERROR",
        status: 400,
        fieldErrors: { slug: "Ese slug ya está ocupado." },
      }),
    ).toBeNull();
  });

  it("si el consumidor no pinta fieldErrors, el toast no se suprime", () => {
    const data: PanelActionData = {
      ok: false,
      intent: "create-hero",
      code: "HERO_CTA_INCOMPLETE",
      status: 400,
      fieldErrors: { ctaUrl: "El botón necesita texto y enlace, o ninguno de los dos." },
    };
    expect(panelToastFor(data)).toBeNull();
    expect(panelToastFor(data, { fieldErrorsPainted: false })).toMatchObject({
      tone: "danger",
      message: panelErrorCopy("HERO_CTA_INCOMPLETE"),
    });
  });

  it("respeta la supresión (product-form/settings-form con showInlineError)", () => {
    const success = mutationFeedbackFor({ ok: true, code: "store-saved" });
    expect(toastForFeedback(success)).toMatchObject({ tone: "success", message: "Datos de la tienda guardados." });
    expect(toastForFeedback(success, { suppress: true })).toBeNull();
    expect(panelToastFor({ ok: true, code: "store-saved" }, { suppressToast: true })).toBeNull();
  });

  it("sin respuesta o sin copy no hay toast", () => {
    expect(panelToastFor(undefined)).toBeNull();
    expect(panelToastFor({ ok: true, message: "crudo" })).toBeNull();
  });

  it("el disparo usa toast.success/toast.error de Sonner y se hace una vez por respuesta", () => {
    expect(panelFeedbackSource).toContain('from "sonner"');
    expect(panelFeedbackSource).toContain("toast.success(");
    expect(panelFeedbackSource).toContain("toast.error(");
    expect(panelFeedbackSource).toContain("data === seen.current");
    expect(panelFeedbackSource).toContain("suppressToast");
    expect(panelFeedbackSource).not.toContain("export function PanelToast");
    expect(panelFeedbackSource).not.toContain("<PanelToast");
  });
});

function FeedbackProbe({ data }: { data: PanelActionData | undefined }) {
  const feedback = useMutationFeedback(data);
  return createElement(
    "div",
    {
      "data-tone": feedback.tone,
      "data-infra": String(feedback.isInfrastructure),
      "data-fields": Object.keys(feedback.fieldErrors).join(","),
    },
    feedback.message ? createElement("p", null, feedback.message) : null,
  );
}

function renderFeedback(data: PanelActionData | undefined): string {
  return renderToStaticMarkup(createElement(FeedbackProbe, { data }));
}

describe("useMutationFeedback", () => {
  it("muestra el éxito una sola vez por respuesta", () => {
    const html = renderFeedback({ ok: true, code: "product-status" });
    expect(html.match(/Visibilidad del producto actualizada\./g)).toHaveLength(1);
    expect(html).toContain('data-tone="success"');
    expect(html).toContain('data-infra="false"');
  });

  it("muestra error por code y fieldErrors por campo", () => {
    const html = renderFeedback({
      ok: false,
      code: "VALIDATION_ERROR",
      status: 400,
      fieldErrors: { slug: "Ese slug ya está ocupado." },
    });
    expect(html).toContain("Revisa los datos del formulario.");
    expect(html).toContain('data-fields="slug"');
    expect(html).toContain('data-tone="danger"');
    expect(html).toContain('data-infra="false"');
  });

  it("marca infraestructura con copy distinto al de validación", () => {
    const html = renderFeedback({ ok: false, code: "SERVICE_UNAVAILABLE", status: 503 });
    expect(html).toContain("El servicio no está disponible en este momento.");
    expect(html).toContain('data-infra="true"');
  });
});
