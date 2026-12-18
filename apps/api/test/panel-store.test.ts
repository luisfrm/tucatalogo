import { beforeEach, describe, expect, it } from "vitest";

import { MEMBER_ERROR_REASONS } from "@tucatalogo/types";

import { findLastEmailTo } from "../src/libs/email";
import { testEnv } from "./env";
import {
  STORE_PASSWORD,
  consoleRequest,
  createAdminSession,
  createStore,
  createStoreMember,
  panelMultipart,
  panelRequest,
  readJson,
  resetAdminRealm,
} from "./fixtures";
import { api, getJson, hasCookie, postJson, uniqueEmail } from "./helpers";
import { logoForm, pngBytes, pngImage, webpImage } from "./webp";

beforeEach(async () => {
  await resetAdminRealm();
});

describe("GET/PATCH /panel/store", () => {
  it("devuelve la ficha editable y aplica cambios validados", async () => {
    const fixture = await createStore({ whatsappNumber: "584121234567" });

    const response = await panelRequest(fixture, "GET", "/panel/store");
    expect(response.status).toBe(200);
    const body = await readJson<{
      slug: string;
      status: string;
      themeId: string;
      currency: string;
      whatsappNumber: string | null;
      address: string | null;
      phone: string | null;
      bio: string | null;
      owner: { email: string };
      logoUrl: string | null;
      faviconUrl: string | null;
      appleTouchIconUrl: string | null;
    }>(response);

    expect(body).toMatchObject({
      slug: fixture.slug,
      status: "active",
      themeId: "rose",
      currency: "USD",
      whatsappNumber: "584121234567",
      address: null,
      phone: null,
      bio: null,
      logoUrl: null,
      faviconUrl: null,
      appleTouchIconUrl: null,
    });
    expect(body).not.toHaveProperty("primaryColor");
    expect(body.owner.email).toBe(fixture.email);

    const patch = await panelRequest(fixture, "PATCH", "/panel/store", {
      name: "Nueva Tienda",
      themeId: "velvet-noir",
      currency: "COP",
      whatsappMessageTemplate: "Hola {tienda}, quiero {producto}",
    });
    expect(patch.status).toBe(200);
    expect(await readJson(patch)).toMatchObject({
      name: "Nueva Tienda",
      themeId: "velvet-noir",
      currency: "COP",
      whatsappMessageTemplate: "Hola {tienda}, quiero {producto}",
    });

    // Quitar el número es explícito (`null`), no un valor por defecto.
    const cleared = await panelRequest(fixture, "PATCH", "/panel/store", {
      whatsappNumber: null,
    });
    expect(cleared.status).toBe(200);
    expect(await readJson(cleared)).toMatchObject({ whatsappNumber: null });
  });

  it("rechaza tema, color, moneda y payloads inválidos con 400", async () => {
    const fixture = await createStore();

    const unknownTheme = await panelRequest(fixture, "PATCH", "/panel/store", {
      themeId: "no-existe",
    });
    expect(unknownTheme.status).toBe(400);
    expect(await readJson(unknownTheme)).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "THEME_UNAVAILABLE" },
    });

    expect(
      (await panelRequest(fixture, "PATCH", "/panel/store", { currency: "GBP" })).status,
    ).toBe(400);
    expect(
      (await panelRequest(fixture, "PATCH", "/panel/store", { primaryColor: "#112233" })).status,
    ).toBe(400);
    expect(
      (await panelRequest(fixture, "PATCH", "/panel/store", { whatsappNumber: "+58 412" })).status,
    ).toBe(400);
    expect((await panelRequest(fixture, "PATCH", "/panel/store", {})).status).toBe(400);
  });

  it("aísla tiendas y reinos: la cookie de A no abre B ni el console abre el panel", async () => {
    const storeA = await createStore();
    const storeB = await createStore();

    const crossed = await api("/panel/store", {
      headers: { cookie: storeA.cookie, "x-store-slug": storeB.slug },
    });
    expect(crossed.status).toBe(403);
    expect(await readJson(crossed)).toMatchObject({
      error: { code: "FORBIDDEN", reason: "STORE_MISMATCH" },
    });

    const admin = await createAdminSession();
    const wrongRealm = await api("/panel/store", {
      headers: { cookie: admin.cookie, "x-store-slug": storeA.slug },
    });
    expect(wrongRealm.status).toBe(401);
  });
});

