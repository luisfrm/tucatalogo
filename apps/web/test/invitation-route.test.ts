import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = {
  requestId: "req-1",
  api: { id: "api-client" },
  environment: "local",
  appDomain: "tucatalogo.live",
  isProduction: false,
  allowSiteId: true,
  noindex: true,
  secure: false,
};

const mocks = vi.hoisted(() => ({
  previewStoreInvitation: vi.fn(),
  acceptStoreInvitation: vi.fn(),
  actionData: undefined as Record<string, unknown> | undefined,
  navigationState: "idle" as "idle" | "submitting",
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    Form: ({ children, ...props }: Record<string, unknown>) =>
      createElement("form", props, children as React.ReactNode),
    Link: ({ children, to, ...props }: Record<string, unknown>) =>
      createElement(
        "a",
        { href: typeof to === "string" ? to : "#", ...props },
        children as React.ReactNode,
      ),
    useActionData: () => mocks.actionData,
    useNavigation: () => ({ state: mocks.navigationState }),
  };
});

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    previewStoreInvitation: mocks.previewStoreInvitation,
    acceptStoreInvitation: mocks.acceptStoreInvitation,
  };
});

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: () => runtime,
  resolveStoreQuery: () => ({ slug: "luna", siteId: "luna", runtime }),
  throwApiFailure: (_rt: unknown, error: unknown, event: string) => {
    throw new Error(`throwApiFailure:${event}:${error instanceof Error ? error.message : String(error)}`);
  },
  fail: vi.fn(),
}));

import { ApiClientError } from "@tucatalogo/api-client";
import { actionRequest } from "@tucatalogo/shared/testing";

import PanelInvitationAccept, {
  action,
  loader,
} from "../app/routes/panel-admin/invitacion";

const DATA_URL = "https://luna.localhost/panel-admin/invitacion?siteId=luna&token=valid-tok";

const previewFixture = {
  email: "ana@example.test",
  role: "editor" as const,
  expiresAt: "2026-12-20T18:00:00.000Z",
  store: { id: "store-1", slug: "luna", name: "Luna", status: "active" as const },
};

function formRequest(fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return actionRequest(DATA_URL, { method: "POST", body: form });
}

function actionData(result: unknown): Record<string, unknown> | undefined {
  return (result as { data?: Record<string, unknown> }).data;
}

function actionStatus(result: unknown): number | undefined {
  return (result as { init?: { status?: number } }).init?.status;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.actionData = undefined;
  mocks.navigationState = "idle";
});

describe("/panel-admin/invitacion loader", () => {
  it("con token válido llama previewStoreInvitation y devuelve state=valid", async () => {
    mocks.previewStoreInvitation.mockResolvedValueOnce(previewFixture);

    const result = await loader({
      request: new Request(DATA_URL),
      params: {},
      context: {},
    } as never);

    expect(mocks.previewStoreInvitation).toHaveBeenCalledWith(runtime.api, "valid-tok", {
      storeSlug: "luna",
      clientIp: undefined,
    });
    expect(result).toMatchObject({
      state: "valid",
      slug: "luna",
      siteId: "luna",
      token: "valid-tok",
      preview: previewFixture,
    });
  });

  it("token vacío o malformado devuelve INVITATION_INVALID sin llamar al API", async () => {
    for (const url of [
      "https://luna.localhost/panel-admin/invitacion?siteId=luna",
      "https://luna.localhost/panel-admin/invitacion?siteId=luna&token=",
      "https://luna.localhost/panel-admin/invitacion?siteId=luna&token=%20%20",
      "https://luna.localhost/panel-admin/invitacion?siteId=luna&token=bad%20token",
      `https://luna.localhost/panel-admin/invitacion?siteId=luna&token=${"x".repeat(300)}`,
    ]) {
      const result = await loader({
        request: new Request(url),
        params: {},
        context: {},
      } as never);

      expect(result).toMatchObject({
        state: "error",
        code: "VALIDATION_ERROR",
        reason: "INVITATION_INVALID",
      });
    }
    expect(mocks.previewStoreInvitation).not.toHaveBeenCalled();
  });

  it("mapea estados del API (INVITATION_INVALID/EXPIRED/ALREADY_USED/REVOKED) sin lanzar 500", async () => {
    for (const [status, code, reason] of [
      [400, "VALIDATION_ERROR", "INVITATION_INVALID"],
      [410, "GONE", "INVITATION_EXPIRED"],
      [409, "CONFLICT", "INVITATION_ALREADY_USED"],
      [410, "GONE", "INVITATION_REVOKED"],
    ] as const) {
      mocks.previewStoreInvitation.mockRejectedValueOnce(
        new ApiClientError(status, code, "raw api msg", reason),
      );
      const result = await loader({
        request: new Request(DATA_URL),
        params: {},
        context: {},
      } as never);

      expect(result).toMatchObject({ state: "error", code, reason });
      expect(JSON.stringify(result)).not.toContain("raw api msg");
    }
  });
});

