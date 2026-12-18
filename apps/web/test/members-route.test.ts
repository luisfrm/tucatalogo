import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = {
  requestId: "req-1",
  api: { id: "api-client", baseUrl: "http://127.0.0.1:9797", fetch: vi.fn() },
  environment: "local",
  appDomain: "tucatalogo.live",
  isProduction: false,
  allowSiteId: true,
  noindex: true,
  secure: false,
};

const mocks = vi.hoisted(() => ({
  readStoreSession: vi.fn(),
  getPanelStore: vi.fn(),
  listPanelMembers: vi.fn(),
  sendMutation: vi.fn(),
  fetcherData: undefined as Record<string, unknown> | undefined,
  fetcherState: "idle" as "idle" | "submitting",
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
    useFetcher: () => ({
      data: mocks.fetcherData,
      state: mocks.fetcherState,
      Form: ({ children, ...props }: Record<string, unknown>) =>
        createElement("form", props, children as React.ReactNode),
    }),
  };
});

vi.mock("@tucatalogo/api-client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    readStoreSession: mocks.readStoreSession,
    getPanelStore: mocks.getPanelStore,
    listPanelMembers: mocks.listPanelMembers,
    sendMutation: mocks.sendMutation,
  };
});

vi.mock("~/lib/runtime.server", () => ({
  createRequestRuntime: () => runtime,
  resolveStoreRequest: () => ({
    slug: "luna",
    siteId: "luna",
    surface: "panel-admin",
    runtime,
  }),
  throwApiFailure: (_rt: unknown, error: unknown, event: string) => {
    throw new Error(`throwApiFailure:${event}:${error instanceof Error ? error.message : String(error)}`);
  },
  fail: (_requestId: string, status: number, message: string, event: string) => {
    throw new Error(`fail:${status}:${event}:${message}`);
  },
}));

import { ApiClientError } from "@tucatalogo/api-client";
import { actionRequest } from "@tucatalogo/shared/testing";
import type { PanelMemberList, StoreRole } from "@tucatalogo/types";

import PanelMembers, { action, loader } from "../app/routes/panel-admin/members";

const DATA_URL = "https://luna.localhost/panel-admin/miembros?siteId=luna";

const panelStore = {
  id: "store-1",
  slug: "luna",
  name: "Luna",
  status: "active" as const,
  suspendedBy: null,
  suspendedReason: null,
  suspendedAt: null,
  themeId: "rose",
  address: null,
  phone: null,
  bio: null,
  colorModeDefault: "light" as const,
  currency: "USD" as const,
  whatsappNumber: null,
  whatsappMessageTemplate: null,
  logoKey: null,
  logoUrl: null,
  faviconKey: null,
  faviconUrl: null,
  appleTouchIconKey: null,
  appleTouchIconUrl: null,
  plan: "free",
  owner: { id: "u-owner", email: "owner@example.test", name: "Dueña" },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const memberListFixture: PanelMemberList = {
  members: [
    {
      id: "mem-owner",
      userId: "u-owner",
      name: "Dueña",
      email: "owner@example.test",
      role: "owner",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "mem-editor",
      userId: "u-editor",
      name: "Ana Editora",
      email: "ana@example.test",
      role: "editor",
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    },
  ],
  invitations: [
    {
      id: "inv-1",
      email: "luis@example.test",
      role: "reader",
      status: "pending",
      expiresAt: "2026-12-20T18:00:00.000Z",
      invitedBy: "u-owner",
      createdAt: "2026-12-18T18:00:00.000Z",
      acceptedAt: null,
    },
  ],
};

function setSessionRole(role: StoreRole) {
  mocks.readStoreSession.mockResolvedValue({
    data: {
      user: { id: `u-${role}`, name: role, email: `${role}@example.test` },
      store: { id: "store-1", slug: "luna", name: "Luna", status: "active" },
      role,
      expiresAt: "2026-12-31T00:00:00.000Z",
    },
    setCookies: [],
  });
}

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
  mocks.fetcherData = undefined;
  mocks.fetcherState = "idle";
  setSessionRole("owner");
  mocks.getPanelStore.mockResolvedValue(panelStore);
  mocks.listPanelMembers.mockResolvedValue(memberListFixture);
});

