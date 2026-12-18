import { ThemeNotAvailableError } from "@tucatalogo/themes";
import { describe, expect, it } from "vitest";

import {
  buildInviteEmail,
  buildOtpEmail,
  buildPasswordResetEmail,
} from "../src/libs/email";

const INVITE_BASE = {
  to: "invitada@example.com",
  url: "http://tienda.localhost:5173/panel-admin/invitacion?token=abc",
  storeName: "Tienda Ejemplo",
  role: "editor" as const,
  hours: 48,
};

describe("buildInviteEmail uses the store theme palette", () => {
  it("paints the invite with Velvet Noir light hex colors and no legacy mauve", () => {
    const message = buildInviteEmail({
      ...INVITE_BASE,
      themeId: "velvet-noir",
      colorMode: "light",
    });

    expect(message.kind).toBe("invite");
    expect(message.html).toContain("background:#000000;color:#E2E2E2");
    expect(message.html).toContain("background:#F9F9F9");
    expect(message.html).toContain("background:#FFFFFF");
    expect(message.html).toContain("color:#1B1B1B");
    expect(message.html).toContain("color:#474747");
    expect(message.html).toContain("border:1px solid #C6C6C6");
    expect(message.html).toContain("Aceptar invitación");
    expect(message.html).not.toContain("#C09299");
    expect(message.html).not.toContain("#FFF8F7");
    expect(message.html).not.toMatch(/oklch\(/i);
    expect(message.html).not.toMatch(/var\(--/);
  });

  it("paints the invite with Urban Slate light hex colors", () => {
    const message = buildInviteEmail({
      ...INVITE_BASE,
      themeId: "urban-slate",
      colorMode: "light",
    });

    expect(message.html).toContain("background:#1E3A5F;color:#FFFFFF");
    expect(message.html).toContain("background:#F4F6F8");
    expect(message.html).toContain("background:#FFFFFF");
    expect(message.html).toContain("color:#0F172A");
    expect(message.html).toContain("color:#515E6E");
    expect(message.html).toContain("border:1px solid #DCE2E9");
    expect(message.html).not.toContain("#C09299");
    expect(message.html).not.toContain("#000000");
    expect(message.html).not.toMatch(/oklch\(/i);
    expect(message.html).not.toMatch(/var\(--/);
  });

  it("uses the dark mode tokens when the store color mode is dark", () => {
    const message = buildInviteEmail({
      ...INVITE_BASE,
      themeId: "velvet-noir",
      colorMode: "dark",
    });

    expect(message.html).toContain("background:#FFFFFF;color:#1B1B1B");
    expect(message.html).toContain("background:#131313");
    expect(message.html).toContain("background:#0E0E0E");
    expect(message.html).toContain("color:#E2E2E2");
    expect(message.html).toContain("color:#C6C6C6");
    expect(message.html).not.toContain("#C09299");
  });

  it("throws ThemeNotAvailableError for an unknown theme instead of falling back", () => {
    expect(() =>
      buildInviteEmail({
        ...INVITE_BASE,
        themeId: "no-existe",
        colorMode: "light",
      }),
    ).toThrow(ThemeNotAvailableError);
  });
});

describe("platform emails keep their TuCatálogo colors", () => {
  it("keeps OTP colors unchanged", () => {
    const message = buildOtpEmail({
      to: "duena@example.com",
      code: "123456",
      minutes: 10,
    });

    expect(message.html).toContain("background:#FFF8F7");
    expect(message.html).toContain("color:#2C1D21");
    expect(message.html).toContain("background:#ffffff");
    expect(message.html).toContain("color:#6B565B");
    expect(message.html).not.toContain("#C09299");
    expect(message.html).not.toMatch(/oklch\(/i);
    expect(message.html).not.toMatch(/var\(--/);
  });

  it("keeps password reset colors unchanged", () => {
    const message = buildPasswordResetEmail({
      to: "duena@example.com",
      url: "http://localhost:5173/panel-admin/recuperar?token=abc",
      minutes: 30,
      audience: "store",
    });

    expect(message.html).toContain("background:#C09299;color:#ffffff");
    expect(message.html).toContain("background:#FFF8F7");
    expect(message.html).toContain("color:#2C1D21");
    expect(message.html).toContain("color:#6B565B");
    expect(message.html).not.toMatch(/oklch\(/i);
    expect(message.html).not.toMatch(/var\(--/);
  });
});
