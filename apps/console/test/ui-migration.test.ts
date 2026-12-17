import { Button } from "@tucatalogo/ui";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { ConfirmDialog } from "../app/components/confirm-dialog";
import confirmDialogSource from "../app/components/confirm-dialog.tsx?raw";
import { TextAreaField } from "../app/components/field";
import fieldSource from "../app/components/field.tsx?raw";
import forgotPasswordSource from "../app/routes/forgot-password.tsx?raw";
import initSource from "../app/routes/init.tsx?raw";
import loginSource from "../app/routes/login.tsx?raw";
import resetPasswordSource from "../app/routes/reset-password.tsx?raw";
import settingsSource from "../app/routes/settings.tsx?raw";
import storeDetailSource from "../app/routes/store-detail.tsx?raw";
import twoFactorSource from "../app/routes/two-factor.tsx?raw";
import consoleDeleteSpec from "../../../e2e/tests/console-delete.spec.ts?raw";

function renderWithRouter(element: React.ReactElement): string {
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: ["/tiendas/store-1"],
  });
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

describe("ConfirmDialog sobre Dialog de packages/ui", () => {
  it("usa Dialog de ui sin <dialog> nativo ni dialogRef/showModal/close", () => {
    expect(confirmDialogSource).toContain("Dialog");
    expect(confirmDialogSource).toContain("DialogTrigger");
    expect(confirmDialogSource).toContain("DialogContent");
    expect(confirmDialogSource).toContain("DialogTitle");
    expect(confirmDialogSource).toContain("DialogDescription");
    expect(confirmDialogSource).not.toMatch(/<dialog[\s>]/);
    expect(confirmDialogSource).not.toContain("dialogRef");
    expect(confirmDialogSource).not.toContain("showModal");
    expect(confirmDialogSource).not.toContain(".close(");
    expect(confirmDialogSource).not.toMatch(/<button[\s>]/);
  });

  it("conserva aria-labelledby/describedby, Form post con intent e intent oculto", () => {
    expect(confirmDialogSource).toContain("aria-labelledby={titleId}");
    expect(confirmDialogSource).toContain("aria-describedby={descriptionId}");
    expect(confirmDialogSource).toContain('<Form method="post"');
    expect(confirmDialogSource).toContain('name="intent"');
    expect(confirmDialogSource).toContain("value={intent}");
    expect(confirmDialogSource).toContain("DialogClose");
    expect(confirmDialogSource).toContain("Cancelar");
  });

  it("disparador secondary y submit con la variante, el submitLabel y loading", () => {
    expect(confirmDialogSource).toMatch(
      /<Button[^>]*variant="secondary"[^>]*size="sm"[^>]*>\s*\{triggerLabel\}/s,
    );
    expect(confirmDialogSource).toMatch(
      /<Button[^>]*type="submit"[^>]*variant=\{variant\}[^>]*loading=\{busy\}[^>]*>\s*\{submitLabel\}/s,
    );
    expect(confirmDialogSource).not.toContain("Procesando…");
  });

  it("SSR pinta el disparador accesible sin elemento <dialog>", () => {
    const html = renderWithRouter(
      createElement(ConfirmDialog, {
        intent: "delete",
        triggerLabel: "Eliminar tienda",
        title: "Eliminar mi tienda",
        description: "Esta acción es definitiva.",
        submitLabel: "Eliminar definitivamente",
        variant: "danger",
      }),
    );

    expect(html).toContain("Eliminar tienda");
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("<dialog");
  });

  it("store-detail lo sigue usando en los dos sitios (suspend y delete) sin cambios de props", () => {
    expect(storeDetailSource.match(/<ConfirmDialog/g)?.length).toBe(2);
    expect(storeDetailSource).toContain('intent="suspend"');
    expect(storeDetailSource).toContain('intent="delete"');
    expect(storeDetailSource).toContain('submitLabel="Suspender"');
    expect(storeDetailSource).toContain('submitLabel="Eliminar definitivamente"');
  });

  it("el e2e de borrado sigue siendo coherente con el diálogo (role dialog y botón de confirmar)", () => {
    expect(consoleDeleteSpec).toContain('getByRole("dialog")');
    expect(consoleDeleteSpec).toContain("#confirm-slug");
    expect(consoleDeleteSpec).toContain('name: "Eliminar definitivamente"');
  });
});

