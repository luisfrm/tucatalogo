import { describe, expect, it } from "vitest";

import {
  MEMBER_ERROR_REASONS,
  STORE_INVITATION_ROLES,
  STORE_INVITATION_STATUSES,
  STORE_ROLES,
  memberInviteAcceptResponseSchema,
  memberInviteAcceptSchema,
  memberInviteCreateSchema,
  memberInvitePreviewSchema,
  memberInviteResendSchema,
  memberInviteRevokeSchema,
  memberRemoveResponseSchema,
  memberRemoveSchema,
  memberRoleUpdateSchema,
  panelInvitationSchema,
  panelMemberListSchema,
  panelMemberSchema,
  panelStoreSchema,
  storeInvitationRoleSchema,
  storeInvitationStatusSchema,
  storeRoleSchema,
  storeSessionResponseSchema,
} from "../src/index";

describe("store roles and invitation enums", () => {
  it("storeRoleSchema matches migration 0004 CHECK values and rejects invalid roles", () => {
    expect(STORE_ROLES).toEqual(["owner", "editor", "reader"]);
    for (const role of STORE_ROLES) {
      expect(storeRoleSchema.safeParse(role).success).toBe(true);
    }

    for (const invalid of ["admin", "", null, undefined, "superadmin"]) {
      const parsed = storeRoleSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    }

    const adminResult = storeRoleSchema.safeParse("admin");
    expect(adminResult.success).toBe(false);
    if (!adminResult.success) {
      expect(adminResult.error.issues[0]?.message).toBe("Selecciona un rol válido");
    }
  });

  it("storeInvitationRoleSchema accepts editor/reader and rejects owner and admin", () => {
    expect(STORE_INVITATION_ROLES).toEqual(["editor", "reader"]);
    expect(storeInvitationRoleSchema.safeParse("editor").success).toBe(true);
    expect(storeInvitationRoleSchema.safeParse("reader").success).toBe(true);

    for (const invalid of ["owner", "admin"]) {
      const parsed = storeInvitationRoleSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe("El rol debe ser editor o lector");
      }
    }
  });

  it("storeInvitationStatusSchema matches migration 0004 CHECK values", () => {
    expect(STORE_INVITATION_STATUSES).toEqual(["pending", "accepted", "expired", "revoked"]);
    for (const status of STORE_INVITATION_STATUSES) {
      expect(storeInvitationStatusSchema.safeParse(status).success).toBe(true);
    }
    expect(storeInvitationStatusSchema.safeParse("active").success).toBe(false);
  });
});

