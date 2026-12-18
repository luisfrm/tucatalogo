import { beforeEach, describe, expect, it } from "vitest";

import { testEnv } from "./env";
import {
  consoleRequest,
  createAdminSession,
  createStore,
  createStoreMember,
  panelMultipart,
  panelRequest,
  readJson,
  resetAdminRealm,
} from "./fixtures";
import { api, cookiePair, getJson, postJson, totp, totpSecretFromUri, uniqueEmail } from "./helpers";
import { heroForm, productImageForm } from "./webp";

beforeEach(async () => {
  await resetAdminRealm();
});

describe("GET /console/stores", () => {
  it("lista, busca por slug/nombre/email y filtra por estado", async () => {
    const admin = await createAdminSession();
    const storeA = await createStore({ slug: "alpha-store", email: "alpha@example.com" });
    const storeB = await createStore({ slug: "beta-store", email: "beta@example.com" });
    expect(storeB.slug).toBe("beta-store");

    const list = await consoleRequest(admin, "GET", "/console/stores");
    expect(list.status).toBe(200);
    const body = await readJson<{
      items: { id: string; slug: string; ownerEmail: string }[];
      page: number;
      pageSize: number;
      total: number;
      hasMore: boolean;
    }>(list);

    expect(body.pageSize).toBe(20);
    expect(body.total).toBe(2);
    expect(body.items.map((item) => item.slug).sort()).toEqual(["alpha-store", "beta-store"]);

    const bySlug = await consoleRequest(admin, "GET", "/console/stores?q=alpha");
    expect(await readJson<{ total: number }>(bySlug)).toMatchObject({ total: 1 });

    const byEmail = await consoleRequest(admin, "GET", "/console/stores?q=beta@example.com");
    expect(await readJson<{ total: number }>(byEmail)).toMatchObject({ total: 1 });

    await consoleRequest(admin, "POST", `/console/stores/${storeA.storeId}/suspend`, {
      reason: "Prueba",
    });
    const suspended = await consoleRequest(admin, "GET", "/console/stores?status=suspended");
    const suspendedBody = await readJson<{ items: { id: string }[] }>(suspended);
    expect(suspendedBody.items.map((item) => item.id)).toEqual([storeA.storeId]);

    const badStatus = await consoleRequest(admin, "GET", "/console/stores?status=nope");
    expect(badStatus.status).toBe(400);
  });

  it("el detalle trae owner, metadatos y conteos, sin contenido editable", async () => {
    const admin = await createAdminSession();
    const fixture = await createStore();

    const category = await panelRequest(fixture, "POST", "/panel/categories", {
      name: "Zapatos",
      slug: "zapatos",
    });
    const categoryId = (await readJson<{ id: string }>(category)).id;
    const product = await panelRequest(fixture, "POST", "/panel/products", {
      name: "Sandalia",
      slug: "sandalia",
      priceMinor: 1000,
      categoryId,
    });
    const productId = (await readJson<{ id: string }>(product)).id;
    await panelMultipart(fixture, `/panel/products/${productId}/images`, productImageForm());
    await panelMultipart(fixture, "/panel/hero", heroForm({ title: "Slide" }));

    const detail = await consoleRequest(admin, "GET", `/console/stores/${fixture.storeId}`);
    expect(detail.status).toBe(200);
    const body = await readJson<Record<string, unknown>>(detail);

    expect(body).toMatchObject({
      id: fixture.storeId,
      slug: fixture.slug,
      ownerEmail: fixture.email,
      status: "active",
      productCount: 1,
      categoryCount: 1,
      slideCount: 1,
      imageCount: 1,
    });
    expect(body).not.toHaveProperty("primaryColor");
    expect(JSON.stringify(body)).not.toContain("Zapatos");
    expect(JSON.stringify(body)).not.toContain("Sandalia");

    expect((await consoleRequest(admin, "GET", "/console/stores/nope")).status).toBe(404);
  });

  it("keeps listing and detail scoped to the store owner when the store has members and invitations", async () => {
    const admin = await createAdminSession();
    const owner = await createStore({ slug: "team-store", email: uniqueEmail("team-owner") });
    await createStoreMember(owner, "editor");
    await createStoreMember(owner, "reader");
    expect(
      (
        await panelRequest(owner, "POST", "/panel/members/invite", {
          email: uniqueEmail("team-pending"),
          role: "editor",
        })
      ).status,
    ).toBe(201);

    const listRes = await consoleRequest(admin, "GET", `/console/stores?q=${owner.slug}`);
    expect(listRes.status).toBe(200);
    const listBody = await readJson<{
      items: Array<{ id: string; ownerEmail: string }>;
      total: number;
    }>(listRes);
    expect(listBody.total).toBe(1);
    expect(listBody.items).toHaveLength(1);
    expect(listBody.items[0]).toMatchObject({
      id: owner.storeId,
      ownerEmail: owner.email,
    });

    const detailRes = await consoleRequest(admin, "GET", `/console/stores/${owner.storeId}`);
    expect(detailRes.status).toBe(200);
    const detailBody = await readJson<Record<string, unknown>>(detailRes);
    expect(detailBody).toMatchObject({
      id: owner.storeId,
      ownerEmail: owner.email,
      owner: { id: owner.userId, email: owner.email },
    });
    expect(detailBody).not.toHaveProperty("members");
    expect(detailBody).not.toHaveProperty("invitations");
  });
});

