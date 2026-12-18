import { describe, expect, it } from "vitest";

import type {
  MemberInviteAcceptResponse,
  MemberInvitePreview,
  MemberRemoveResponse,
  PanelInvitation,
  PanelMember,
  PanelMemberList,
} from "@tucatalogo/types";

import { createApiClient, type ApiClient } from "../src/client";
import {
  acceptStoreInvitation,
  invitePanelMember,
  listPanelMembers,
  previewStoreInvitation,
  removePanelMember,
  resendPanelInvitation,
  revokePanelInvitation,
  updatePanelMemberRole,
} from "../src/domain";

interface Captured {
  url: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
}

function stubApi(specs: { status?: number; body?: unknown }[]): {
  api: ApiClient;
  calls: Captured[];
} {
  const base = createApiClient({ API_INTERNAL_URL: "http://127.0.0.1:9797" });
  const calls: Captured[] = [];
  let index = 0;

  const fetchStub = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const request = new Request(input, init);
    const rawBody =
      request.method === "GET" || request.method === "DELETE" ? "" : await request.text();
    calls.push({
      url,
      method: request.method,
      body: rawBody ? (JSON.parse(rawBody) as unknown) : null,
      headers: Object.fromEntries(request.headers.entries()),
    });

    const spec = specs[index] ?? { status: 500 };
    index += 1;
    const hasBody = spec.body !== undefined && spec.status !== 204;
    return new Response(hasBody ? JSON.stringify(spec.body) : null, {
      status: spec.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  return { api: { ...base, fetch: fetchStub }, calls };
}

const preview: MemberInvitePreview = {
  email: "ana@example.test",
  role: "editor",
  expiresAt: "2026-12-20T00:00:00.000Z",
  store: { id: "store-1", slug: "lushop", name: "Lushop", status: "active" },
};

const accepted: MemberInviteAcceptResponse = {
  user: { id: "user-2", name: "Ana", email: "ana@example.test" },
  store: { id: "store-1", slug: "lushop", name: "Lushop", status: "active" },
  role: "editor",
  expiresAt: "2026-12-20T00:00:00.000Z",
};

const member: PanelMember = {
  id: "mem-2",
  userId: "user-2",
  name: "Ana",
  email: "ana@example.test",
  role: "editor",
  createdAt: "2026-12-17T00:00:00.000Z",
  updatedAt: "2026-12-17T00:00:00.000Z",
};

const invitation: PanelInvitation = {
  id: "inv-1",
  email: "ana@example.test",
  role: "editor",
  status: "pending",
  expiresAt: "2026-12-20T00:00:00.000Z",
  invitedBy: "user-1",
  createdAt: "2026-12-17T00:00:00.000Z",
  acceptedAt: null,
};

const memberList: PanelMemberList = {
  members: [member],
  invitations: [invitation],
};

const removed: MemberRemoveResponse = {
  ok: true,
  removedMemberId: "mem-2",
};

describe("api-client — store members and invitations", () => {
  it("previews and accepts store invitations with Zod validation and context headers", async () => {
    const { api, calls } = stubApi([
      { body: preview },
      { status: 201, body: accepted },
      { body: { invalid: true } },
    ]);

    const context = { storeSlug: "lushop", clientIp: "203.0.113.10" };
    expect(await previewStoreInvitation(api, "tok+1/2", context)).toEqual(preview);
    expect(
      await acceptStoreInvitation(
        api,
        { token: "tok+1/2", name: "Ana", password: "Password123!" },
        context,
      ),
    ).toEqual(accepted);

    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/auth/store/invitations/preview?token=tok%2B1%2F2",
      method: "GET",
      headers: expect.objectContaining({
        "x-store-slug": "lushop",
        "x-client-ip": "203.0.113.10",
      }),
    });
    expect(calls[1]).toMatchObject({
      url: "http://127.0.0.1:9797/auth/store/invitations/accept",
      method: "POST",
      body: { token: "tok+1/2", name: "Ana", password: "Password123!" },
      headers: expect.objectContaining({
        "x-store-slug": "lushop",
        "x-client-ip": "203.0.113.10",
      }),
    });

    await expect(previewStoreInvitation(api, "tok", context)).rejects.toThrow();
  });

  it("lists, invites, resends, revokes, updates role, and removes members", async () => {
    const { api, calls } = stubApi([
      { body: memberList },
      { status: 201, body: invitation },
      { status: 201, body: invitation },
      { status: 204 },
      { body: { ...member, role: "reader" } },
      { body: removed },
    ]);

    const context = { cookie: "store.session_token=x", storeSlug: "lushop" };
    expect(await listPanelMembers(api, context)).toEqual(memberList);
    expect(
      await invitePanelMember(api, context, { email: "ana@example.test", role: "editor" }),
    ).toEqual(invitation);
    expect(await resendPanelInvitation(api, context, "inv/1")).toEqual(invitation);
    await revokePanelInvitation(api, context, "inv/1");
    expect(await updatePanelMemberRole(api, context, "mem/2", { role: "reader" })).toMatchObject({
      role: "reader",
    });
    expect(await removePanelMember(api, context, "mem/2")).toEqual(removed);

    expect(calls[0]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/members",
      method: "GET",
      headers: expect.objectContaining({
        cookie: "store.session_token=x",
        "x-store-slug": "lushop",
      }),
    });
    expect(calls[1]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/members/invite",
      method: "POST",
      body: { email: "ana@example.test", role: "editor" },
    });
    expect(calls[2]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/members/invitations/inv%2F1/resend",
      method: "POST",
    });
    expect(calls[3]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/members/invitations/inv%2F1",
      method: "DELETE",
    });
    expect(calls[4]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/members/mem%2F2",
      method: "PATCH",
      body: { role: "reader" },
    });
    expect(calls[5]).toMatchObject({
      url: "http://127.0.0.1:9797/panel/members/mem%2F2",
      method: "DELETE",
    });
  });
});
