import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  MEMBER_ERROR_REASONS,
  memberInviteAcceptResponseSchema,
  memberInvitePreviewSchema,
  memberRemoveResponseSchema,
  panelInvitationSchema,
  panelMemberListSchema,
  panelMemberSchema,
} from "@tucatalogo/types";
import { hashPassword } from "better-auth/crypto";

import { emailOutbox, findLastEmailTo } from "../src/libs/email";
import { testEnv } from "./env";
import {
  STORE_PASSWORD,
  createAdminSession,
  createStore,
  createStoreMember,
  panelRequest,
  readJson,
  resetAdminRealm,
  type StoreFixture,
} from "./fixtures";
import { api, cookiePair, getJson, hasLiveCookie, postJson, uniqueEmail, withEnv } from "./helpers";

beforeEach(async () => {
  await resetAdminRealm();
});

function extractInviteToken(text: string): string {
  const match = text.match(/\/panel-admin\/invitacion\?token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) {
    throw new Error(`Email does not contain an invitation token: ${text}`);
  }
  return match[1];
}

async function expectErrorReason(
  response: Response,
  status: number,
  code: string,
  reason: string,
): Promise<void> {
  expect(response.status).toBe(status);
  expect(await readJson(response)).toMatchObject({
    error: { code, reason },
  });
}

async function inviteAndReadToken(
  owner: StoreFixture,
  email: string,
  role: "editor" | "reader",
): Promise<{
  invitation: ReturnType<typeof panelInvitationSchema.parse>;
  rawToken: string;
}> {
  const res = await panelRequest(owner, "POST", "/panel/members/invite", { email, role });
  expect(res.status).toBe(201);
  const rawBody = await readJson<Record<string, unknown>>(res);
  expect(rawBody).not.toHaveProperty("tokenHash");
  expect(rawBody).not.toHaveProperty("token_hash");
  const invitation = panelInvitationSchema.parse(rawBody);

  const message = findLastEmailTo(email);
  expect(message).toBeDefined();
  expect(message?.kind).toBe("invite");
  const rawToken = extractInviteToken(message!.text);
  return { invitation, rawToken };
}

describe("GET /panel/members", () => {
  it("lists store members (owner first) and pending invitations without tokenHash", async () => {
    const owner = await createStore();
    const editor = await createStoreMember(owner, "editor", { name: "Editor Uno" });
    const reader = await createStoreMember(owner, "reader", { name: "Lector Uno" });

    const pendingEmail = uniqueEmail("pendiente");
    const { invitation: pending } = await inviteAndReadToken(owner, pendingEmail, "editor");

    // Seed non-pending invitations and a time-expired row whose status is still 'pending'
    // to ensure GET /panel/members excludes expired invitations.
    const now = Date.now();
    const expiredPendingTokenHash = "hash_time_expired_pending";
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_invitations (id, store_id, email, role, token_hash, status, expires_at, invited_by, created_at, accepted_at) VALUES (?, ?, ?, 'reader', ?, 'accepted', ?, ?, ?, ?)",
      ).bind(
        crypto.randomUUID(),
        owner.storeId,
        uniqueEmail("aceptada"),
        "hash_accepted",
        now + 86_400_000,
        owner.userId,
        now,
        now,
      ),
      testEnv.DB.prepare(
        "INSERT INTO store_invitations (id, store_id, email, role, token_hash, status, expires_at, invited_by, created_at, accepted_at) VALUES (?, ?, ?, 'reader', ?, 'revoked', ?, ?, ?, NULL)",
      ).bind(
        crypto.randomUUID(),
        owner.storeId,
        uniqueEmail("revocada"),
        "hash_revoked",
        now + 86_400_000,
        owner.userId,
        now,
      ),
      testEnv.DB.prepare(
        "INSERT INTO store_invitations (id, store_id, email, role, token_hash, status, expires_at, invited_by, created_at, accepted_at) VALUES (?, ?, ?, 'editor', ?, 'expired', ?, ?, ?, NULL)",
      ).bind(
        crypto.randomUUID(),
        owner.storeId,
        uniqueEmail("expirada"),
        "hash_expired",
        now - 10_000,
        owner.userId,
        now - 100_000,
      ),
      testEnv.DB.prepare(
        "INSERT INTO store_invitations (id, store_id, email, role, token_hash, status, expires_at, invited_by, created_at, accepted_at) VALUES (?, ?, ?, 'editor', ?, 'pending', ?, ?, ?, NULL)",
      ).bind(
        crypto.randomUUID(),
        owner.storeId,
        uniqueEmail("vencida-pending"),
        expiredPendingTokenHash,
        now - 1_000,
        owner.userId,
        now - 100_000,
      ),
    ]);

    const res = await panelRequest(owner, "GET", "/panel/members");
    expect(res.status).toBe(200);
    const raw = await readJson<{ members: unknown[]; invitations: Record<string, unknown>[] }>(res);
    const parsed = panelMemberListSchema.parse(raw);

    expect(parsed.members).toHaveLength(3);
    expect(parsed.members[0]).toMatchObject({
      userId: owner.userId,
      email: owner.email,
      role: "owner",
    });
    expect(parsed.members.slice(1).map((m) => m.id)).toEqual(
      expect.arrayContaining([editor.memberId, reader.memberId]),
    );

    expect(parsed.invitations).toHaveLength(1);
    expect(parsed.invitations[0]).toMatchObject({
      id: pending.id,
      email: pendingEmail,
      role: "editor",
      status: "pending",
      invitedBy: owner.userId,
      acceptedAt: null,
    });
    expect(raw.invitations[0]).not.toHaveProperty("tokenHash");
    expect(raw.invitations[0]).not.toHaveProperty("token_hash");
  });

  it("forbids editor and reader with 403 ROLE_FORBIDDEN and enforces auth/store/realm isolation", async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    const editorA = await createStoreMember(storeA, "editor");
    const readerA = await createStoreMember(storeA, "reader");
    const ownerB = await createStoreMember(storeB, "editor");

    await expectErrorReason(
      await panelRequest(editorA, "GET", "/panel/members"),
      403,
      "FORBIDDEN",
      MEMBER_ERROR_REASONS.roleForbidden,
    );
    await expectErrorReason(
      await panelRequest(readerA, "GET", "/panel/members"),
      403,
      "FORBIDDEN",
      MEMBER_ERROR_REASONS.roleForbidden,
    );

    const unauth = await api("/panel/members", {
      headers: { "x-store-slug": storeA.slug },
    });
    expect(unauth.status).toBe(401);

    const admin = await createAdminSession();
    const adminRes = await api("/panel/members", {
      headers: { cookie: admin.cookie, "x-store-slug": storeA.slug },
    });
    expect(adminRes.status).toBe(401);

    const crossed = await api("/panel/members", {
      headers: { cookie: ownerB.cookie, "x-store-slug": storeA.slug },
    });
    await expectErrorReason(crossed, 403, "FORBIDDEN", "STORE_MISMATCH");
  });
});