describe("suspensión del console", () => {
  it("exige motivo, deja audit y bloquea el storefront; reactivar lo reabre", async () => {
    const admin = await createAdminSession();
    const fixture = await createStore();

    const missingReason = await consoleRequest(
      admin,
      "POST",
      `/console/stores/${fixture.storeId}/suspend`,
      { reason: "" },
    );
    expect(missingReason.status).toBe(400);

    const suspended = await consoleRequest(
      admin,
      "POST",
      `/console/stores/${fixture.storeId}/suspend`,
      { reason: "Incumplimiento" },
    );
    expect(suspended.status).toBe(200);
    expect(await readJson(suspended)).toMatchObject({
      status: "suspended",
      suspendedBy: "admin",
      suspendedReason: "Incumplimiento",
    });
    expect((await getJson(`/public/${fixture.slug}/store`)).status).toBe(404);

    const audit = await testEnv.DB.prepare(
      "SELECT actor_type, actor_id, action FROM audit_log WHERE store_id = ? AND action = 'store.suspend'",
    )
      .bind(fixture.storeId)
      .first<{ actor_type: string; actor_id: string; action: string }>();
    expect(audit).toMatchObject({ actor_type: "admin", actor_id: admin.adminId });

    const reactivated = await consoleRequest(
      admin,
      "POST",
      `/console/stores/${fixture.storeId}/reactivate`,
    );
    expect(reactivated.status).toBe(200);
    expect(await readJson(reactivated)).toMatchObject({ status: "active", suspendedBy: null });
    expect((await getJson(`/public/${fixture.slug}/store`)).status).toBe(200);

    const reactivateAudit = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM audit_log WHERE store_id = ? AND action = 'store.reactivate'",
    )
      .bind(fixture.storeId)
      .first<{ total: number }>();
    expect(reactivateAudit?.total).toBe(1);
  });
});