describe("TextAreaField delega en Textarea de packages/ui", () => {
  it("field.tsx usa Textarea y no queda <textarea> nativo", () => {
    expect(fieldSource).toContain("Textarea");
    expect(fieldSource).toContain('from "@tucatalogo/ui"');
    expect(fieldSource).not.toMatch(/<textarea[\s>]/);
  });

  it("renderiza size md con min-h-24/py-2, hint y aria-describedby", () => {
    const html = renderToStaticMarkup(
      createElement(TextAreaField, {
        id: "reason",
        name: "reason",
        label: "Motivo",
        hint: "Explica el motivo.",
      }),
    );

    expect(html).toContain("<textarea");
    expect(html).toContain('id="reason"');
    expect(html).toContain('aria-describedby="reason-hint"');
    expect(html).not.toContain('aria-invalid="true"');
    expect(html).toContain("min-h-24");
    expect(html).toContain("py-2");
    expect(html).toContain("rounded-[var(--radius-md)]");
    expect(html).toContain("Explica el motivo.");
  });

  it("con error marca aria-invalid, aria-describedby (hint/error) y error en role=alert", () => {
    const html = renderToStaticMarkup(
      createElement(TextAreaField, {
        id: "reason",
        name: "reason",
        label: "Motivo",
        hint: "Explica el motivo.",
        error: "Escribe al menos 3 caracteres.",
      }),
    );

    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="reason-hint reason-error"');
    expect(html).toMatch(/<p[^>]*id="reason-error"[^>]*role="alert"/);
    expect(html).toContain("Escribe al menos 3 caracteres.");
  });
});

describe("envíos de console con Button loading y etiqueta estable", () => {
  const cases: [string, string, string, string][] = [
    ["login", loginSource, "Continuar", "Entrando…"],
    ["init", initSource, "Crear administrador", "Creando administrador…"],
    ["two-factor", twoFactorSource, "Verificar y entrar", "Verificando…"],
    ["forgot-password", forgotPasswordSource, "Enviar enlace", "Enviando…"],
    ["reset-password", resetPasswordSource, "Guardar contraseña", "Guardando…"],
  ];

  for (const [name, source, label, oldLoadingText] of cases) {
    it(`${name} conserva «${label}» y usa loading en vez de cambiar el texto`, () => {
      expect(source).toContain("loading={busy}");
      expect(source).toContain(label);
      expect(source).not.toContain(oldLoadingText);
      expect(source).toMatch(/busy\s*=\s*navigation\.state === "submitting"/);
    });
  }

  it("settings usa loading por intent y mantiene Cancelar deshabilitado al confirmar", () => {
    expect(settingsSource).toContain('loading={busyIntent === "disable"}');
    expect(settingsSource).toContain("Desactivar 2FA");
    expect(settingsSource).not.toContain("Desactivando…");
    expect(settingsSource).toContain('loading={busyIntent === "confirm"}');
    expect(settingsSource).toContain("Confirmar y activar 2FA");
    expect(settingsSource).not.toContain('"Verificando…"');
    expect(settingsSource).toContain('loading={busyIntent === "enable"}');
    expect(settingsSource).toContain("Configurar autenticador");
    expect(settingsSource).not.toContain("Generando QR…");
    expect(settingsSource).toMatch(
      /onClick=\{\(\) => setPendingSetup\(null\)\}\s*disabled=\{busyIntent === "confirm"\}/s,
    );
  });

  it("store-detail usa loading al reactivar con etiqueta fija", () => {
    expect(storeDetailSource).toContain('loading={busyIntent === "reactivate"}');
    expect(storeDetailSource).toContain("Reactivar tienda");
    expect(storeDetailSource).not.toContain("Reactivando…");
  });
});

describe("caso negativo y estado de carga", () => {
  it("Button loading conserva el texto, se deshabilita y anuncia aria-busy sin quitar el foco del nodo", () => {
    const html = renderToStaticMarkup(
      createElement(Button, { type: "submit", fullWidth: true, loading: true }, "Continuar"),
    );

    expect(html).toContain("Continuar");
    expect(html).toMatch(/<button[^>]*disabled=""/);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("animate-spin");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("Entrando…");
  });

  it("el estado de reposo vuelve al asentarse navigation en idle y no hay barra local nueva", () => {
    // `busy` depende solo de navigation.state: al terminar un 4xx del action el
    // router pasa a idle y el botón recupera su etiqueta de reposo.
    expect(loginSource).toContain("const busy = navigation.state === \"submitting\";");
    expect(loginSource).toContain("{actionData && !actionData.ok ? (");
    expect(confirmDialogSource).not.toContain("console-progress");
    expect(fieldSource).not.toContain("console-progress");
    expect(settingsSource).not.toContain("console-progress");
    expect(storeDetailSource).not.toContain("console-progress");
  });
});
