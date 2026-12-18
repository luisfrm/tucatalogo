import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OtpStep } from "../app/features/signup/otp-step";
import otpStepSource from "../app/features/signup/otp-step.tsx?raw";
import themePickerSource from "../app/features/signup/theme-picker.tsx?raw";
import homeSource from "../app/routes/home.tsx?raw";
import registroSource from "../app/routes/registro.tsx?raw";

describe("landing y theme-picker usan Button de packages/ui", () => {
  it("home.tsx no tiene <button> nativo y conserva grupos, aria-pressed y píldora activa", () => {
    expect(homeSource).not.toMatch(/<button[\s>]/);
    expect(homeSource).toContain("<Button");
    expect(homeSource.match(/role="group"/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(homeSource).toContain('aria-label="Elegir tema para vista previa"');
    expect(homeSource).toContain('label="Modo de la vista previa"');
    expect(homeSource).toContain('label="Tamaño de la vista previa"');
    expect(homeSource).toContain("aria-pressed={selected}");
    expect(homeSource).toContain("aria-pressed={isSelected}");
    expect(homeSource).toContain("aria-selected={active}");
    expect(homeSource).toContain("bg-primary-subtle text-primary");
    expect(homeSource).toContain("bg-primary text-on-primary");
    expect(homeSource).toContain("Modo oscuro");
    expect(homeSource).toContain("Modo claro");
    expect(homeSource).not.toMatch(/sin carrito/i);
  });

  it("theme-picker.tsx no tiene <button> nativo y delega en Button conservando aria-pressed", () => {
    expect(themePickerSource).not.toMatch(/<button[\s>]/);
    expect(themePickerSource).toContain("Button");
    expect(themePickerSource).toContain('from "@tucatalogo/ui"');
    expect(themePickerSource).toContain('role="group"');
    expect(themePickerSource).toContain('aria-label="Modo de vista previa"');
    expect(themePickerSource).toContain("aria-pressed={previewMode === modeOption}");
    expect(themePickerSource).toContain("Claro");
    expect(themePickerSource).toContain("Oscuro");
  });

  it("los archivos migrados no usan tokens fijos ni barras de progreso locales", () => {
    for (const source of [homeSource, themePickerSource, otpStepSource, registroSource]) {
      expect(source).not.toContain("console-progress");
      expect(source).not.toContain("role=\"progressbar\"");
    }
  });
});

describe("otp-step y registro con loading", () => {
  it("otp-step usa loading enlazado a busy y conserva los textos del submit principal", () => {
    expect(otpStepSource).toContain("loading={busy}");
    expect(otpStepSource).toContain("Verificar y crear mi tienda");
    expect(otpStepSource).toContain("Enviar código");
    expect(otpStepSource).not.toContain("Creando tu tienda…");
    expect(otpStepSource).not.toContain("Enviando código…");
    expect(otpStepSource).toContain("disabled={!token || secondsLeft > 0}");
    expect(otpStepSource).toContain("`Espera ${secondsLeft} s`");
    expect(otpStepSource).toContain("`Reenviar en ${secondsLeft} s`");
    expect(otpStepSource).toContain("disabled={!canResend}");
    expect(otpStepSource).toContain("const canResend = !busy && Boolean(token) && secondsLeft === 0;");
  });

  it("otp-step en carga conserva etiqueta, deshabilita y anuncia aria-busy", () => {
    const html = renderToStaticMarkup(
      createElement(OtpStep, {
        email: "owner@example.test",
        slug: "mi-tienda",
        storeDomain: "tucatalogo.live",
        siteKey: "site-key",
        token: "turnstile-token",
        onToken: () => {},
        resetSignal: 0,
        phase: "verifying",
        code: "123456",
        onCode: () => {},
        errors: {},
        notice: null,
        noticeTone: "info",
        secondsLeft: 0,
        expiresInMinutes: 10,
        busy: true,
        onSend: () => {},
        onEdit: () => {},
        onTurnstileError: () => {},
      }),
    );

    expect(html).toContain("Verificar y crear mi tienda");
    expect(html).not.toContain("Creando tu tienda…");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="true"/);
    expect(html).toContain("animate-spin");
    expect(html).toContain("Reenviar código");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Reenviar código<\/button>/);
  });

  it("otp-step en espera mantiene la cuenta atrás deshabilitada", () => {
    const html = renderToStaticMarkup(
      createElement(OtpStep, {
        email: "owner@example.test",
        slug: "mi-tienda",
        storeDomain: "tucatalogo.live",
        siteKey: "site-key",
        token: "turnstile-token",
        onToken: () => {},
        resetSignal: 0,
        phase: "idle",
        code: "",
        onCode: () => {},
        errors: {},
        notice: null,
        noticeTone: "info",
        secondsLeft: 12,
        expiresInMinutes: 10,
        busy: false,
        onSend: () => {},
        onEdit: () => {},
        onTurnstileError: () => {},
      }),
    );

    expect(html).toContain("Espera 12 s");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Espera 12 s<\/button>/);
  });

  it("registro conserva Anterior deshabilitado y usa loading en Continuar", () => {
    expect(registroSource).toContain("disabled={step === 1 || busy}");
    expect(registroSource).toMatch(
      /<Button[^>]*type="submit"[^>]*loading=\{busy\}[^>]*>\s*Continuar\s*<\/Button>/s,
    );
    expect(registroSource).toContain("Anterior");
    expect(registroSource).not.toMatch(/<button[\s>]/);
  });
});