describe("DELETE /console/stores/:id", () => {
  it("exige el slug exacto y borra R2 + D1 dejando audit y cuarentena", async () => {
    const admin = await createAdminSession();
    const fixture = await createStore();

    const product = await panelRequest(fixture, "POST", "/panel/products", {
      name: "Sandalia",
      slug: "sandalia",
      priceMinor: 1000,
    });
    const productId = (await readJson<{ id: string }>(product)).id;
    const image = await panelMultipart(
      fixture,
      `/panel/products/${productId}/images`,
      productImageForm(),
    );
    const { fullUrl } = await readJson<{ fullUrl: string }>(image);
    const fullKey = fullUrl.replace("http://127.0.0.1:9797/media/", "");

    const wrongSlug = await consoleRequest(
      admin,
      "DELETE",
      `/console/stores/${fixture.storeId}`,
      { confirmSlug: "otra" },
    );
    expect(wrongSlug.status).toBe(400);

    const deleted = await consoleRequest(
      admin,
      "DELETE",
      `/console/stores/${fixture.storeId}`,
      { confirmSlug: fixture.slug },
    );
    expect(deleted.status).toBe(204);

    expect(await testEnv.MEDIA_BUCKET.get(fullKey)).toBeFalsy();

    const storeCount = await testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store WHERE id = ?")
      .bind(fixture.storeId)
      .first<{ total: number }>();
    expect(storeCount?.total).toBe(0);

    const reservation = await testEnv.DB.prepare(
      "SELECT reserved_until FROM slug_reservation WHERE slug = ?",
    )
      .bind(fixture.slug)
      .first<{ reserved_until: number }>();
    expect(reservation!.reserved_until).toBeGreaterThan(Date.now() + 89 * 24 * 60 * 60 * 1000);

    const audit = await testEnv.DB.prepare(
      "SELECT actor_type, action FROM audit_log WHERE store_id = ? AND action = 'store.delete'",
    )
      .bind(fixture.storeId)
      .first<{ actor_type: string; action: string }>();
    expect(audit).toMatchObject({ actor_type: "admin", action: "store.delete" });

    expect((await consoleRequest(admin, "GET", `/console/stores/${fixture.storeId}`)).status).toBe(
      404,
    );
  });

  it("hard-deletes a store with members and invitations cleanly while keeping unrelated substring verifications", async () => {
    const admin = await createAdminSession();
    const owner = await createStore();
    const editor = await createStoreMember(owner, "editor", { email: uniqueEmail("c-ed") });
    const reader = await createStoreMember(owner, "reader", { email: uniqueEmail("c-rd") });
    expect(
      (
        await panelRequest(owner, "POST", "/panel/members/invite", {
          email: uniqueEmail("c-pending"),
          role: "reader",
        })
      ).status,
    ).toBe(201);

    const product = await panelRequest(owner, "POST", "/panel/products", {
      name: "Sandalia Equipo",
      slug: "sandalia-equipo",
      priceMinor: 2500,
    });
    const productId = (await readJson<{ id: string }>(product)).id;
    const image = await panelMultipart(
      owner,
      `/panel/products/${productId}/images`,
      productImageForm(),
    );
    const { fullUrl } = await readJson<{ fullUrl: string }>(image);
    const fullKey = fullUrl.replace("http://127.0.0.1:9797/media/", "");

    const now = Date.now();
    const unrelatedVerifId = crypto.randomUUID();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), `email:${editor.email}`, "ed-v", now + 60_000, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(unrelatedVerifId, `email:prefix-${editor.email}`, "other", now + 60_000, now, now),
    ]);

    const deleted = await consoleRequest(admin, "DELETE", `/console/stores/${owner.storeId}`, {
      confirmSlug: owner.slug,
    });
    expect(deleted.status).toBe(204);
    expect(await testEnv.MEDIA_BUCKET.get(fullKey)).toBeFalsy();

    const [storeCount, memberCount, invitationCount] = await Promise.all([
      testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store WHERE id = ?")
        .bind(owner.storeId)
        .first<{ total: number }>(),
      testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store_members WHERE store_id = ?")
        .bind(owner.storeId)
        .first<{ total: number }>(),
      testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store_invitations WHERE store_id = ?")
        .bind(owner.storeId)
        .first<{ total: number }>(),
    ]);
    expect(storeCount?.total).toBe(0);
    expect(memberCount?.total).toBe(0);
    expect(invitationCount?.total).toBe(0);

    for (const member of [owner, editor, reader]) {
      const [uCount, sCount, aCount, vCount] = await Promise.all([
        testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store_users WHERE id = ?")
          .bind(member.userId)
          .first<{ total: number }>(),
        testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store_sessions WHERE user_id = ?")
          .bind(member.userId)
          .first<{ total: number }>(),
        testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store_accounts WHERE user_id = ?")
          .bind(member.userId)
          .first<{ total: number }>(),
        testEnv.DB.prepare(
          "SELECT COUNT(*) AS total FROM store_verifications WHERE value = ? OR lower(identifier) IN (?, ?, ?)",
        )
          .bind(
            member.userId,
            member.email.toLowerCase(),
            `email:${member.email.toLowerCase()}`,
            `verify-email:${member.email.toLowerCase()}`,
          )
          .first<{ total: number }>(),
      ]);
      expect(uCount?.total).toBe(0);
      expect(sCount?.total).toBe(0);
      expect(aCount?.total).toBe(0);
      expect(vCount?.total).toBe(0);
    }

    expect(
      await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?")
        .bind(unrelatedVerifId)
        .first(),
    ).not.toBeNull();
  });
});