describe("session and panel store role contract", () => {
  const baseSession = {
    user: { id: "usr-1", name: "Dueña", email: "owner@example.test" },
    store: { id: "store-1", slug: "mi-tienda", name: "Mi Tienda", status: "active" as const },
    expiresAt: "2026-01-08T00:00:00.000Z",
  };

  it("storeSessionResponseSchema accepts valid roles, stays optional without silent default, and rejects admin", () => {
    for (const role of STORE_ROLES) {
      const parsed = storeSessionResponseSchema.parse({ ...baseSession, role });
      expect(parsed.role).toBe(role);
    }

    const legacy = storeSessionResponseSchema.parse(baseSession);
    expect(legacy.role).toBeUndefined();

    expect(storeSessionResponseSchema.safeParse({ ...baseSession, role: "admin" }).success).toBe(
      false,
    );
  });

  const basePanelStore = {
    id: "store-1",
    slug: "mi-tienda",
    name: "Mi Tienda",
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
    owner: { id: "owner-1", email: "owner@example.test", name: "Dueña" },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  it("panelStoreSchema accepts valid roles, stays optional without silent default, and rejects admin", () => {
    for (const role of STORE_ROLES) {
      const parsed = panelStoreSchema.parse({ ...basePanelStore, role });
      expect(parsed.role).toBe(role);
    }

    const legacy = panelStoreSchema.parse(basePanelStore);
    expect(legacy.role).toBeUndefined();

    expect(panelStoreSchema.safeParse({ ...basePanelStore, role: "admin" }).success).toBe(false);
  });
});

describe("member and invitation input schemas", () => {
  it("memberInviteCreateSchema normalizes email, accepts editor/reader, and rejects owner/admin/malformed email/storeId", () => {
    const valid = memberInviteCreateSchema.parse({
      email: "  Editor@Example.TEST ",
      role: "editor",
    });
    expect(valid).toEqual({ email: "editor@example.test", role: "editor" });
    expect(
      memberInviteCreateSchema.safeParse({ email: "reader@example.test", role: "reader" }).success,
    ).toBe(true);

    const ownerRejected = memberInviteCreateSchema.safeParse({
      email: "new@example.test",
      role: "owner",
    });
    expect(ownerRejected.success).toBe(false);
    if (!ownerRejected.success) {
      expect(ownerRejected.error.issues[0]?.path).toEqual(["role"]);
      expect(ownerRejected.error.issues[0]?.message).toBe("El rol debe ser editor o lector");
    }

    const adminRejected = memberInviteCreateSchema.safeParse({
      email: "new@example.test",
      role: "admin",
    });
    expect(adminRejected.success).toBe(false);
    if (!adminRejected.success) {
      expect(adminRejected.error.issues[0]?.path).toEqual(["role"]);
    }

    const badEmail = memberInviteCreateSchema.safeParse({
      email: "not-an-email",
      role: "reader",
    });
    expect(badEmail.success).toBe(false);
    if (!badEmail.success) {
      expect(badEmail.error.issues[0]?.path).toEqual(["email"]);
      expect(badEmail.error.issues[0]?.message).toBe("Introduce un email válido");
    }

    expect(
      memberInviteCreateSchema.safeParse({
        email: "new@example.test",
        role: "editor",
        storeId: "store-1",
      }).success,
    ).toBe(false);
  });

  it("memberInviteResendSchema and memberInviteRevokeSchema validate invitationId and reject storeId", () => {
    for (const schema of [memberInviteResendSchema, memberInviteRevokeSchema]) {
      expect(schema.parse({ invitationId: " inv-1 " })).toEqual({ invitationId: "inv-1" });

      const empty = schema.safeParse({ invitationId: "   " });
      expect(empty.success).toBe(false);
      if (!empty.success) {
        expect(empty.error.issues[0]?.path).toEqual(["invitationId"]);
        expect(empty.error.issues[0]?.message).toBe("Falta el identificador");
      }

      expect(schema.safeParse({ invitationId: "inv-1", storeId: "store-1" }).success).toBe(false);
    }
  });

  it("memberInviteAcceptSchema validates token, name, and password and rejects storeId", () => {
    const valid = memberInviteAcceptSchema.parse({
      token: "  tok_abc123  ",
      name: "  Ana Pérez  ",
      password: "Password123",
    });
    expect(valid).toEqual({
      token: "tok_abc123",
      name: "Ana Pérez",
      password: "Password123",
    });

    const shortName = memberInviteAcceptSchema.safeParse({
      token: "tok_abc123",
      name: "A",
      password: "Password123",
    });
    expect(shortName.success).toBe(false);
    if (!shortName.success) {
      expect(shortName.error.issues[0]?.path).toEqual(["name"]);
      expect(shortName.error.issues[0]?.message).toBe("Escribe tu nombre");
    }

    const shortPassword = memberInviteAcceptSchema.safeParse({
      token: "tok_abc123",
      name: "Ana Pérez",
      password: "1234567",
    });
    expect(shortPassword.success).toBe(false);
    if (!shortPassword.success) {
      expect(shortPassword.error.issues[0]?.path).toEqual(["password"]);
      expect(shortPassword.error.issues[0]?.message).toBe(
        "La contraseña debe tener al menos 8 caracteres",
      );
    }

    const emptyToken = memberInviteAcceptSchema.safeParse({
      token: " ",
      name: "Ana Pérez",
      password: "Password123",
    });
    expect(emptyToken.success).toBe(false);
    if (!emptyToken.success) {
      expect(emptyToken.error.issues[0]?.path).toEqual(["token"]);
      expect(emptyToken.error.issues[0]?.message).toBe("El enlace de invitación no es válido");
    }

    expect(
      memberInviteAcceptSchema.safeParse({
        token: "tok_abc123",
        name: "Ana Pérez",
        password: "Password123",
        storeId: "store-1",
      }).success,
    ).toBe(false);
  });

  it("memberRoleUpdateSchema accepts editor/reader and rejects owner/admin/storeId", () => {
    expect(memberRoleUpdateSchema.parse({ role: "editor" })).toEqual({ role: "editor" });
    expect(memberRoleUpdateSchema.parse({ role: "reader" })).toEqual({ role: "reader" });
    expect(memberRoleUpdateSchema.safeParse({ role: "owner" }).success).toBe(false);
    expect(memberRoleUpdateSchema.safeParse({ role: "admin" }).success).toBe(false);
    expect(memberRoleUpdateSchema.safeParse({ role: "editor", storeId: "store-1" }).success).toBe(
      false,
    );
  });

  it("memberRemoveSchema validates memberId and rejects storeId", () => {
    expect(memberRemoveSchema.parse({ memberId: "mem-1" })).toEqual({ memberId: "mem-1" });
    expect(memberRemoveSchema.safeParse({ memberId: "" }).success).toBe(false);
    expect(memberRemoveSchema.safeParse({ memberId: "mem-1", storeId: "store-1" }).success).toBe(
      false,
    );
  });
});

describe("member and invitation output schemas", () => {
  it("parses member list, invitation without tokenHash, preview, accept response, and remove response", () => {
    const member = panelMemberSchema.parse({
      id: "mem-1",
      userId: "usr-1",
      name: "Dueña",
      email: "owner@example.test",
      role: "owner",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(member.role).toBe("owner");

    const invitation = panelInvitationSchema.parse({
      id: "inv-1",
      email: "editor@example.test",
      role: "editor",
      status: "pending",
      expiresAt: "2026-01-03T00:00:00.000Z",
      invitedBy: "usr-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      acceptedAt: null,
      tokenHash: "secret-hash",
    });
    expect(invitation).not.toHaveProperty("tokenHash");

    const list = panelMemberListSchema.parse({
      members: [member],
      invitations: [invitation],
    });
    expect(list.members).toHaveLength(1);
    expect(list.invitations).toHaveLength(1);

    const preview = memberInvitePreviewSchema.parse({
      email: "editor@example.test",
      role: "editor",
      expiresAt: "2026-01-03T00:00:00.000Z",
      store: { id: "store-1", slug: "mi-tienda", name: "Mi Tienda", status: "active" },
      tokenHash: "secret-hash",
    });
    expect(preview).not.toHaveProperty("tokenHash");

    const accepted = memberInviteAcceptResponseSchema.parse({
      user: { id: "usr-2", name: "Ana", email: "editor@example.test" },
      store: { id: "store-1", slug: "mi-tienda", name: "Mi Tienda", status: "active" },
      role: "editor",
      expiresAt: "2026-01-08T00:00:00.000Z",
    });
    expect(accepted.role).toBe("editor");

    expect(
      memberInviteAcceptResponseSchema.safeParse({
        user: { id: "usr-2", name: "Ana", email: "editor@example.test" },
        store: { id: "store-1", slug: "mi-tienda", name: "Mi Tienda", status: "active" },
        role: "owner",
        expiresAt: "2026-01-08T00:00:00.000Z",
      }).success,
    ).toBe(false);

    expect(memberRemoveResponseSchema.parse({ ok: true, removedMemberId: "mem-2" })).toEqual({
      ok: true,
      removedMemberId: "mem-2",
    });
    expect(Object.values(MEMBER_ERROR_REASONS)).toContain("ROLE_FORBIDDEN");
    expect(Object.values(MEMBER_ERROR_REASONS)).toContain("ALREADY_STORE_MEMBER");
    expect(Object.values(MEMBER_ERROR_REASONS)).not.toContain("EMAIL_BELONGS_TO_OTHER_STORE");
  });
});