describe("POST /panel/store/logo", () => {
  it("sube el logo y los favicons a R2 con cache inmutable y devuelve las URLs", async () => {
    const fixture = await createStore();

    const response = await panelMultipart(fixture, "/panel/store/logo", logoForm());
    expect(response.status).toBe(201);
    const body = await readJson<{
      logoKey: string;
      logoUrl: string;
      faviconKey: string;
      faviconUrl: string;
      appleTouchIconKey: string | null;
      appleTouchIconUrl: string | null;
    }>(response);

    expect(body.logoKey.startsWith(`stores/${fixture.storeId}/logo/`)).toBe(true);
    expect(body.logoKey.endsWith(".webp")).toBe(true);
    expect(body.logoUrl).toBe(`http://127.0.0.1:9797/media/${body.logoKey}`);
    expect(body.faviconKey.startsWith(`stores/${fixture.storeId}/logo/`)).toBe(true);
    expect(body.faviconKey.endsWith(".png")).toBe(true);
    expect(body.faviconUrl).toBe(`http://127.0.0.1:9797/media/${body.faviconKey}`);
    expect(body.appleTouchIconKey?.endsWith(".png")).toBe(true);
    expect(body.appleTouchIconUrl).toBe(`http://127.0.0.1:9797/media/${body.appleTouchIconKey}`);

    const object = await testEnv.MEDIA_BUCKET.get(body.logoKey);
    expect(object).toBeTruthy();
    expect(object?.httpMetadata?.contentType).toBe("image/webp");
    expect(object?.httpMetadata?.cacheControl).toContain("immutable");

    const faviconObj = await testEnv.MEDIA_BUCKET.get(body.faviconKey);
    expect(faviconObj).toBeTruthy();
    expect(faviconObj?.httpMetadata?.contentType).toBe("image/png");
    expect(faviconObj?.httpMetadata?.cacheControl).toContain("immutable");

    const touchObj = await testEnv.MEDIA_BUCKET.get(body.appleTouchIconKey!);
    expect(touchObj).toBeTruthy();
    expect(touchObj?.httpMetadata?.contentType).toBe("image/png");

    const store = await panelRequest(fixture, "GET", "/panel/store");
    expect(await readJson(store)).toMatchObject({
      logoKey: body.logoKey,
      logoUrl: body.logoUrl,
      faviconKey: body.faviconKey,
      faviconUrl: body.faviconUrl,
      appleTouchIconKey: body.appleTouchIconKey,
      appleTouchIconUrl: body.appleTouchIconUrl,
    });

    // Re-uploading replaces and cleans up previous R2 objects.
    const second = await panelMultipart(fixture, "/panel/store/logo", logoForm());
    expect(second.status).toBe(201);
    const secondBody = await readJson<{
      logoKey: string;
      faviconKey: string;
      appleTouchIconKey: string;
    }>(second);
    expect(await testEnv.MEDIA_BUCKET.get(body.logoKey)).toBeFalsy();
    expect(await testEnv.MEDIA_BUCKET.get(body.faviconKey)).toBeFalsy();
    expect(await testEnv.MEDIA_BUCKET.get(body.appleTouchIconKey!)).toBeFalsy();

    // DELETE /panel/store/logo removes logo + favicons from R2 and clears D1.
    const deleted = await panelRequest(fixture, "DELETE", "/panel/store/logo");
    expect(deleted.status).toBe(200);
    expect(await readJson(deleted)).toMatchObject({
      logoKey: null,
      logoUrl: null,
      faviconKey: null,
      faviconUrl: null,
      appleTouchIconKey: null,
      appleTouchIconUrl: null,
    });
    expect(await testEnv.MEDIA_BUCKET.get(secondBody.logoKey)).toBeFalsy();
    expect(await testEnv.MEDIA_BUCKET.get(secondBody.faviconKey)).toBeFalsy();
    expect(await testEnv.MEDIA_BUCKET.get(secondBody.appleTouchIconKey)).toBeFalsy();
  });

  it("rechaza MIME/magic inválido, exceso de peso y ancho mayor de 1600", async () => {
    const fixture = await createStore();

    const notWebp = new FormData();
    notWebp.append("logo", new File([pngBytes()], "logo.png", { type: "image/png" }));
    notWebp.append("favicon", new File([pngImage(32, 32)], "favicon-32.png", { type: "image/png" }));
    const invalid = await panelMultipart(fixture, "/panel/store/logo", notWebp);
    expect(invalid.status).toBe(400);
    expect(await readJson(invalid)).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "IMAGE_TYPE_INVALID" },
    });

    const tooLarge = new FormData();
    tooLarge.append(
      "logo",
      new File([webpImage(800, 400, { padToBytes: 2 * 1024 * 1024 + 1 })], "big.webp", {
        type: "image/webp",
      }),
    );
    tooLarge.append("favicon", new File([pngImage(32, 32)], "favicon-32.png", { type: "image/png" }));
    expect((await panelMultipart(fixture, "/panel/store/logo", tooLarge)).status).toBe(400);

    expect(
      (await panelMultipart(fixture, "/panel/store/logo", logoForm(1601, 800))).status,
    ).toBe(400);

    const empty = new FormData();
    const missing = await panelMultipart(fixture, "/panel/store/logo", empty);
    expect(missing.status).toBe(400);
    expect(await readJson(missing)).toMatchObject({
      error: { reason: "IMAGE_MISSING" },
    });
  });

  it("rechaza favicon faltante o inválido con 400 VALIDATION_ERROR sin guardar logo a medias", async () => {
    const fixture = await createStore();

    const missingFavicon = await panelMultipart(
      fixture,
      "/panel/store/logo",
      logoForm(800, 400, { favicon: null, appleTouchIcon: null }),
    );
    expect(missingFavicon.status).toBe(400);
    expect(await readJson(missingFavicon)).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        reason: "FAVICON_MISSING",
        details: [{ path: "favicon" }],
      },
    });

    const invalidFaviconType = await panelMultipart(
      fixture,
      "/panel/store/logo",
      logoForm(800, 400, {
        favicon: new File([webpImage(32, 32)], "favicon.webp", { type: "image/webp" }),
      }),
    );
    expect(invalidFaviconType.status).toBe(400);
    expect(await readJson(invalidFaviconType)).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        reason: "FAVICON_TYPE_INVALID",
        details: [{ path: "favicon" }],
      },
    });

    const tooLargeFavicon = await panelMultipart(
      fixture,
      "/panel/store/logo",
      logoForm(800, 400, {
        favicon: new File([pngImage(32, 32, { padToBytes: 64 * 1024 + 1 })], "favicon.png", {
          type: "image/png",
        }),
      }),
    );
    expect(tooLargeFavicon.status).toBe(400);
    expect(await readJson(tooLargeFavicon)).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        reason: "FAVICON_TOO_LARGE",
        details: [{ path: "favicon" }],
      },
    });

    const wrongFaviconSize = await panelMultipart(
      fixture,
      "/panel/store/logo",
      logoForm(800, 400, {
        favicon: new File([pngImage(64, 64)], "favicon.png", { type: "image/png" }),
      }),
    );
    expect(wrongFaviconSize.status).toBe(400);
    expect(await readJson(wrongFaviconSize)).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        reason: "FAVICON_DIMENSIONS_INVALID",
        details: [{ path: "favicon" }],
      },
    });

    const badTouchIcon = await panelMultipart(
      fixture,
      "/panel/store/logo",
      logoForm(800, 400, {
        appleTouchIcon: new File([pngImage(90, 90)], "touch.png", { type: "image/png" }),
      }),
    );
    expect(badTouchIcon.status).toBe(400);
    expect(await readJson(badTouchIcon)).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        reason: "FAVICON_DIMENSIONS_INVALID",
        details: [{ path: "appleTouchIcon" }],
      },
    });

    // No partial logo or R2 objects persisted after failed uploads.
    const store = await readJson<{ logoKey: string | null; faviconKey: string | null }>(
      await panelRequest(fixture, "GET", "/panel/store"),
    );
    expect(store.logoKey).toBeNull();
    expect(store.faviconKey).toBeNull();
    const bucketList = await testEnv.MEDIA_BUCKET.list({ prefix: `stores/${fixture.storeId}/` });
    expect(bucketList.objects).toHaveLength(0);
  });

  it("trata un File vacío (size 0) en appleTouchIcon como ausente y sube el logo y favicon", async () => {
    const fixture = await createStore();

    const response = await panelMultipart(
      fixture,
      "/panel/store/logo",
      logoForm(800, 400, { appleTouchIcon: new File([], "empty.png", { type: "application/octet-stream" }) }),
    );
    expect(response.status).toBe(201);
    const body = await readJson<{
      logoKey: string;
      logoUrl: string;
      faviconKey: string;
      faviconUrl: string;
      appleTouchIconKey: string | null;
      appleTouchIconUrl: string | null;
    }>(response);

    expect(body.logoKey.startsWith(`stores/${fixture.storeId}/logo/`)).toBe(true);
    expect(body.faviconKey.startsWith(`stores/${fixture.storeId}/logo/`)).toBe(true);
    expect(body.appleTouchIconKey).toBeNull();
    expect(body.appleTouchIconUrl).toBeNull();
    expect(await testEnv.MEDIA_BUCKET.get(body.logoKey)).toBeTruthy();
    expect(await testEnv.MEDIA_BUCKET.get(body.faviconKey)).toBeTruthy();

    const store = await readJson<{
      logoKey: string | null;
      faviconKey: string | null;
      appleTouchIconKey: string | null;
      appleTouchIconUrl: string | null;
    }>(await panelRequest(fixture, "GET", "/panel/store"));
    expect(store).toMatchObject({
      logoKey: body.logoKey,
      faviconKey: body.faviconKey,
      appleTouchIconKey: null,
      appleTouchIconUrl: null,
    });
  });
});

