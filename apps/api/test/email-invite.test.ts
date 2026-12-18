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

describe("buildInviteEmail includes the store logo in the header", () => {
  const LOGO_URL = "https://bucket.tucatalogo.live/stores/store-1/logo/abc.webp";

  it("renders an inline-styled img before the title when logoUrl is present", () => {
    const message = buildInviteEmail({
      ...INVITE_BASE,
      themeId: "velvet-noir",
      colorMode: "light",
      logoUrl: LOGO_URL,
    });

    expect(message.html).toContain(
      `<img src="${LOGO_URL}" alt="Tienda Ejemplo" style="max-height:48px;max-width:160px;height:auto;width:auto;display:block;margin:0 0 16px;border:0">`,
    );
    expect(message.html.indexOf("<img")).toBeGreaterThan(-1);
    expect(message.html.indexOf("<img")).toBeLessThan(message.html.indexOf("<h1"));
    expect(message.html).not.toMatch(/oklch\(/i);
    expect(message.html).not.toMatch(/var\(--/);
    expect(message.text).not.toContain("<img");
  });

  it("escapes the logo url and store name in the img attributes", () => {
    const message = buildInviteEmail({
      ...INVITE_BASE,
      storeName: 'Tienda "A" & <B>',
      themeId: "velvet-noir",
      colorMode: "light",
      logoUrl: 'https://bucket.tucatalogo.live/stores/s/logo/a&b"c.webp',
    });

    expect(message.html).toContain(
      '<img src="https://bucket.tucatalogo.live/stores/s/logo/a&amp;b&quot;c.webp" alt="Tienda &quot;A&quot; &amp; &lt;B&gt;"',
    );
  });

  it("omits any img tag when logoUrl is null or undefined", () => {
    for (const logoUrl of [undefined, null]) {
      const message = buildInviteEmail({
        ...INVITE_BASE,
        themeId: "velvet-noir",
        colorMode: "light",
        logoUrl,
      });

      expect(message.html).not.toContain("<img");
      expect(message.text).not.toContain("<img");
    }
  });

  it("rejects non-http(s) logoUrl protocols without rendering them", () => {
    const invalidUrls = [
      "javascript:alert(1)",
      "data:image/webp;base64,AAAA",
      "ftp://bucket.tucatalogo.live/logo.webp",
      "/relative/logo.webp",
    ];
    for (const logoUrl of invalidUrls) {
      expect(() =>
        buildInviteEmail({
          ...INVITE_BASE,
          themeId: "velvet-noir",
          colorMode: "light",
          logoUrl,
        }),
      ).toThrow(/logo/i);
    }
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
    expect(message.html).not.toContain("<img");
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
    expect(message.html).not.toContain("<img");
    expect(message.html).not.toMatch(/oklch\(/i);
    expect(message.html).not.toMatch(/var\(--/);
  });
});