describe("POST /panel/members/invite, resend, and revoke", () => {
  it("normalizes email, hashes token in D1, sets 48h TTL, and sends Spanish invite email to outbox", async () => {
    const owner = await createStore();
    const rawEmail = `  NewEditor.${Date.now()}@Example.COM  `;
    const normalizedEmail = rawEmail.trim().toLowerCase();

    const beforeMs = Date.now();
    const { invitation, rawToken } = await inviteAndReadToken(owner, rawEmail, "editor");
    const afterMs = Date.now();

    expect(invitation.email).toBe(normalizedEmail);
    expect(invitation.role).toBe("editor");
    expect(invitation.status).toBe("pending");
    expect(invitation.acceptedAt).toBeNull();

    const expiresMs = Date.parse(invitation.expiresAt);
    const fortyEightHoursMs = 48 * 60 * 60 * 1000;
    expect(expiresMs).toBeGreaterThanOrEqual(beforeMs + fortyEightHoursMs - 5000);
    expect(expiresMs).toBeLessThanOrEqual(afterMs + fortyEightHoursMs + 5000);

    // D1 must store only the token hash, never the raw token.
    const row = await testEnv.DB.prepare(
      "SELECT token_hash, email, role, status FROM store_invitations WHERE id = ?",
    )
      .bind(invitation.id)
      .first<{ token_hash: string; email: string; role: string; status: string }>();

    expect(row).toBeTruthy();
    expect(row!.email).toBe(normalizedEmail);
    expect(row!.role).toBe("editor");
    expect(row!.status).toBe("pending");
    expect(row!.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.token_hash).not.toBe(rawToken);
    expect(row!.token_hash).not.toContain(rawToken);

    // Check email content via findLastEmailTo and GET /dev/outbox.
    const emailMessage = findLastEmailTo(normalizedEmail)!;
    expect(emailMessage.kind).toBe("invite");
    expect(emailMessage.subject).toContain("Tienda Ejemplo");
    expect(emailMessage.text).toContain("Editor");
    expect(emailMessage.text).toContain("48 horas");
    expect(emailMessage.html).toContain("Aceptar invitación");
    expect(emailMessage.inviteUrl).toBe(
      `http://${owner.slug}.localhost:5173/panel-admin/invitacion?token=${encodeURIComponent(rawToken)}`,
    );

    const outboxRes = await getJson(`/dev/outbox?to=${encodeURIComponent(normalizedEmail)}`);
    expect(outboxRes.status).toBe(200);
    const outboxBody = await readJson<{ kind: string; inviteUrl?: string }>(outboxRes);
    expect(outboxBody.kind).toBe("invite");
    expect(outboxBody.inviteUrl).toBe(emailMessage.inviteUrl);
  });

  it("rotates pending invitation on re-invite and resend, revoking old token with single pending row", async () => {
    const owner = await createStore();
    const email = uniqueEmail("rotate");

    const first = await inviteAndReadToken(owner, email, "reader");

    // Re-inviting the same email rotates the pending invitation.
    const second = await inviteAndReadToken(owner, email.toUpperCase(), "editor");
    expect(second.invitation.id).not.toBe(first.invitation.id);
    expect(second.rawToken).not.toBe(first.rawToken);
    expect(second.invitation.role).toBe("editor");

    const oldRow = await testEnv.DB.prepare("SELECT status FROM store_invitations WHERE id = ?")
      .bind(first.invitation.id)
      .first<{ status: string }>();
    expect(oldRow?.status).toBe("revoked");

    // Resend endpoint also rotates and issues a new token with fresh 48h TTL.
    const resendRes = await panelRequest(
      owner,
      "POST",
      `/panel/members/invitations/${second.invitation.id}/resend`,
    );
    expect(resendRes.status).toBe(201);
    const third = panelInvitationSchema.parse(await readJson(resendRes));
    expect(third.id).not.toBe(second.invitation.id);
    expect(third.role).toBe("editor");

    const thirdEmail = findLastEmailTo(email)!;
    const thirdToken = extractInviteToken(thirdEmail.text);
    expect(thirdToken).not.toBe(second.rawToken);

    const listRes = await panelRequest(owner, "GET", "/panel/members");
    const list = panelMemberListSchema.parse(await readJson(listRes));
    expect(list.invitations).toHaveLength(1);
    expect(list.invitations[0]?.id).toBe(third.id);

    // Old tokens are rejected as revoked; newest token works.
    await expectErrorReason(
      await getJson(`/auth/store/invitations/preview?token=${encodeURIComponent(first.rawToken)}`, {
        "x-store-slug": owner.slug,
      }),
      410,
      "GONE",
      MEMBER_ERROR_REASONS.invitationRevoked,
    );
    await expectErrorReason(
      await getJson(`/auth/store/invitations/preview?token=${encodeURIComponent(second.rawToken)}`, {
        "x-store-slug": owner.slug,
      }),
      410,
      "GONE",
      MEMBER_ERROR_REASONS.invitationRevoked,
    );

    const previewRes = await getJson(
      `/auth/store/invitations/preview?token=${encodeURIComponent(thirdToken)}`,
      { "x-store-slug": owner.slug },
    );
    expect(previewRes.status).toBe(200);
  });

  it("revokes pending invitation via DELETE /panel/members/invitations/:id", async () => {
    const owner = await createStore();
    const email = uniqueEmail("revoke");
    const { invitation, rawToken } = await inviteAndReadToken(owner, email, "reader");

    const delRes = await panelRequest(owner, "DELETE", `/panel/members/invitations/${invitation.id}`);
    expect(delRes.status).toBe(204);

    const listRes = await panelRequest(owner, "GET", "/panel/members");
    const list = panelMemberListSchema.parse(await readJson(listRes));
    expect(list.invitations).toHaveLength(0);

    await expectErrorReason(
      await getJson(`/auth/store/invitations/preview?token=${encodeURIComponent(rawToken)}`, {
        "x-store-slug": owner.slug,
      }),
      410,
      "GONE",
      MEMBER_ERROR_REASONS.invitationRevoked,
    );
  });

  it("rejects revoking a time-expired pending invitation with 410 INVITATION_EXPIRED and allows resending an expired one", async () => {
    const owner = await createStore();

    // Time-expired invitation still marked pending in D1 -> DELETE marks expired and returns 410.
    const expiredForRevoke = await inviteAndReadToken(owner, uniqueEmail("revoke-exp"), "reader");
    await testEnv.DB.prepare("UPDATE store_invitations SET expires_at = ? WHERE id = ?")
      .bind(Date.now() - 1_000, expiredForRevoke.invitation.id)
      .run();

    await expectErrorReason(
      await panelRequest(
        owner,
        "DELETE",
        `/panel/members/invitations/${expiredForRevoke.invitation.id}`,
      ),
      410,
      "GONE",
      MEMBER_ERROR_REASONS.invitationExpired,
    );

    const revokedRow = await testEnv.DB.prepare("SELECT status FROM store_invitations WHERE id = ?")
      .bind(expiredForRevoke.invitation.id)
      .first<{ status: string }>();
    expect(revokedRow?.status).toBe("expired");

    // Resending an invitation whose D1 status is 'expired' rotates and issues a working token.
    const expiredForResend = await inviteAndReadToken(owner, uniqueEmail("resend-exp"), "editor");
    await testEnv.DB.prepare(
      "UPDATE store_invitations SET status = 'expired', expires_at = ? WHERE id = ?",
    )
      .bind(Date.now() - 1_000, expiredForResend.invitation.id)
      .run();

    const resendRes = await panelRequest(
      owner,
      "POST",
      `/panel/members/invitations/${expiredForResend.invitation.id}/resend`,
    );
    expect(resendRes.status).toBe(201);
    const renewed = panelInvitationSchema.parse(await readJson(resendRes));
    expect(renewed.id).not.toBe(expiredForResend.invitation.id);
    expect(renewed.status).toBe("pending");

    const renewedEmail = findLastEmailTo(expiredForResend.invitation.email)!;
    const renewedToken = extractInviteToken(renewedEmail.text);
    const previewRes = await getJson(
      `/auth/store/invitations/preview?token=${encodeURIComponent(renewedToken)}`,
      { "x-store-slug": owner.slug },
    );
    expect(previewRes.status).toBe(200);
  });

  it("rejects invalid invite inputs, owner role, existing store members, non-owners, and cross-store resend/revoke", async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    const editorA = await createStoreMember(storeA, "editor");
    const readerA = await createStoreMember(storeA, "reader");

    // Non-owner roles cannot invite, resend, or revoke.
    const { invitation: invA } = await inviteAndReadToken(storeA, uniqueEmail("target"), "reader");
    for (const actor of [editorA, readerA]) {
      await expectErrorReason(
        await panelRequest(actor, "POST", "/panel/members/invite", {
          email: uniqueEmail("blocked"),
          role: "reader",
        }),
        403,
        "FORBIDDEN",
        MEMBER_ERROR_REASONS.roleForbidden,
      );
      await expectErrorReason(
        await panelRequest(actor, "POST", `/panel/members/invitations/${invA.id}/resend`),
        403,
        "FORBIDDEN",
        MEMBER_ERROR_REASONS.roleForbidden,
      );
      await expectErrorReason(
        await panelRequest(actor, "DELETE", `/panel/members/invitations/${invA.id}`),
        403,
        "FORBIDDEN",
        MEMBER_ERROR_REASONS.roleForbidden,
      );
    }

    // Invalid payloads -> 400 VALIDATION_ERROR (never creates anything).
    const invalidPayloads = [
      { email: uniqueEmail("owner-role"), role: "owner" },
      { email: uniqueEmail("admin-role"), role: "admin" },
      { email: uniqueEmail("no-role") },
      { email: "not-an-email", role: "editor" },
      { email: uniqueEmail("extra"), role: "editor", storeId: storeA.storeId },
    ];
    for (const payload of invalidPayloads) {
      const res = await panelRequest(storeA, "POST", "/panel/members/invite", payload);
      expect(res.status).toBe(400);
      expect(await readJson(res)).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }

    // Inviting an existing member of THIS store (owner or editor) -> 409 ALREADY_STORE_MEMBER, no email sent.
    const outboxBeforeSelf = emailOutbox.length;
    for (const existingEmail of [storeA.email, editorA.email, readerA.email]) {
      const res = await panelRequest(storeA, "POST", "/panel/members/invite", {
        email: existingEmail,
        role: "reader",
      });
      await expectErrorReason(res, 409, "CONFLICT", MEMBER_ERROR_REASONS.alreadyStoreMember);
    }
    expect(emailOutbox).toHaveLength(outboxBeforeSelf);

    // Cross-store resend / revoke -> 404 INVITATION_NOT_FOUND.
    await expectErrorReason(
      await panelRequest(storeB, "POST", `/panel/members/invitations/${invA.id}/resend`),
      404,
      "NOT_FOUND",
      MEMBER_ERROR_REASONS.invitationNotFound,
    );
    await expectErrorReason(
      await panelRequest(storeB, "DELETE", `/panel/members/invitations/${invA.id}`),
      404,
      "NOT_FOUND",
      MEMBER_ERROR_REASONS.invitationNotFound,
    );

    // Resend / revoke on revoked or accepted invitations.
    expect((await panelRequest(storeA, "DELETE", `/panel/members/invitations/${invA.id}`)).status).toBe(
      204,
    );
    await expectErrorReason(
      await panelRequest(storeA, "POST", `/panel/members/invitations/${invA.id}/resend`),
      409,
      "CONFLICT",
      MEMBER_ERROR_REASONS.invitationRevoked,
    );
    await expectErrorReason(
      await panelRequest(storeA, "DELETE", `/panel/members/invitations/${invA.id}`),
      409,
      "CONFLICT",
      MEMBER_ERROR_REASONS.invitationRevoked,
    );

    const acceptedInvite = await inviteAndReadToken(storeA, uniqueEmail("used-inv"), "reader");
    expect(
      (
        await postJson(
          "/auth/store/invitations/accept",
          { token: acceptedInvite.rawToken, name: "Usado", password: STORE_PASSWORD },
          { "x-store-slug": storeA.slug },
        )
      ).status,
    ).toBe(201);
    await expectErrorReason(
      await panelRequest(
        storeA,
        "POST",
        `/panel/members/invitations/${acceptedInvite.invitation.id}/resend`,
      ),
      409,
      "CONFLICT",
      MEMBER_ERROR_REASONS.invitationAlreadyUsed,
    );
    await expectErrorReason(
      await panelRequest(storeA, "DELETE", `/panel/members/invitations/${acceptedInvite.invitation.id}`),
      409,
      "CONFLICT",
      MEMBER_ERROR_REASONS.invitationAlreadyUsed,
    );
  });
});

