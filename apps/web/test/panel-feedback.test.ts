import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  isInfrastructureFailure,
  panelErrorCopy,
  panelSuccessCopy,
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