describe("/panel-admin/miembros loader", () => {
  it("permite al owner listar miembros e invitaciones pendientes", async () => {
    const result = await loader({
      request: new Request(DATA_URL),
      params: {},
      context: {},
    } as never);

    expect(mocks.listPanelMembers).toHaveBeenCalledTimes(1);
    expect(result.members).toHaveLength(2);
    expect(result.invitations).toHaveLength(1);
    expect(result.role).toBe("owner");
  });

  it("bloquea a editor y reader con 403 ROLE_FORBIDDEN sin llamar listPanelMembers", async () => {
    for (const role of ["editor", "reader"] as const) {
      setSessionRole(role);
      let thrown: unknown;
      try {
        await loader({
          request: new Request(DATA_URL),
          params: {},
          context: {},
        } as never);
      } catch (error) {
        thrown = error;
      }
      expect((thrown as { init?: { status?: number } }).init?.status).toBe(403);
      expect((thrown as { data?: Record<string, unknown> }).data).toMatchObject({
        code: "FORBIDDEN",
        reason: "ROLE_FORBIDDEN",
      });
    }
    expect(mocks.listPanelMembers).not.toHaveBeenCalled();
  });

  it("miembro expulsado (403 STORE_MISMATCH) redirige a login", async () => {
    mocks.listPanelMembers.mockRejectedValueOnce(
      new ApiClientError(403, "FORBIDDEN", "expelled", "STORE_MISMATCH"),
    );

    let thrown: unknown;
    try {
      await loader({
        request: new Request(DATA_URL),
        params: {},
        context: {},
      } as never);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get("location")).toContain("/panel-admin/login");
  });
});