describe("Public invitation preview & accept (/auth/store/invitations/*)", () => {
  it("accepts editor and reader invitations atomically without creating a session, then allows login with assigned role", async () => {
    const owner = await createStore();

    for (const role of ["editor", "reader"] as const) {
      const invitedEmail = uniqueEmail(`accept-${role}`);
      const { invitation, rawToken } = await inviteAndReadToken(owner, invitedEmail, role);

      const previewRes = await getJson(
        `/auth/store/invitations/preview?token=${encodeURIComponent(rawToken)}`,
        { "x-store-slug": owner.slug },
      );
      expect(previewRes.status).toBe(200);
      const preview = memberInvitePreviewSchema.parse(await readJson(previewRes));
      expect(preview).toMatchObject({
        email: invitedEmail,
        role,
        store: { id: owner.storeId, slug: owner.slug },
      });

      const acceptRes = await postJson(
        "/auth/store/invitations/accept",
        { token: rawToken, name: `Nuevo ${role}`, password: STORE_PASSWORD },
        { "x-store-slug": owner.slug },
      );
      expect(acceptRes.status).toBe(201);
      expect(hasLiveCookie(acceptRes, "store.session_token")).toBe(false);
      expect(acceptRes.headers.getSetCookie()).toHaveLength(0);

      const accepted = memberInviteAcceptResponseSchema.parse(await readJson(acceptRes));
      expect(accepted).toMatchObject({
        user: { email: invitedEmail, name: `Nuevo ${role}` },
        store: { id: owner.storeId, slug: owner.slug },
        role,
      });

      // Verify D1 state: email_verified = 1, no session created, invitation marked accepted.
      const dbUser = await testEnv.DB.prepare(
        "SELECT id, email_verified FROM store_users WHERE email = ?",
      )
        .bind(invitedEmail)
        .first<{ id: string; email_verified: number }>();
      expect(dbUser?.email_verified).toBe(1);

      const dbSessions = await testEnv.DB.prepare(
        "SELECT id FROM store_sessions WHERE user_id = ?",
      )
        .bind(dbUser!.id)
        .all();
      expect(dbSessions.results).toHaveLength(0);

      const dbInv = await testEnv.DB.prepare(
        "SELECT status, accepted_at FROM store_invitations WHERE id = ?",
      )
        .bind(invitation.id)
        .first<{ status: string; accepted_at: number | null }>();
      expect(dbInv?.status).toBe("accepted");
      expect(dbInv?.accepted_at).not.toBeNull();

      // Reusing an accepted token must fail with 409 INVITATION_ALREADY_USED.
      await expectErrorReason(
        await postJson(
          "/auth/store/invitations/accept",
          { token: rawToken, name: "Reuso", password: STORE_PASSWORD },
          { "x-store-slug": owner.slug },
        ),
        409,
        "CONFLICT",
        MEMBER_ERROR_REASONS.invitationAlreadyUsed,
      );

      // Invited user can log in on the store host and gets the assigned role.
      const loginRes = await postJson(
        "/auth/store/login",
        { email: invitedEmail, password: STORE_PASSWORD },
        { "x-store-slug": owner.slug },
      );
      expect(loginRes.status).toBe(200);
      expect(await readJson(loginRes)).toMatchObject({ role });

      const cookie = cookiePair(loginRes, "store.session_token");
      const productsRes = await api("/panel/products", {
        headers: { cookie, "x-store-slug": owner.slug },
      });
      expect(productsRes.status).toBe(200);

      await expectErrorReason(
        await api("/panel/members", {
          headers: { cookie, "x-store-slug": owner.slug },
        }),
        403,
        "FORBIDDEN",
        MEMBER_ERROR_REASONS.roleForbidden,
      );
    }
  });

  it("rejects invalid, expired, used, revoked, cross-host, and conflicting-email invitations without creating rows", async () => {
    const storeA = await createStore();
    const storeB = await createStore();

    // 1. Unknown token -> 400 INVITATION_INVALID (both preview and accept).
    await expectErrorReason(
      await getJson("/auth/store/invitations/preview?token=nonexistent-token-12345", {
        "x-store-slug": storeA.slug,
      }),
      400,
      "VALIDATION_ERROR",
      MEMBER_ERROR_REASONS.invitationInvalid,
    );
    await expectErrorReason(
      await postJson("/auth/store/invitations/accept", {
        token: "nonexistent-token-12345",
        name: "Nadie",
        password: STORE_PASSWORD,
      }),
      400,
      "VALIDATION_ERROR",
      MEMBER_ERROR_REASONS.invitationInvalid,
    );

    // 2. Expired token -> 410 INVITATION_EXPIRED (both preview and accept).
    const expiredEmail = uniqueEmail("expired");
    const expired = await inviteAndReadToken(storeA, expiredEmail, "reader");
    await testEnv.DB.prepare("UPDATE store_invitations SET expires_at = ? WHERE id = ?")
      .bind(Date.now() - 1000, expired.invitation.id)
      .run();

    await expectErrorReason(
      await getJson(`/auth/store/invitations/preview?token=${encodeURIComponent(expired.rawToken)}`, {
        "x-store-slug": storeA.slug,
      }),
      410,
      "GONE",
      MEMBER_ERROR_REASONS.invitationExpired,
    );
    await expectErrorReason(
      await postJson("/auth/store/invitations/accept", {
        token: expired.rawToken,
        name: "Expirado",
        password: STORE_PASSWORD,
      }),
      410,
      "GONE",
      MEMBER_ERROR_REASONS.invitationExpired,
    );
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_users WHERE email = ?")
        .bind(expiredEmail)
        .first(),
    ).toBeNull();

    // 3. Cross-store host mismatch -> 400 INVITATION_INVALID (both preview and accept).
    const crossEmail = uniqueEmail("cross");
    const cross = await inviteAndReadToken(storeA, crossEmail, "editor");
    await expectErrorReason(
      await getJson(`/auth/store/invitations/preview?token=${encodeURIComponent(cross.rawToken)}`, {
        "x-store-slug": storeB.slug,
      }),
      400,
      "VALIDATION_ERROR",
      MEMBER_ERROR_REASONS.invitationInvalid,
    );
    await expectErrorReason(
      await postJson(
        "/auth/store/invitations/accept",
        { token: cross.rawToken, name: "Cross", password: STORE_PASSWORD },
        { "x-store-slug": storeB.slug },
      ),
      400,
      "VALIDATION_ERROR",
      MEMBER_ERROR_REASONS.invitationInvalid,
    );

    const now = Date.now();

    // 4. Defensive check: pending invitation whose email became a member of THIS store
    // while invitation stays pending -> 409 ALREADY_STORE_MEMBER (no 500 or INVITATION_*).
    const selfRaceEmail = uniqueEmail("self-race");
    const selfRace = await inviteAndReadToken(storeA, selfRaceEmail, "reader");
    const selfRaceUserId = crypto.randomUUID();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'YaMiembro', ?, ?)",
      ).bind(selfRaceUserId, storeA.storeId, selfRaceEmail, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, 'reader', ?, ?)",
      ).bind(crypto.randomUUID(), storeA.storeId, selfRaceUserId, now, now),
    ]);

    await expectErrorReason(
      await postJson(
        "/auth/store/invitations/accept",
        { token: selfRace.rawToken, name: "Ya Miembro", password: STORE_PASSWORD },
        { "x-store-slug": storeA.slug },
      ),
      409,
      "CONFLICT",
      MEMBER_ERROR_REASONS.alreadyStoreMember,
    );
    const selfRaceInv = await testEnv.DB.prepare(
      "SELECT status FROM store_invitations WHERE id = ?",
    )
      .bind(selfRace.invitation.id)
      .first<{ status: string }>();
    expect(selfRaceInv?.status).toBe("pending");

    // 5. Validation errors -> 400 VALIDATION_ERROR (never 500).
    for (const badBody of [
      { token: cross.rawToken, name: "A", password: STORE_PASSWORD },
      { token: cross.rawToken, name: "Valido", password: "123" },
      { token: "   ", name: "Valido", password: STORE_PASSWORD },
      { token: cross.rawToken, name: "Valido", password: STORE_PASSWORD, storeId: storeA.storeId },
    ]) {
      const res = await postJson("/auth/store/invitations/accept", badBody);
      expect(res.status).toBe(400);
      expect(await readJson(res)).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }
  });

  it("handles concurrent double-accept of the same token with 201 and 409 INVITATION_ALREADY_USED", async () => {
    const owner = await createStore();
    const email = uniqueEmail("concurrent");
    const { rawToken } = await inviteAndReadToken(owner, email, "editor");

    const [resA, resB] = await Promise.all([
      postJson(
        "/auth/store/invitations/accept",
        { token: rawToken, name: "Usuario A", password: STORE_PASSWORD },
        { "x-store-slug": owner.slug },
      ),
      postJson(
        "/auth/store/invitations/accept",
        { token: rawToken, name: "Usuario B", password: STORE_PASSWORD },
        { "x-store-slug": owner.slug },
      ),
    ]);

    const sorted = [resA, resB].sort((left, right) => left.status - right.status);
    expect(sorted[0]?.status).toBe(201);
    await expectErrorReason(
      sorted[1]!,
      409,
      "CONFLICT",
      MEMBER_ERROR_REASONS.invitationAlreadyUsed,
    );
  });

  it("allows inviting, resending, and accepting an email already used in another store as an independent account (E05 #130)", async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    const editorBPass = "EditorBPass123!";
    const editorB = await createStoreMember(storeB, "editor", { password: editorBPass });

    // Inviting storeB's owner and editor emails into storeA succeeds and sends emails.
    const outboxBefore = emailOutbox.length;
    const ownerInvite = await inviteAndReadToken(storeA, storeB.email, "reader");
    expect(ownerInvite.invitation.status).toBe("pending");

    const editorInvite = await inviteAndReadToken(storeA, editorB.email, "editor");
    expect(editorInvite.invitation.status).toBe("pending");
    expect(emailOutbox.length).toBe(outboxBefore + 2);

    // Resending the invitation for an email that exists in another store also succeeds and rotates token.
    const resendRes = await panelRequest(
      storeA,
      "POST",
      `/panel/members/invitations/${editorInvite.invitation.id}/resend`,
    );
    expect(resendRes.status).toBe(201);
    const resent = panelInvitationSchema.parse(await readJson(resendRes));
    expect(resent.id).not.toBe(editorInvite.invitation.id);
    const resentToken = extractInviteToken(findLastEmailTo(editorB.email)!.text);
    expect(resentToken).not.toBe(editorInvite.rawToken);

    // Accept on storeA with a different password than storeB.
    const passA = "EditorAPass456!";
    const acceptRes = await postJson(
      "/auth/store/invitations/accept",
      { token: resentToken, name: "Ana en Tienda A", password: passA },
      { "x-store-slug": storeA.slug },
    );
    expect(acceptRes.status).toBe(201);
    expect(hasLiveCookie(acceptRes, "store.session_token")).toBe(false);
    expect(acceptRes.headers.getSetCookie()).toHaveLength(0);

    const accepted = memberInviteAcceptResponseSchema.parse(await readJson(acceptRes));
    expect(accepted.user.email).toBe(editorB.email);
    expect(accepted.user.id).not.toBe(editorB.userId);
    expect(accepted.store.id).toBe(storeA.storeId);
    expect(accepted.role).toBe("editor");

    // Verify new store_users row scoped to storeA and store_members row created.
    const dbUserA = await testEnv.DB.prepare(
      "SELECT store_id, email_verified FROM store_users WHERE id = ?",
    )
      .bind(accepted.user.id)
      .first<{ store_id: string; email_verified: number }>();
    expect(dbUserA).toEqual({ store_id: storeA.storeId, email_verified: 1 });

    // Store B keeps its password and live session.
    expect(
      (await getJson("/auth/store/session", { cookie: editorB.cookie, "x-store-slug": storeB.slug }))
        .status,
    ).toBe(200);
    expect(
      (
        await postJson(
          "/auth/store/login",
          { email: editorB.email, password: editorBPass },
          { "x-store-slug": storeB.slug },
        )
      ).status,
    ).toBe(200);

    // Store A login works with the new password and accesses /panel/products.
    const loginA = await postJson(
      "/auth/store/login",
      { email: editorB.email, password: passA },
      { "x-store-slug": storeA.slug },
    );
    expect(loginA.status).toBe(200);
    expect(await readJson(loginA)).toMatchObject({ role: "editor", store: { id: storeA.storeId } });
    const cookieA = cookiePair(loginA, "store.session_token");

    expect(
      (await api("/panel/products", { headers: { cookie: cookieA, "x-store-slug": storeA.slug } }))
        .status,
    ).toBe(200);

    // Cross-store credentials and session cookies are rejected.
    const passAOnB = await postJson(
      "/auth/store/login",
      { email: editorB.email, password: passA },
      { "x-store-slug": storeB.slug },
    );
    expect(passAOnB.status).toBe(401);
    expect(hasLiveCookie(passAOnB, "store.session_token")).toBe(false);

    const passBOnA = await postJson(
      "/auth/store/login",
      { email: editorB.email, password: editorBPass },
      { "x-store-slug": storeA.slug },
    );
    expect(passBOnA.status).toBe(401);
    expect(hasLiveCookie(passBOnA, "store.session_token")).toBe(false);

    await expectErrorReason(
      await api("/panel/store", { headers: { cookie: cookieA, "x-store-slug": storeB.slug } }),
      403,
      "FORBIDDEN",
      "STORE_MISMATCH",
    );
    await expectErrorReason(
      await api("/panel/store", { headers: { cookie: editorB.cookie, "x-store-slug": storeA.slug } }),
      403,
      "FORBIDDEN",
      "STORE_MISMATCH",
    );

    // Re-inviting the same email to storeA now fails with 409 ALREADY_STORE_MEMBER.
    await expectErrorReason(
      await panelRequest(storeA, "POST", "/panel/members/invite", {
        email: editorB.email,
        role: "reader",
      }),
      409,
      "CONFLICT",
      MEMBER_ERROR_REASONS.alreadyStoreMember,
    );

    // Expelling the member from storeA removes storeA rows and leaves storeB completely intact.
    const memberRowA = await testEnv.DB.prepare(
      "SELECT id FROM store_members WHERE store_id = ? AND user_id = ?",
    )
      .bind(storeA.storeId, accepted.user.id)
      .first<{ id: string }>();
    expect(memberRowA).toBeTruthy();

    expect((await panelRequest(storeA, "DELETE", `/panel/members/${memberRowA!.id}`)).status).toBe(
      200,
    );
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_users WHERE id = ?")
        .bind(accepted.user.id)
        .first(),
    ).toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_accounts WHERE user_id = ?")
        .bind(accepted.user.id)
        .first(),
    ).toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_sessions WHERE user_id = ?")
        .bind(accepted.user.id)
        .first(),
    ).toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_members WHERE id = ?")
        .bind(memberRowA!.id)
        .first(),
    ).toBeNull();

    // Store B member, password, and session survive expulsion from storeA.
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_users WHERE id = ?")
        .bind(editorB.userId)
        .first(),
    ).not.toBeNull();
    expect(
      (await getJson("/auth/store/session", { cookie: editorB.cookie, "x-store-slug": storeB.slug }))
        .status,
    ).toBe(200);
    expect(
      (
        await postJson(
          "/auth/store/login",
          { email: editorB.email, password: editorBPass },
          { "x-store-slug": storeB.slug },
        )
      ).status,
    ).toBe(200);
  });

  it("accepts a pending invitation in storeA even if the email joined storeB before acceptance", async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    const raceEmail = uniqueEmail("race-cross-store");
    const race = await inviteAndReadToken(storeA, raceEmail, "editor");
    const otherUserId = crypto.randomUUID();
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Otro', ?, ?)",
      ).bind(otherUserId, storeB.storeId, raceEmail, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_members (id, store_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, 'editor', ?, ?)",
      ).bind(crypto.randomUUID(), storeB.storeId, otherUserId, now, now),
    ]);

    const acceptRes = await postJson(
      "/auth/store/invitations/accept",
      { token: race.rawToken, name: "Race A", password: STORE_PASSWORD },
      { "x-store-slug": storeA.slug },
    );
    expect(acceptRes.status).toBe(201);
    const accepted = memberInviteAcceptResponseSchema.parse(await readJson(acceptRes));
    expect(accepted.user.id).not.toBe(otherUserId);
    expect(accepted.store.id).toBe(storeA.storeId);

    // Store B row remains untouched.
    expect(
      await testEnv.DB.prepare("SELECT store_id FROM store_users WHERE id = ?")
        .bind(otherUserId)
        .first<{ store_id: string }>(),
    ).toEqual({ store_id: storeB.storeId });
  });

  it("returns 500 INTERNAL with requestId and no PII when an orphan store_users row exists without store_members", async () => {
    const owner = await createStore();
    const now = Date.now();
    const orphanInviteEmail = uniqueEmail("orphan-invite");
    const orphanInviteUserId = crypto.randomUUID();
    const orphanAcceptEmail = uniqueEmail("orphan-accept");
    const orphanAcceptUserId = crypto.randomUUID();

    // Seed pending invitation before creating the corrupt orphan row for accept.
    const { invitation: pendingAcceptInv, rawToken } = await inviteAndReadToken(
      owner,
      orphanAcceptEmail,
      "reader",
    );

    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Huérfano', ?, ?)",
      ).bind(orphanInviteUserId, owner.storeId, orphanInviteEmail, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_users (id, store_id, email, email_verified, name, created_at, updated_at) VALUES (?, ?, ?, 1, 'Huérfano', ?, ?)",
      ).bind(orphanAcceptUserId, owner.storeId, orphanAcceptEmail, now, now),
    ]);

    const outboxBefore = emailOutbox.length;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const inviteRes = await panelRequest(owner, "POST", "/panel/members/invite", {
        email: orphanInviteEmail,
        role: "editor",
      });
      expect(inviteRes.status).toBe(500);
      const inviteBody = await readJson<{
        error: { code: string; message: string; requestId: string };
      }>(inviteRes);
      expect(inviteBody.error.code).toBe("INTERNAL");
      expect(inviteBody.error.requestId).toBeTruthy();
      expect(JSON.stringify(inviteBody)).not.toContain(orphanInviteEmail);

      expect(emailOutbox).toHaveLength(outboxBefore);
      expect(
        await testEnv.DB.prepare(
          "SELECT id FROM store_invitations WHERE store_id = ? AND email = ?",
        )
          .bind(owner.storeId, orphanInviteEmail)
          .first(),
      ).toBeNull();

      const acceptRes = await postJson(
        "/auth/store/invitations/accept",
        { token: rawToken, name: "Nuevo", password: STORE_PASSWORD },
        { "x-store-slug": owner.slug },
      );
      expect(acceptRes.status).toBe(500);
      const acceptBody = await readJson<{
        error: { code: string; message: string; requestId: string };
      }>(acceptRes);
      expect(acceptBody.error.code).toBe("INTERNAL");
      expect(acceptBody.error.requestId).toBeTruthy();
      expect(JSON.stringify(acceptBody)).not.toContain(orphanAcceptEmail);

      const invRow = await testEnv.DB.prepare(
        "SELECT status FROM store_invitations WHERE id = ?",
      )
        .bind(pendingAcceptInv.id)
        .first<{ status: string }>();
      expect(invRow?.status).toBe("pending");

      expect(
        await testEnv.DB.prepare(
          "SELECT id FROM store_members WHERE store_id = ? AND user_id = ?",
        )
          .bind(owner.storeId, orphanAcceptUserId)
          .first(),
      ).toBeNull();
      const memberCount = await testEnv.DB.prepare(
        "SELECT COUNT(*) AS total FROM store_members WHERE store_id = ?",
      )
        .bind(owner.storeId)
        .first<{ total: number }>();
      expect(memberCount?.total).toBe(1);

      expect(
        await testEnv.DB.prepare("SELECT id FROM store_accounts WHERE user_id = ?")
          .bind(orphanAcceptUserId)
          .first(),
      ).toBeNull();
      const userCount = await testEnv.DB.prepare(
        "SELECT COUNT(*) AS total FROM store_users WHERE store_id = ? AND email = ?",
      )
        .bind(owner.storeId, orphanAcceptEmail)
        .first<{ total: number }>();
      expect(userCount?.total).toBe(1);

      const logs = spy.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
      expect(logs).toContain(inviteBody.error.requestId);
      expect(logs).toContain(acceptBody.error.requestId);
      expect(logs).toContain(owner.storeId);
      expect(logs).not.toContain(orphanInviteEmail);
      expect(logs).not.toContain(orphanAcceptEmail);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("PATCH /panel/members/:id & DELETE /panel/members/:id", () => {
  it("allows owner to toggle editor <-> reader and enforces role change immediately", async () => {
    const owner = await createStore();
    const member = await createStoreMember(owner, "editor");

    const toReader = await panelRequest(owner, "PATCH", `/panel/members/${member.memberId}`, {
      role: "reader",
    });
    expect(toReader.status).toBe(200);
    const updatedReader = panelMemberSchema.parse(await readJson(toReader));
    expect(updatedReader.role).toBe("reader");

    // Immediately forbidden from settings read without re-logging in.
    await expectErrorReason(
      await panelRequest(member, "GET", "/panel/store"),
      403,
      "FORBIDDEN",
      MEMBER_ERROR_REASONS.roleForbidden,
    );

    const toEditor = await panelRequest(owner, "PATCH", `/panel/members/${member.memberId}`, {
      role: "editor",
    });
    expect(toEditor.status).toBe(200);
    expect(panelMemberSchema.parse(await readJson(toEditor)).role).toBe("editor");
    expect((await panelRequest(member, "GET", "/panel/store")).status).toBe(200);
  });

  it("expels member atomically (membership, sessions, accounts, verifications, user) and revokes cookies", async () => {
    const owner = await createStore();
    const member = await createStoreMember(owner, "editor");

    // Seed verification rows for the member to ensure complete cleanup without orphans.
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), "reset-password:tok_1", member.userId, now + 60_000, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), `email:${member.email}`, "val", now + 60_000, now, now),
    ]);

    const delRes = await panelRequest(owner, "DELETE", `/panel/members/${member.memberId}`);
    expect(delRes.status).toBe(200);
    expect(memberRemoveResponseSchema.parse(await readJson(delRes))).toEqual({
      ok: true,
      removedMemberId: member.memberId,
    });

    // Zero orphan rows for the expelled user in D1.
    const [mRow, sRow, aRow, vRow, uRow] = await Promise.all([
      testEnv.DB.prepare("SELECT id FROM store_members WHERE user_id = ?")
        .bind(member.userId)
        .first(),
      testEnv.DB.prepare("SELECT id FROM store_sessions WHERE user_id = ?")
        .bind(member.userId)
        .first(),
      testEnv.DB.prepare("SELECT id FROM store_accounts WHERE user_id = ?")
        .bind(member.userId)
        .first(),
      testEnv.DB.prepare("SELECT id FROM store_verifications WHERE value = ? OR identifier = ?")
        .bind(member.userId, `email:${member.email}`)
        .first(),
      testEnv.DB.prepare("SELECT id FROM store_users WHERE id = ?").bind(member.userId).first(),
    ]);
    expect(mRow).toBeNull();
    expect(sRow).toBeNull();
    expect(aRow).toBeNull();
    expect(vRow).toBeNull();
    expect(uRow).toBeNull();

    // Owner remains completely intact.
    expect((await panelRequest(owner, "GET", "/panel/members")).status).toBe(200);

    // Expelled member's cookie stops working on the very next request and login fails.
    expect((await panelRequest(member, "GET", "/panel/products")).status).toBe(401);
    expect((await panelRequest(member, "GET", "/auth/store/session")).status).toBe(401);

    const relogin = await postJson(
      "/auth/store/login",
      { email: member.email, password: member.password },
      { "x-store-slug": owner.slug },
    );
    expect(relogin.status).toBe(401);
  });

  it("does not delete unrelated store_verifications whose identifier contains the expelled email as a substring", async () => {
    const owner = await createStore();
    const otherStore = await createStore();
    const shortEmail = `na.${Date.now().toString(36)}@example.com`;
    const member = await createStoreMember(owner, "editor", { email: shortEmail });

    const ownVerificationId = crypto.randomUUID();
    const superstringId1 = crypto.randomUUID();
    const superstringId2 = crypto.randomUUID();
    const now = Date.now();

    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(ownVerificationId, `email:${shortEmail}`, "own", now + 60_000, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(superstringId1, `email:a${shortEmail}`, otherStore.userId, now + 60_000, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(superstringId2, `a${shortEmail}`, otherStore.userId, now + 60_000, now, now),
    ]);

    expect((await panelRequest(owner, "DELETE", `/panel/members/${member.memberId}`)).status).toBe(
      200,
    );

    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?")
        .bind(ownVerificationId)
        .first(),
    ).toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?")
        .bind(superstringId1)
        .first(),
    ).not.toBeNull();
    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?")
        .bind(superstringId2)
        .first(),
    ).not.toBeNull();
  });

  it("forbids modifying or expelling owner, forbids non-owners, and enforces store isolation", async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    const editorA = await createStoreMember(storeA, "editor");
    const readerA = await createStoreMember(storeA, "reader");
    const memberB = await createStoreMember(storeB, "editor");

    const listA = panelMemberListSchema.parse(
      await readJson(await panelRequest(storeA, "GET", "/panel/members")),
    );
    const ownerMemberId = listA.members.find((m) => m.role === "owner")!.id;

    // Cannot update owner role or expel owner.
    await expectErrorReason(
      await panelRequest(storeA, "PATCH", `/panel/members/${ownerMemberId}`, { role: "editor" }),
      403,
      "FORBIDDEN",
      MEMBER_ERROR_REASONS.ownerRoleImmutable,
    );
    await expectErrorReason(
      await panelRequest(storeA, "DELETE", `/panel/members/${ownerMemberId}`),
      403,
      "FORBIDDEN",
      MEMBER_ERROR_REASONS.ownerRoleImmutable,
    );

    // Cannot set role to "owner" or pass invalid body.
    expect(
      (
        await panelRequest(storeA, "PATCH", `/panel/members/${editorA.memberId}`, {
          role: "owner",
        })
      ).status,
    ).toBe(400);

    // Non-owners cannot change roles or expel.
    for (const actor of [editorA, readerA]) {
      await expectErrorReason(
        await panelRequest(actor, "PATCH", `/panel/members/${editorA.memberId}`, {
          role: "reader",
        }),
        403,
        "FORBIDDEN",
        MEMBER_ERROR_REASONS.roleForbidden,
      );
      await expectErrorReason(
        await panelRequest(actor, "DELETE", `/panel/members/${readerA.memberId}`),
        403,
        "FORBIDDEN",
        MEMBER_ERROR_REASONS.roleForbidden,
      );
    }

    // Cross-store member ID -> 404 MEMBER_NOT_FOUND.
    await expectErrorReason(
      await panelRequest(storeA, "PATCH", `/panel/members/${memberB.memberId}`, {
        role: "reader",
      }),
      404,
      "NOT_FOUND",
      MEMBER_ERROR_REASONS.memberNotFound,
    );
    await expectErrorReason(
      await panelRequest(storeA, "DELETE", `/panel/members/${memberB.memberId}`),
      404,
      "NOT_FOUND",
      MEMBER_ERROR_REASONS.memberNotFound,
    );

    // Malformed resource ids (whitespace or >64 chars) -> 400 VALIDATION_ERROR.
    const tooLongId = "x".repeat(65);
    for (const badId of [tooLongId, "%20%20"]) {
      const patchMember = await panelRequest(storeA, "PATCH", `/panel/members/${badId}`, {
        role: "reader",
      });
      expect(patchMember.status).toBe(400);
      expect(await readJson(patchMember)).toMatchObject({ error: { code: "VALIDATION_ERROR" } });

      const delMember = await panelRequest(storeA, "DELETE", `/panel/members/${badId}`);
      expect(delMember.status).toBe(400);
      expect(await readJson(delMember)).toMatchObject({ error: { code: "VALIDATION_ERROR" } });

      const resendInv = await panelRequest(
        storeA,
        "POST",
        `/panel/members/invitations/${badId}/resend`,
      );
      expect(resendInv.status).toBe(400);
      expect(await readJson(resendInv)).toMatchObject({ error: { code: "VALIDATION_ERROR" } });

      const delInv = await panelRequest(storeA, "DELETE", `/panel/members/invitations/${badId}`);
      expect(delInv.status).toBe(400);
      expect(await readJson(delInv)).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }
  });

  it("supports unlimited members without seat cap and fails closed when config is missing", async () => {
    const owner = await createStore();
    const invitedRoles = ["editor", "reader", "editor", "reader"] as const;

    for (const role of invitedRoles) {
      const email = uniqueEmail(`unlimited-${role}`);
      const { rawToken } = await inviteAndReadToken(owner, email, role);
      const acceptRes = await postJson(
        "/auth/store/invitations/accept",
        { token: rawToken, name: `Miembro ${role}`, password: STORE_PASSWORD },
        { "x-store-slug": owner.slug },
      );
      expect(acceptRes.status).toBe(201);
    }

    const list = panelMemberListSchema.parse(
      await readJson(await panelRequest(owner, "GET", "/panel/members")),
    );
    expect(list.members).toHaveLength(5);

    // No silent fallback when secret or STORE_ORIGIN_TEMPLATE is missing.
    await withEnv({ STORE_ORIGIN_TEMPLATE: "" }, async () => {
      const res = await panelRequest(owner, "POST", "/panel/members/invite", {
        email: uniqueEmail("nofallback-origin"),
        role: "reader",
      });
      expect(res.status).toBe(503);
    });

    await withEnv({ BETTER_AUTH_SECRET_STORE: "" }, async () => {
      const res = await getJson("/auth/store/invitations/preview?token=abc");
      expect(res.status).toBe(503);
    });

    // Keep unused import guard satisfied by exercising hashPassword compatibility if needed.
    expect(typeof hashPassword).toBe("function");
  });
});