describe("suspensión y reactivación", () => {
  it("el dueño suspende (404 público) y reactiva; el panel sigue accesible", async () => {
    const fixture = await createStore();

    const suspend = await panelRequest(fixture, "POST", "/panel/store/suspend", {
      reason: "Vacaciones",
    });
    expect(suspend.status).toBe(200);
    expect(await readJson(suspend)).toMatchObject({
      status: "suspended",
      suspendedBy: "owner",
      suspendedReason: "Vacaciones",
    });

    expect((await getJson(`/public/${fixture.slug}/store`)).status).toBe(404);

    const panel = await panelRequest(fixture, "GET", "/panel/store");
    expect(panel.status).toBe(200);
    expect(await readJson(panel)).toMatchObject({
      status: "suspended",
      suspendedBy: "owner",
    });

    const reactivate = await panelRequest(fixture, "POST", "/panel/store/reactivate");
    expect(reactivate.status).toBe(200);
    expect(await readJson(reactivate)).toMatchObject({
      status: "active",
      suspendedBy: null,
      suspendedReason: null,
    });
    expect((await getJson(`/public/${fixture.slug}/store`)).status).toBe(200);
  });

  it("el dueño no puede reactivar ni pisar una suspensión administrativa", async () => {
    const fixture = await createStore();
    const admin = await createAdminSession();

    const suspended = await consoleRequest(
      admin,
      "POST",
      `/console/stores/${fixture.storeId}/suspend`,
      { reason: "Incumplimiento" },
    );
    expect(suspended.status).toBe(200);

    const reactivate = await panelRequest(fixture, "POST", "/panel/store/reactivate");
    expect(reactivate.status).toBe(403);
    expect(await readJson(reactivate)).toMatchObject({
      error: { code: "FORBIDDEN", reason: "STORE_SUSPENDED_BY_ADMIN" },
    });

    const suspend = await panelRequest(fixture, "POST", "/panel/store/suspend", {
      reason: "Otra cosa",
    });
    expect(suspend.status).toBe(403);

    // El console reactiva siempre.
    const adminReactivate = await consoleRequest(
      admin,
      "POST",
      `/console/stores/${fixture.storeId}/reactivate`,
    );
    expect(adminReactivate.status).toBe(200);
    expect(await readJson(adminReactivate)).toMatchObject({ status: "active" });
  });

  it("allows editor and reader into suspended panel without status/delete actions while owner/console follow rules", async () => {
    const owner = await createStore();
    const editor = await createStoreMember(owner, "editor");
    const reader = await createStoreMember(owner, "reader");
    const admin = await createAdminSession();

    const suspendedByOwner = await panelRequest(owner, "POST", "/panel/store/suspend", {
      reason: "Mantenimiento",
    });
    expect(suspendedByOwner.status).toBe(200);
    expect((await getJson(`/public/${owner.slug}/store`)).status).toBe(404);

    // Editor and reader still access the panel while suspended.
    const editorSession = await panelRequest(editor, "GET", "/auth/store/session");
    expect(editorSession.status).toBe(200);
    expect(await readJson(editorSession)).toMatchObject({
      role: "editor",
      store: { id: owner.storeId, status: "suspended" },
    });
    const editorStore = await panelRequest(editor, "GET", "/panel/store");
    expect(editorStore.status).toBe(200);
    expect(await readJson(editorStore)).toMatchObject({
      status: "suspended",
      suspendedBy: "owner",
      suspendedReason: "Mantenimiento",
    });
    expect((await panelRequest(editor, "GET", "/panel/products")).status).toBe(200);

    const readerSession = await panelRequest(reader, "GET", "/auth/store/session");
    expect(readerSession.status).toBe(200);
    expect(await readJson(readerSession)).toMatchObject({
      role: "reader",
      store: { id: owner.storeId, status: "suspended" },
    });
    expect((await panelRequest(reader, "GET", "/panel/products")).status).toBe(200);

    // Editor and reader cannot suspend, reactivate, or delete the store (403 ROLE_FORBIDDEN).
    for (const member of [editor, reader]) {
      const suspendTry = await panelRequest(member, "POST", "/panel/store/suspend", {
        reason: "No autorizado",
      });
      expect(suspendTry.status).toBe(403);
      expect(await readJson(suspendTry)).toMatchObject({
        error: { code: "FORBIDDEN", reason: MEMBER_ERROR_REASONS.roleForbidden },
      });

      const reactivateTry = await panelRequest(member, "POST", "/panel/store/reactivate");
      expect(reactivateTry.status).toBe(403);
      expect(await readJson(reactivateTry)).toMatchObject({
        error: { code: "FORBIDDEN", reason: MEMBER_ERROR_REASONS.roleForbidden },
      });

      const deleteTry = await panelRequest(member, "DELETE", "/panel/store", {
        password: member.password,
        confirmSlug: owner.slug,
      });
      expect(deleteTry.status).toBe(403);
      expect(await readJson(deleteTry)).toMatchObject({
        error: { code: "FORBIDDEN", reason: MEMBER_ERROR_REASONS.roleForbidden },
      });
    }

    // Owner reactivates when suspendedBy === "owner", cannot override admin suspension, and console reactivates always.
    expect((await panelRequest(owner, "POST", "/panel/store/reactivate")).status).toBe(200);
    expect(
      (
        await consoleRequest(admin, "POST", `/console/stores/${owner.storeId}/suspend`, {
          reason: "Revisión",
        })
      ).status,
    ).toBe(200);
    expect((await panelRequest(editor, "GET", "/panel/store")).status).toBe(200);
    expect((await panelRequest(reader, "GET", "/panel/products")).status).toBe(200);

    const ownerBlocked = await panelRequest(owner, "POST", "/panel/store/reactivate");
    expect(ownerBlocked.status).toBe(403);
    expect(await readJson(ownerBlocked)).toMatchObject({
      error: { code: "FORBIDDEN", reason: "STORE_SUSPENDED_BY_ADMIN" },
    });
    expect(
      (await consoleRequest(admin, "POST", `/console/stores/${owner.storeId}/reactivate`)).status,
    ).toBe(200);
  });
});