describe("GET /console/audit", () => {
  it("es solo lectura y filtra por tienda y acción", async () => {
    const admin = await createAdminSession();
    const fixture = await createStore();
    await consoleRequest(admin, "POST", `/console/stores/${fixture.storeId}/suspend`, {
      reason: "Motivo",
    });
    await consoleRequest(admin, "POST", `/console/stores/${fixture.storeId}/reactivate`);

    const all = await consoleRequest(admin, "GET", "/console/audit");
    expect(all.status).toBe(200);
    const body = await readJson<{
      items: { action: string; metadata: Record<string, unknown> | null }[];
      pageSize: number;
    }>(all);
    expect(body.pageSize).toBe(20);
    expect(body.items.map((item) => item.action)).toEqual(
      expect.arrayContaining(["store.suspend", "store.reactivate"]),
    );
    const suspendEntry = body.items.find((item) => item.action === "store.suspend");
    expect(suspendEntry?.metadata).toMatchObject({ reason: "Motivo" });

    const filtered = await consoleRequest(
      admin,
      "GET",
      `/console/audit?storeId=${fixture.storeId}&action=store.suspend`,
    );
    expect(await readJson<{ total: number }>(filtered)).toMatchObject({ total: 1 });

    const write = await consoleRequest(admin, "DELETE", "/console/audit");
    expect(write.status).toBe(404);
  });
});

describe("aislamiento de reinos", () => {
  it("una cookie de tienda no abre el console y una de console no abre el panel", async () => {
    const admin = await createAdminSession();
    const fixture = await createStore();

    const withStoreCookie = await api("/console/stores", {
      headers: { cookie: fixture.cookie },
    });
    expect(withStoreCookie.status).toBe(401);

    const withAdminCookie = await api("/panel/store", {
      headers: { cookie: admin.cookie, "x-store-slug": fixture.slug },
    });
    expect(withAdminCookie.status).toBe(401);

    const anonymous = await api("/console/stores");
    expect(anonymous.status).toBe(401);
  });

  it("rechaza una sesión con 2FA inconsistente (twoFactorEnabled sin fila verificada)", async () => {
    const init = await postJson("/auth/console/init", {
      name: "Admin",
      email: "pendiente@example.com",
      password: "AdminContraseña1",
    });
    expect(init.status).toBe(201);
    const cookie = cookiePair(init, "console.session_token");
    expect((await api("/console/stores", { headers: { cookie } })).status).toBe(200);

    const enable = await postJson(
      "/auth/console/2fa/enable",
      { password: "AdminContraseña1" },
      { cookie },
    );
    expect(enable.status).toBe(200);
    const { totpUri } = (await enable.json()) as { totpUri: string };

    const confirm = await postJson(
      "/auth/console/2fa/confirm",
      { code: await totp(totpSecretFromUri(totpUri)) },
      { cookie },
    );
    expect(confirm.status).toBe(204);
    const verifiedCookie = cookiePair(confirm, "console.session_token");
    expect((await api("/console/stores", { headers: { cookie: verifiedCookie } })).status).toBe(200);

    await testEnv.DB.prepare("UPDATE admin_two_factor SET verified = 0").run();
    const blocked = await api("/console/stores", { headers: { cookie: verifiedCookie } });
    expect(blocked.status).toBe(403);
    expect(await readJson(blocked)).toMatchObject({
      error: { code: "FORBIDDEN", reason: "TWO_FACTOR_REQUIRED" },
    });
  });
});