describe("invitation email uses store theme colors", () => {
  it("paints invite and resend with Velvet Noir hex colors", async () => {
    const owner = await createStore({ themeId: "velvet-noir" });
    const email = uniqueEmail("theme-velvet");
    const { invitation } = await inviteAndReadToken(owner, email, "editor");

    const first = findLastEmailTo(email)!;
    expect(first.html).toContain("background:#000000;color:#E2E2E2");
    expect(first.html).toContain("background:#F9F9F9");
    expect(first.html).toContain("background:#FFFFFF");
    expect(first.html).toContain("color:#1B1B1B");
    expect(first.html).toContain("color:#474747");
    expect(first.html).toContain("border:1px solid #C6C6C6");
    expect(first.html).not.toContain("#C09299");
    expect(first.html).not.toContain("#FFF8F7");

    const resendRes = await panelRequest(
      owner,
      "POST",
      `/panel/members/invitations/${invitation.id}/resend`,
    );
    expect(resendRes.status).toBe(201);
    const resent = findLastEmailTo(email)!;
    expect(resent.text).not.toBe(first.text);
    expect(resent.html).toContain("background:#000000;color:#E2E2E2");
    expect(resent.html).toContain("background:#F9F9F9");
    expect(resent.html).not.toContain("#C09299");
  });

  it("paints a second theme (Urban Slate) with its own hex colors", async () => {
    const owner = await createStore({ themeId: "urban-slate" });
    const email = uniqueEmail("theme-slate");
    await inviteAndReadToken(owner, email, "reader");

    const message = findLastEmailTo(email)!;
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

  it("returns 500 + log with requestId and no PII when the store theme is invalid", async () => {
    const owner = await createStore({ themeId: "velvet-noir" });
    const existingEmail = uniqueEmail("theme-invalid-existing");
    const { invitation } = await inviteAndReadToken(owner, existingEmail, "editor");

    await testEnv.DB.prepare("UPDATE store SET theme_id = 'no-existe' WHERE id = ?")
      .bind(owner.storeId)
      .run();

    const newEmail = uniqueEmail("theme-invalid-new");
    const outboxBefore = emailOutbox.length;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const inviteRes = await panelRequest(owner, "POST", "/panel/members/invite", {
        email: newEmail,
        role: "editor",
      });
      expect(inviteRes.status).toBe(500);
      const inviteBody = await readJson<{
        error: { code: string; message: string; requestId: string };
      }>(inviteRes);
      expect(inviteBody.error.code).toBe("INTERNAL");
      expect(inviteBody.error.requestId).toBeTruthy();
      expect(JSON.stringify(inviteBody)).not.toContain("no-existe");
      expect(JSON.stringify(inviteBody)).not.toContain(newEmail);

      const beforeResend = await testEnv.DB.prepare(
        "SELECT token_hash, expires_at, status FROM store_invitations WHERE id = ?",
      )
        .bind(invitation.id)
        .first<{ token_hash: string; expires_at: number; status: string }>();
      expect(beforeResend).toBeTruthy();

      const resendRes = await panelRequest(
        owner,
        "POST",
        `/panel/members/invitations/${invitation.id}/resend`,
      );
      expect(resendRes.status).toBe(500);
      const resendBody = await readJson<{
        error: { code: string; message: string; requestId: string };
      }>(resendRes);
      expect(resendBody.error.code).toBe("INTERNAL");
      expect(resendBody.error.requestId).toBeTruthy();
      expect(JSON.stringify(resendBody)).not.toContain(existingEmail);

      const afterResend = await testEnv.DB.prepare(
        "SELECT token_hash, expires_at, status FROM store_invitations WHERE id = ?",
      )
        .bind(invitation.id)
        .first<{ token_hash: string; expires_at: number; status: string }>();
      expect(afterResend).toEqual(beforeResend);

      expect(emailOutbox).toHaveLength(outboxBefore);
      const created = await testEnv.DB.prepare(
        "SELECT id FROM store_invitations WHERE store_id = ? AND email = ?",
      )
        .bind(owner.storeId, newEmail)
        .first();
      expect(created).toBeNull();

      const logs = spy.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
      expect(logs).toContain(inviteBody.error.requestId);
      expect(logs).toContain(resendBody.error.requestId);
      expect(logs).not.toContain(newEmail);
      expect(logs).not.toContain(existingEmail);
      expect(logs).not.toContain("no-existe");
    } finally {
      spy.mockRestore();
    }
  });
});

describe("invitation email includes the store logo", () => {
  it("renders the store logo on invite and resend when store.logoKey is set", async () => {
    const owner = await createStore({ themeId: "velvet-noir" });
    const logoKey = `stores/${owner.storeId}/logo/logo-test.webp`;
    await testEnv.DB.prepare("UPDATE store SET logo_key = ? WHERE id = ?")
      .bind(logoKey, owner.storeId)
      .run();

    const email = uniqueEmail("logo-invite");
    const { invitation } = await inviteAndReadToken(owner, email, "editor");
    const first = findLastEmailTo(email)!;
    expect(first.html).toContain(
      `<img src="http://127.0.0.1:9797/media/${logoKey}" alt="Tienda Ejemplo" style="max-height:48px;max-width:160px;height:auto;width:auto;display:block;margin:0 0 16px;border:0">`,
    );
    expect(first.html.indexOf("<img")).toBeGreaterThan(-1);
    expect(first.html.indexOf("<img")).toBeLessThan(first.html.indexOf("<h1"));
    expect(first.html).not.toMatch(/oklch\(/i);
    expect(first.html).not.toMatch(/var\(--/);
    expect(first.text).not.toContain("<img");

    const resendRes = await panelRequest(
      owner,
      "POST",
      `/panel/members/invitations/${invitation.id}/resend`,
    );
    expect(resendRes.status).toBe(201);
    const resent = findLastEmailTo(email)!;
    expect(resent.text).not.toBe(first.text);
    expect(resent.html).toContain(
      `<img src="http://127.0.0.1:9797/media/${logoKey}" alt="Tienda Ejemplo"`,
    );
  });

  it("omits any img tag and does not require MEDIA_BASE_URL when store.logoKey is null", async () => {
    const owner = await createStore({ themeId: "velvet-noir" });
    const email = uniqueEmail("logo-none");
    await withEnv({ MEDIA_BASE_URL: "" }, async () => {
      await inviteAndReadToken(owner, email, "reader");
    });

    const message = findLastEmailTo(email)!;
    expect(message.html).not.toContain("<img");
    expect(message.text).not.toContain("<img");
  });

  it("fails 503 MEDIA_BASE_URL_MISSING before mutating invitations or sending email when the store has a logo", async () => {
    const owner = await createStore({ themeId: "velvet-noir" });
    const logoKey = `stores/${owner.storeId}/logo/logo-test.webp`;
    await testEnv.DB.prepare("UPDATE store SET logo_key = ? WHERE id = ?")
      .bind(logoKey, owner.storeId)
      .run();

    const existingEmail = uniqueEmail("logo-nobase-existing");
    const { invitation } = await inviteAndReadToken(owner, existingEmail, "editor");
    const beforeRow = await testEnv.DB.prepare(
      "SELECT token_hash, expires_at, status FROM store_invitations WHERE id = ?",
    )
      .bind(invitation.id)
      .first<{ token_hash: string; expires_at: number; status: string }>();
    expect(beforeRow).toBeTruthy();

    const newEmail = uniqueEmail("logo-nobase-new");
    const outboxBefore = emailOutbox.length;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const mediaBaseUrl of ["", "https://bucket.tucatalogo.live/"]) {
        await withEnv({ MEDIA_BASE_URL: mediaBaseUrl }, async () => {
          const inviteRes = await panelRequest(owner, "POST", "/panel/members/invite", {
            email: newEmail,
            role: "editor",
          });
          expect(inviteRes.status).toBe(503);
          expect(await readJson(inviteRes)).toMatchObject({
            error: { code: "SERVICE_UNAVAILABLE", reason: "MEDIA_BASE_URL_MISSING" },
          });

          const resendRes = await panelRequest(
            owner,
            "POST",
            `/panel/members/invitations/${invitation.id}/resend`,
          );
          expect(resendRes.status).toBe(503);
          expect(await readJson(resendRes)).toMatchObject({
            error: { code: "SERVICE_UNAVAILABLE", reason: "MEDIA_BASE_URL_MISSING" },
          });
        });
      }

      expect(emailOutbox).toHaveLength(outboxBefore);
      const afterRow = await testEnv.DB.prepare(
        "SELECT token_hash, expires_at, status FROM store_invitations WHERE id = ?",
      )
        .bind(invitation.id)
        .first<{ token_hash: string; expires_at: number; status: string }>();
      expect(afterRow).toEqual(beforeRow);
      const created = await testEnv.DB.prepare(
        "SELECT id FROM store_invitations WHERE store_id = ? AND email = ?",
      )
        .bind(owner.storeId, newEmail)
        .first();
      expect(created).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