describe("/panel-admin/invitacion action con Request .data", () => {
  it("token vacío o malformado devuelve 400 INVITATION_INVALID sin llamar a acceptStoreInvitation", async () => {
    for (const badToken of ["", "   ", "bad token"]) {
      const res = await action({
        request: formRequest({
          token: badToken,
          name: "Ana",
          password: "Password123!",
          passwordConfirmation: "Password123!",
        }),
        params: {},
        context: {},
      } as never);

      expect(actionStatus(res)).toBe(400);
      expect(actionData(res)).toMatchObject({
        ok: false,
        code: "VALIDATION_ERROR",
        reason: "INVITATION_INVALID",
      });
    }
    expect(mocks.acceptStoreInvitation).not.toHaveBeenCalled();
  });

  it("contraseña débil o nombre corto devuelve 400 con fieldErrors en español y sin 500", async () => {
    const res = await action({
      request: formRequest({
        token: "valid-tok",
        name: "A",
        password: "123",
        passwordConfirmation: "123",
      }),
      params: {},
      context: {},
    } as never);

    expect(mocks.acceptStoreInvitation).not.toHaveBeenCalled();
    expect(actionStatus(res)).toBe(400);
    expect(actionData(res)).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    const errors = actionData(res)?.fieldErrors as Record<string, string>;
    expect(errors.name).toBeTruthy();
    expect(errors.password).toContain("8 caracteres");
  });

  it("confirmación distinta devuelve fieldErrors.passwordConfirmation sin llamar API", async () => {
    const res = await action({
      request: formRequest({
        token: "valid-tok",
        name: "Ana",
        password: "Password123!",
        passwordConfirmation: "OtraClave123!",
      }),
      params: {},
      context: {},
    } as never);

    expect(mocks.acceptStoreInvitation).not.toHaveBeenCalled();
    expect(actionStatus(res)).toBe(400);
    expect((actionData(res)?.fieldErrors as Record<string, string>)?.passwordConfirmation).toBeTruthy();
  });

  it("aceptación válida llama acceptStoreInvitation y redirige al login canónico con ?ok=invitation-accepted", async () => {
    mocks.acceptStoreInvitation.mockResolvedValueOnce({
      user: { id: "u-2", name: "Ana", email: "ana@example.test" },
      store: { id: "store-1", slug: "luna", name: "Luna", status: "active" },
      role: "editor",
      expiresAt: "2026-12-20T18:00:00.000Z",
    });

    const response = (await action({
      request: formRequest({
        token: "valid-tok",
        name: "Ana López",
        password: "Password123!",
        passwordConfirmation: "Password123!",
      }),
      params: {},
      context: {},
    } as never)) as Response;

    expect(mocks.acceptStoreInvitation).toHaveBeenCalledWith(
      runtime.api,
      { token: "valid-tok", name: "Ana López", password: "Password123!" },
      { storeSlug: "luna", clientIp: undefined },
    );
    expect(response).toBeInstanceOf(Response);
    expect(response.status).toBe(303);
    const location = response.headers.get("location") ?? "";
    expect(location).toBe("/panel-admin/login?ok=invitation-accepted&siteId=luna");
    expect(location).not.toContain(".data");
    expect(location).not.toContain("_routes");
  });

  it("error del API en accept (EXPIRADA / YA USADA / EMAIL_BELONGS_TO_OTHER_STORE) no expone message crudo", async () => {
    for (const [status, code, reason] of [
      [410, "GONE", "INVITATION_EXPIRED"],
      [409, "CONFLICT", "INVITATION_ALREADY_USED"],
      [409, "CONFLICT", "EMAIL_BELONGS_TO_OTHER_STORE"],
    ] as const) {
      mocks.acceptStoreInvitation.mockRejectedValueOnce(
        new ApiClientError(status, code, "raw accept text", reason),
      );
      const res = await action({
        request: formRequest({
          token: "valid-tok",
          name: "Ana López",
          password: "Password123!",
          passwordConfirmation: "Password123!",
        }),
        params: {},
        context: {},
      } as never);

      expect(actionStatus(res)).toBe(status);
      expect(actionData(res)).toMatchObject({ ok: false, code, reason });
      expect(JSON.stringify(actionData(res))).not.toContain("raw accept text");
    }
  });
});

describe("/panel-admin/invitacion UI", () => {
  it("estado válido pinta tienda, correo, rol y formulario con nombre y contraseña", () => {
    const html = renderToStaticMarkup(
      createElement(PanelInvitationAccept as never, {
        loaderData: {
          state: "valid",
          slug: "luna",
          siteId: "luna",
          token: "valid-tok",
          preview: previewFixture,
        },
      } as never),
    );

    expect(html).toContain("Luna");
    expect(html).toContain("ana@example.test");
    expect(html).toContain("Editor");
    expect(html).toContain('name="token" value="valid-tok"');
    expect(html).toContain('name="name"');
    expect(html).toContain('name="password"');
    expect(html).toContain("Aceptar invitación");
  });

  it("estados inválida, expirada, ya usada y cancelada ocultan el formulario y muestran copy #83", () => {
    for (const [code, reason, expectedCopy] of [
      [
        "VALIDATION_ERROR",
        "INVITATION_INVALID",
        "La invitación no es válida. Pide una nueva al dueño de la tienda.",
      ],
      [
        "GONE",
        "INVITATION_EXPIRED",
        "La invitación caducó. Pide al dueño de la tienda que la reenvíe.",
      ],
      [
        "CONFLICT",
        "INVITATION_ALREADY_USED",
        "Esta invitación ya fue usada. Inicia sesión con tu cuenta.",
      ],
      [
        "GONE",
        "INVITATION_REVOKED",
        "Esta invitación fue cancelada por el dueño de la tienda.",
      ],
    ] as const) {
      const html = renderToStaticMarkup(
        createElement(PanelInvitationAccept as never, {
          loaderData: {
            state: "error",
            slug: "luna",
            siteId: "luna",
            code,
            reason,
          },
        } as never),
      );

      expect(html).toContain(expectedCopy);
      expect(html).not.toContain("<form");
      expect(html).not.toContain('name="password"');
      expect(html).toContain('href="/panel-admin/login?siteId=luna"');
    }
  });
});