describe("/panel-admin/miembros action con sendMutation", () => {
  it("invite válido llama sendMutation y devuelve code member-invited", async () => {
    mocks.sendMutation.mockResolvedValueOnce({
      ok: true,
      data: memberListFixture.invitations[0],
    });

    const result = await action({
      request: formRequest({
        intent: "invite",
        email: "nuevo@example.test",
        role: "editor",
      }),
      params: {},
      context: {},
    } as never);

    expect(mocks.sendMutation).toHaveBeenCalledTimes(1);
    expect(mocks.sendMutation).toHaveBeenCalledWith(
      expect.objectContaining({ api: runtime.api }),
      expect.any(Request),
      "/panel/members/invite",
      "POST",
      { email: "nuevo@example.test", role: "editor" },
      expect.anything(),
    );
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "invite",
      code: "member-invited",
    });
  });

  it("invite inválido devuelve 400 con fieldErrors en español sin llamar sendMutation", async () => {
    const result = await action({
      request: formRequest({
        intent: "invite",
        email: "correo-mal",
        role: "owner",
      }),
      params: {},
      context: {},
    } as never);

    expect(mocks.sendMutation).not.toHaveBeenCalled();
    expect(actionStatus(result)).toBe(400);
    expect(actionData(result)).toMatchObject({ ok: false, intent: "invite", code: "VALIDATION_ERROR" });
    const errors = actionData(result)?.fieldErrors as Record<string, string>;
    expect(errors.email).toBeTruthy();
    expect(errors.role).toBeTruthy();
  });

  it("mapea errores de dominio (ALREADY_STORE_MEMBER / EMAIL_BELONGS_TO_OTHER_STORE / INVITATION_PENDING) sin message crudo", async () => {
    for (const reason of [
      "ALREADY_STORE_MEMBER",
      "EMAIL_BELONGS_TO_OTHER_STORE",
      "INVITATION_PENDING",
    ]) {
      mocks.sendMutation.mockResolvedValueOnce({
        ok: false,
        status: 409,
        code: "CONFLICT",
        reason,
        body: { error: { code: "CONFLICT", message: "raw api text", reason } },
      });

      const result = await action({
        request: formRequest({
          intent: "invite",
          email: "ana@example.test",
          role: "editor",
        }),
        params: {},
        context: {},
      } as never);

      expect(actionStatus(result)).toBe(409);
      expect(actionData(result)).toMatchObject({
        ok: false,
        intent: "invite",
        code: "CONFLICT",
        reason,
      });
      expect(JSON.stringify(actionData(result))).not.toContain("raw api text");
    }
  });

  it("resend llama POST /panel/members/invitations/:id/resend", async () => {
    mocks.sendMutation.mockResolvedValueOnce({
      ok: true,
      data: memberListFixture.invitations[0],
    });

    const result = await action({
      request: formRequest({ intent: "resend", invitationId: "inv-1" }),
      params: {},
      context: {},
    } as never);

    expect(mocks.sendMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Request),
      "/panel/members/invitations/inv-1/resend",
      "POST",
      undefined,
      expect.anything(),
    );
    expect(actionData(result)).toMatchObject({
      ok: true,
      intent: "resend",
      code: "invitation-resent",
    });
  });

  it("revoke exige confirmación y llama DELETE /panel/members/invitations/:id", async () => {
    const missingConfirm = await action({
      request: formRequest({ intent: "revoke", invitationId: "inv-1" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(missingConfirm)).toBe(400);
    expect(actionData(missingConfirm)?.code).toBe("CONFIRM_REQUIRED");
    expect(mocks.sendMutation).not.toHaveBeenCalled();

    mocks.sendMutation.mockResolvedValueOnce({ ok: true, data: undefined });
    const ok = await action({
      request: formRequest({ intent: "revoke", invitationId: "inv-1", confirm: "eliminar" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.sendMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Request),
      "/panel/members/invitations/inv-1",
      "DELETE",
      undefined,
      expect.anything(),
    );
    expect(actionData(ok)).toMatchObject({
      ok: true,
      intent: "revoke",
      code: "invitation-revoked",
    });
  });

  it("update-role cambia editor <-> reader y rechaza rol owner sin llamar API", async () => {
    const invalid = await action({
      request: formRequest({ intent: "update-role", memberId: "mem-editor", role: "owner" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(invalid)).toBe(400);
    expect(mocks.sendMutation).not.toHaveBeenCalled();

    mocks.sendMutation.mockResolvedValueOnce({
      ok: true,
      data: { ...memberListFixture.members[1], role: "reader" },
    });
    const ok = await action({
      request: formRequest({ intent: "update-role", memberId: "mem-editor", role: "reader" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.sendMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Request),
      "/panel/members/mem-editor",
      "PATCH",
      { role: "reader" },
      expect.anything(),
    );
    expect(actionData(ok)).toMatchObject({
      ok: true,
      intent: "update-role",
      code: "member-role-updated",
    });
  });

  it("remove exige confirmación y llama DELETE /panel/members/:id", async () => {
    const missingConfirm = await action({
      request: formRequest({ intent: "remove", memberId: "mem-editor" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(missingConfirm)).toBe(400);
    expect(actionData(missingConfirm)?.code).toBe("CONFIRM_REQUIRED");

    mocks.sendMutation.mockResolvedValueOnce({
      ok: true,
      data: { ok: true, removedMemberId: "mem-editor" },
    });
    const ok = await action({
      request: formRequest({ intent: "remove", memberId: "mem-editor", confirm: "eliminar" }),
      params: {},
      context: {},
    } as never);
    expect(mocks.sendMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Request),
      "/panel/members/mem-editor",
      "DELETE",
      undefined,
      expect.anything(),
    );
    expect(actionData(ok)).toMatchObject({
      ok: true,
      intent: "remove",
      code: "member-removed",
    });
  });

  it("editor/reader o API 403 OWNER_ROLE_IMMUTABLE responden 403 tipado sin 500", async () => {
    setSessionRole("editor");
    const forbidden = await action({
      request: formRequest({ intent: "invite", email: "a@b.com", role: "reader" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(forbidden)).toBe(403);
    expect(actionData(forbidden)).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
      reason: "ROLE_FORBIDDEN",
    });
    expect(mocks.sendMutation).not.toHaveBeenCalled();

    setSessionRole("owner");
    mocks.sendMutation.mockResolvedValueOnce({
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      reason: "OWNER_ROLE_IMMUTABLE",
      body: { error: { code: "FORBIDDEN", message: "raw immutable", reason: "OWNER_ROLE_IMMUTABLE" } },
    });
    const immutable = await action({
      request: formRequest({ intent: "remove", memberId: "mem-owner", confirm: "eliminar" }),
      params: {},
      context: {},
    } as never);
    expect(actionStatus(immutable)).toBe(403);
    expect(actionData(immutable)).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
      reason: "OWNER_ROLE_IMMUTABLE",
    });
    expect(JSON.stringify(actionData(immutable))).not.toContain("raw immutable");
  });
});

describe("/panel-admin/miembros UI", () => {
  it("renderiza miembros (dueño protegido), invitaciones pendientes y formulario de invitación", () => {
    const html = renderToStaticMarkup(
      createElement(PanelMembers as never, {
        loaderData: {
          siteId: "luna",
          role: "owner",
          members: memberListFixture.members,
          invitations: memberListFixture.invitations,
        },
      } as never),
    );

    expect(html).toContain("Miembros");
    expect(html).toContain("Invitar miembro");
    expect(html).toContain("Dueña");
    expect(html).toContain("owner@example.test");
    expect(html).toContain("Dueño");
    expect(html).toContain("Ana Editora");
    expect(html).toContain("ana@example.test");
    expect(html).toContain("Cambiar a lector");
    expect(html).toContain("Expulsar");
    expect(html).toContain("luis@example.test");
    expect(html).toContain("Reenviar");
    expect(html).toContain("Cancelar");
    expect(html).not.toContain('name="memberId" value="mem-owner"');

    const expelButton = html.match(/<button[^>]*>Expulsar<\/button>/)?.[0] ?? "";
    const cancelButton = html.match(/<button[^>]*>Cancelar<\/button>/)?.[0] ?? "";
    expect(expelButton).toContain("min-h-10");
    expect(cancelButton).toContain("min-h-10");
  });
});