describe("DELETE /panel/store", () => {
  it("exige contraseña y slug exactos antes de borrar", async () => {
    const fixture = await createStore();

    const wrongPassword = await panelRequest(fixture, "DELETE", "/panel/store", {
      password: "MalaContraseña1",
      confirmSlug: fixture.slug,
    });
    expect(wrongPassword.status).toBe(401);
    expect(await readJson(wrongPassword)).toMatchObject({
      error: { code: "UNAUTHORIZED", reason: "INVALID_PASSWORD" },
    });

    const wrongSlug = await panelRequest(fixture, "DELETE", "/panel/store", {
      password: STORE_PASSWORD,
      confirmSlug: "otra-tienda",
    });
    expect(wrongSlug.status).toBe(400);
    expect(await readJson(wrongSlug)).toMatchObject({
      error: { reason: "CONFIRM_SLUG_MISMATCH" },
    });

    const alive = await testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store WHERE id = ?")
      .bind(fixture.storeId)
      .first<{ total: number }>();
    expect(alive?.total).toBe(1);
  });

  it("borra R2, D1 y la cuenta, reserva el slug 90 días y deja audit", async () => {
    const fixture = await createStore();
    const logo = await panelMultipart(fixture, "/panel/store/logo", logoForm());
    const { logoKey, faviconKey } = await readJson<{ logoKey: string; faviconKey: string }>(logo);
    expect(await testEnv.MEDIA_BUCKET.get(logoKey)).toBeTruthy();
    expect(await testEnv.MEDIA_BUCKET.get(faviconKey)).toBeTruthy();

    const deleted = await panelRequest(fixture, "DELETE", "/panel/store", {
      password: STORE_PASSWORD,
      confirmSlug: fixture.slug,
    });
    expect(deleted.status).toBe(204);

    expect(await testEnv.MEDIA_BUCKET.get(logoKey)).toBeFalsy();
    expect(await testEnv.MEDIA_BUCKET.get(faviconKey)).toBeFalsy();

    const storeCount = await testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store WHERE id = ?")
      .bind(fixture.storeId)
      .first<{ total: number }>();
    expect(storeCount?.total).toBe(0);

    const userCount = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM store_users WHERE email = ?",
    )
      .bind(fixture.email)
      .first<{ total: number }>();
    expect(userCount?.total).toBe(0);

    const reservation = await testEnv.DB.prepare(
      "SELECT reason, reserved_until FROM slug_reservation WHERE slug = ?",
    )
      .bind(fixture.slug)
      .first<{ reason: string; reserved_until: number }>();
    expect(reservation?.reason).toBe("deleted");
    expect(reservation!.reserved_until).toBeGreaterThan(Date.now() + 89 * 24 * 60 * 60 * 1000);

    const audit = await testEnv.DB.prepare(
      "SELECT actor_type, action, store_slug FROM audit_log WHERE store_id = ?",
    )
      .bind(fixture.storeId)
      .first<{ actor_type: string; action: string; store_slug: string }>();
    expect(audit).toMatchObject({
      actor_type: "owner",
      action: "store.delete",
      store_slug: fixture.slug,
    });

    expect((await getJson(`/public/${fixture.slug}/store`)).status).toBe(404);

    // La sesión quedó invalidada con el borrado de la cuenta.
    const panel = await panelRequest(fixture, "GET", "/panel/store");
    expect([401, 404]).toContain(panel.status);
  });

  it("con R2 fallando responde 502 y no toca D1", async () => {
    const fixture = await createStore();
    const { hardDeleteStore } = await import("../src/services/store");
    const { createDb } = await import("@tucatalogo/db");
    const { getStoreById } = await import("../src/repositories/store");

    const db = createDb(testEnv.DB);
    const store = await getStoreById(db, fixture.storeId);
    expect(store).toBeTruthy();

    const failingBucket = {
      put: async () => {
        throw new Error("R2 caído");
      },
      get: async () => null,
      delete: async () => {
        throw new Error("R2 caído");
      },
      list: async () => {
        throw new Error("R2 caído");
      },
    };

    const failingEnv = { ...testEnv, MEDIA_BUCKET: failingBucket } as unknown as typeof testEnv;

    await expect(
      hardDeleteStore(failingEnv, db, store!, { type: "owner", id: "owner-1" }),
    ).rejects.toMatchObject({ code: "STORAGE_ERROR", status: 502 });

    const stillThere = await testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store WHERE id = ?")
      .bind(fixture.storeId)
      .first<{ total: number }>();
    expect(stillThere?.total).toBe(1);

    const reservation = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS total FROM slug_reservation WHERE slug = ?",
    )
      .bind(fixture.slug)
      .first<{ total: number }>();
    expect(reservation?.total).toBe(0);
  });

  it("deletes all members (owner, editor, reader), invitations, sessions, accounts, exact verifications, and R2", async () => {
    const owner = await createStore();
    const otherStore = await createStore();
    const editor = await createStoreMember(owner, "editor", {
      email: uniqueEmail("ed"),
    });
    const reader = await createStoreMember(owner, "reader", {
      email: uniqueEmail("rd"),
    });

    const logo = await panelMultipart(owner, "/panel/store/logo", logoForm());
    expect(logo.status).toBe(201);
    const { logoKey, faviconKey } = await readJson<{ logoKey: string; faviconKey: string }>(logo);

    const pendingEmail = uniqueEmail("pending-del");
    const inviteRes = await panelRequest(owner, "POST", "/panel/members/invite", {
      email: pendingEmail,
      role: "editor",
    });
    expect(inviteRes.status).toBe(201);

    const now = Date.now();
    const insertVerif = testEnv.DB.prepare(
      "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const ownerSuperstringId = crypto.randomUUID();
    const editorSuperstringId = crypto.randomUUID();
    const readerSuperstringId = crypto.randomUUID();

    await testEnv.DB.batch([
      // Revoked invitation row for the same store must also be deleted.
      testEnv.DB.prepare(
        "INSERT INTO store_invitations (id, store_id, email, role, token_hash, status, expires_at, invited_by, created_at, accepted_at) VALUES (?, ?, ?, 'reader', ?, 'revoked', ?, ?, ?, NULL)",
      ).bind(
        crypto.randomUUID(),
        owner.storeId,
        uniqueEmail("revoked-del"),
        "hash_revoked_del",
        now + 60_000,
        owner.userId,
        now,
      ),
      // Verifications belonging to owner, editor, and reader.
      insertVerif.bind(
        crypto.randomUUID(),
        "reset-password:tok-owner",
        owner.userId,
        now + 60_000,
        now,
        now,
      ),
      insertVerif.bind(
        crypto.randomUUID(),
        `EMAIL:${owner.email.toUpperCase()}`,
        "v-owner",
        now + 60_000,
        now,
        now,
      ),
      insertVerif.bind(
        crypto.randomUUID(),
        "reset-password:tok-editor",
        editor.userId,
        now + 60_000,
        now,
        now,
      ),
      insertVerif.bind(
        crypto.randomUUID(),
        `verify-email:${editor.email}`,
        "v-editor",
        now + 60_000,
        now,
        now,
      ),
      insertVerif.bind(
        crypto.randomUUID(),
        reader.email.toUpperCase(),
        "v-reader",
        now + 60_000,
        now,
        now,
      ),
      // Unrelated verifications containing member emails as substrings must survive.
      insertVerif.bind(
        ownerSuperstringId,
        `email:a${owner.email}`,
        otherStore.userId,
        now + 60_000,
        now,
        now,
      ),
      insertVerif.bind(
        editorSuperstringId,
        `a${editor.email}`,
        otherStore.userId,
        now + 60_000,
        now,
        now,
      ),
      insertVerif.bind(
        readerSuperstringId,
        `prefix:${reader.email}.extra`,
        otherStore.userId,
        now + 60_000,
        now,
        now,
      ),
    ]);

    const deleted = await panelRequest(owner, "DELETE", "/panel/store", {
      password: STORE_PASSWORD,
      confirmSlug: owner.slug,
    });
    expect(deleted.status).toBe(204);

    // R2 objects removed.
    expect(await testEnv.MEDIA_BUCKET.get(logoKey)).toBeFalsy();
    expect(await testEnv.MEDIA_BUCKET.get(faviconKey)).toBeFalsy();

    // Zero surviving store, member, and invitation rows for the deleted store.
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

    // Zero surviving users, sessions, accounts, or verifications for owner, editor, and reader.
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

      // Existing cookies and login attempts no longer work.
      expect([401, 404]).toContain((await panelRequest(member, "GET", "/panel/products")).status);
      const relogin = await postJson(
        "/auth/store/login",
        { email: member.email, password: member.password },
        { "x-store-slug": owner.slug },
      );
      expect([401, 404]).toContain(relogin.status);
    }

    // Substring verifications and unrelated store remain untouched.
    for (const id of [ownerSuperstringId, editorSuperstringId, readerSuperstringId]) {
      expect(
        await testEnv.DB.prepare("SELECT id FROM store_verifications WHERE id = ?").bind(id).first(),
      ).not.toBeNull();
    }
    const otherAlive = await testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store WHERE id = ?")
      .bind(otherStore.storeId)
      .first<{ total: number }>();
    expect(otherAlive?.total).toBe(1);

    // 90-day slug reservation and audit log recorded.
    const reservation = await testEnv.DB.prepare(
      "SELECT reason, reserved_until FROM slug_reservation WHERE slug = ?",
    )
      .bind(owner.slug)
      .first<{ reason: string; reserved_until: number }>();
    expect(reservation?.reason).toBe("deleted");
    expect(reservation!.reserved_until).toBeGreaterThan(Date.now() + 89 * 24 * 60 * 60 * 1000);

    const audit = await testEnv.DB.prepare(
      "SELECT actor_type, actor_id, action, store_slug FROM audit_log WHERE store_id = ?",
    )
      .bind(owner.storeId)
      .first<{ actor_type: string; actor_id: string; action: string; store_slug: string }>();
    expect(audit).toMatchObject({
      actor_type: "owner",
      actor_id: owner.userId,
      action: "store.delete",
      store_slug: owner.slug,
    });
  });

  it("aborts with 502 and leaves D1 members and invitations intact when R2 fails", async () => {
    const owner = await createStore();
    const editor = await createStoreMember(owner, "editor");
    const reader = await createStoreMember(owner, "reader");
    expect(
      (
        await panelRequest(owner, "POST", "/panel/members/invite", {
          email: uniqueEmail("r2-fail-inv"),
          role: "editor",
        })
      ).status,
    ).toBe(201);

    const { hardDeleteStore } = await import("../src/services/store");
    const { createDb } = await import("@tucatalogo/db");
    const { getStoreById } = await import("../src/repositories/store");

    const db = createDb(testEnv.DB);
    const store = await getStoreById(db, owner.storeId);
    expect(store).toBeTruthy();

    const failingBucket = {
      put: async () => {
        throw new Error("R2 down");
      },
      get: async () => null,
      delete: async () => {
        throw new Error("R2 down");
      },
      list: async () => {
        throw new Error("R2 down");
      },
    };
    const failingEnv = { ...testEnv, MEDIA_BUCKET: failingBucket } as unknown as typeof testEnv;

    await expect(
      hardDeleteStore(failingEnv, db, store!, { type: "owner", id: owner.userId }),
    ).rejects.toMatchObject({ code: "STORAGE_ERROR", status: 502 });

    const [storeCount, memberCount, invitationCount, reservationCount] = await Promise.all([
      testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store WHERE id = ?")
        .bind(owner.storeId)
        .first<{ total: number }>(),
      testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store_members WHERE store_id = ?")
        .bind(owner.storeId)
        .first<{ total: number }>(),
      testEnv.DB.prepare("SELECT COUNT(*) AS total FROM store_invitations WHERE store_id = ?")
        .bind(owner.storeId)
        .first<{ total: number }>(),
      testEnv.DB.prepare("SELECT COUNT(*) AS total FROM slug_reservation WHERE slug = ?")
        .bind(owner.slug)
        .first<{ total: number }>(),
    ]);
    expect(storeCount?.total).toBe(1);
    expect(memberCount?.total).toBe(3);
    expect(invitationCount?.total).toBe(1);
    expect(reservationCount?.total).toBe(0);

    for (const member of [owner, editor, reader]) {
      const [uRow, sRow, aRow] = await Promise.all([
        testEnv.DB.prepare("SELECT id FROM store_users WHERE id = ?").bind(member.userId).first(),
        testEnv.DB.prepare("SELECT id FROM store_sessions WHERE user_id = ?")
          .bind(member.userId)
          .first(),
        testEnv.DB.prepare("SELECT id FROM store_accounts WHERE user_id = ?")
          .bind(member.userId)
          .first(),
      ]);
      expect(uRow).not.toBeNull();
      expect(sRow).not.toBeNull();
      expect(aRow).not.toBeNull();
    }
  });

  it("closes the TOCTOU window by deleting a member who accepts an invitation while R2 cleanup is running", async () => {
    const owner = await createStore();
    expect((await panelMultipart(owner, "/panel/store/logo", logoForm())).status).toBe(201);

    const lateEmail = uniqueEmail("late-accept");
    expect(
      (
        await panelRequest(owner, "POST", "/panel/members/invite", {
          email: lateEmail,
          role: "editor",
        })
      ).status,
    ).toBe(201);

    const inviteMessage = findLastEmailTo(lateEmail);
    expect(inviteMessage).toBeDefined();
    const tokenMatch = inviteMessage!.text.match(/\/panel-admin\/invitacion\?token=([A-Za-z0-9_-]+)/);
    expect(tokenMatch?.[1]).toBeTruthy();
    const rawToken = tokenMatch![1];

    const now = Date.now();
    const lookalikeVerificationId = crypto.randomUUID();
    await testEnv.DB.prepare(
      "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(lookalikeVerificationId, `email:a${lateEmail}`, "other-user", now + 60_000, now, now)
      .run();

    const { hardDeleteStore } = await import("../src/services/store");
    const { createDb } = await import("@tucatalogo/db");
    const { getStoreById } = await import("../src/repositories/store");

    const db = createDb(testEnv.DB);
    const store = await getStoreById(db, owner.storeId);
    expect(store).toBeTruthy();

    let lateUserId = "";
    let injectedMidFlight = false;
    const racyBucket = {
      put: testEnv.MEDIA_BUCKET.put.bind(testEnv.MEDIA_BUCKET),
      get: testEnv.MEDIA_BUCKET.get.bind(testEnv.MEDIA_BUCKET),
      delete: testEnv.MEDIA_BUCKET.delete.bind(testEnv.MEDIA_BUCKET),
      list: async (options?: R2ListOptions) => {
        if (!injectedMidFlight) {
          injectedMidFlight = true;
          const acceptRes = await postJson(
            "/auth/store/invitations/accept",
            { token: rawToken, name: "Tardío", password: STORE_PASSWORD },
            { "x-store-slug": owner.slug },
          );
          expect(acceptRes.status).toBe(201);
          const accepted = await readJson<{ user: { id: string } }>(acceptRes);
          lateUserId = accepted.user.id;

          const loginRes = await postJson(
            "/auth/store/login",
            { email: lateEmail, password: STORE_PASSWORD },
            { "x-store-slug": owner.slug },
          );
          expect(loginRes.status).toBe(200);

          await testEnv.DB.prepare(
            "INSERT INTO store_verifications (id, identifier, value, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
          )
            .bind(
              crypto.randomUUID(),
              `email:${lateEmail}`,
              "late-verif",
              now + 60_000,
              now,
              now,
            )
            .run();
        }
        return testEnv.MEDIA_BUCKET.list(options);
      },
    };
    const racyEnv = { ...testEnv, MEDIA_BUCKET: racyBucket } as unknown as typeof testEnv;

    await hardDeleteStore(racyEnv, db, store!, { type: "owner", id: owner.userId });

    expect(lateUserId).toBeTruthy();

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

    for (const member of [
      { userId: owner.userId, email: owner.email },
      { userId: lateUserId, email: lateEmail },
    ]) {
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
        .bind(lookalikeVerificationId)
        .first(),
    ).not.toBeNull();

    const reservation = await testEnv.DB.prepare(
      "SELECT reason, reserved_until FROM slug_reservation WHERE slug = ?",
    )
      .bind(owner.slug)
      .first<{ reason: string; reserved_until: number }>();
    expect(reservation?.reason).toBe("deleted");
    expect(reservation!.reserved_until).toBeGreaterThan(Date.now() + 89 * 24 * 60 * 60 * 1000);

    const audit = await testEnv.DB.prepare(
      "SELECT actor_type, actor_id, action FROM audit_log WHERE store_id = ?",
    )
      .bind(owner.storeId)
      .first<{ actor_type: string; actor_id: string; action: string }>();
    expect(audit).toMatchObject({
      actor_type: "owner",
      actor_id: owner.userId,
      action: "store.delete",
    });
  });
});

describe("sesión de panel", () => {
  it("sin cookie es 401 y no emite cookies", async () => {
    const fixture = await createStore();
    const response = await api("/panel/store", {
      headers: { "x-store-slug": fixture.slug },
    });
    expect(response.status).toBe(401);
    expect(hasCookie(response, "store.session_token")).toBe(false);
  });
});
