import { beforeEach, describe, expect, it } from "vitest";

import { testEnv } from "./env";
import {
  STORE_PASSWORD,
  consoleRequest,
  createAdminSession,
  createStore,
  panelRequest,
  readJson,
  resetAdminRealm,
  type StoreFixture,
} from "./fixtures";
import { api, getJson } from "./helpers";

beforeEach(async () => {
  await resetAdminRealm();
});

interface LinkBody {
  id: string;
  label: string;
  url: string;
  sortOrder: number;
}

async function createLink(
  fixture: StoreFixture,
  body: Record<string, unknown>,
): Promise<LinkBody> {
  const response = await panelRequest(fixture, "POST", "/panel/links", body);
  if (response.status !== 201) throw new Error(await response.text());
  return readJson<LinkBody>(response);
}

async function listPanelLinks(fixture: StoreFixture): Promise<{
  items: LinkBody[];
  limit: number;
}> {
  const response = await panelRequest(fixture, "GET", "/panel/links");
  expect(response.status).toBe(200);
  return readJson(response);
}

async function countLinks(storeId: string): Promise<number> {
  const row = await testEnv.DB.prepare(
    "SELECT COUNT(*) AS total FROM store_link WHERE store_id = ?",
  )
    .bind(storeId)
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

describe("panel links CRUD", () => {
  it("crea al final, lista, actualiza, borra y reordena", async () => {
    const fixture = await createStore();

    expect(await listPanelLinks(fixture)).toEqual({ items: [], limit: 10 });

    const first = await createLink(fixture, { label: "Catálogo", url: "/catalogo" });
    expect(first).toMatchObject({ label: "Catálogo", url: "/catalogo", sortOrder: 0 });

    const second = await createLink(fixture, {
      label: "WhatsApp",
      url: "https://wa.me/584121234567",
    });
    expect(second.sortOrder).toBe(1);

    const third = await createLink(fixture, {
      label: "Instagram",
      url: "https://instagram.com/lushop",
    });
    expect(third.sortOrder).toBe(2);

    const explicit = await createLink(fixture, {
      label: "Explicito",
      url: "http://example.com",
      sortOrder: 7,
    });
    expect(explicit.sortOrder).toBe(7);
    expect((await panelRequest(fixture, "DELETE", `/panel/links/${explicit.id}`)).status).toBe(204);

    const listed = await listPanelLinks(fixture);
    expect(listed.limit).toBe(10);
    expect(listed.items.map((item) => item.id)).toEqual([first.id, second.id, third.id]);

    const updated = await panelRequest(fixture, "PATCH", `/panel/links/${third.id}`, {
      label: "IG",
      url: "http://instagram.com/lushop",
    });
    expect(updated.status).toBe(200);
    expect(await readJson(updated)).toMatchObject({
      id: third.id,
      label: "IG",
      url: "http://instagram.com/lushop",
      sortOrder: 2,
    });

    const reordered = await panelRequest(fixture, "PATCH", "/panel/links/reorder", {
      ids: [third.id, first.id, second.id],
    });
    expect(reordered.status).toBe(200);
    const reorderedBody = await readJson<{ items: LinkBody[]; limit: number }>(reordered);
    expect(reorderedBody.limit).toBe(10);
    expect(reorderedBody.items.map((item) => item.id)).toEqual([third.id, first.id, second.id]);
    expect(reorderedBody.items.map((item) => item.sortOrder)).toEqual([0, 1, 2]);

    const publicList = await getJson(`/public/${fixture.slug}/links`);
    expect(publicList.status).toBe(200);
    const publicBody = await readJson<{ items: LinkBody[] }>(publicList);
    expect(publicBody.items.map((item) => item.id)).toEqual([third.id, first.id, second.id]);
    expect(publicBody.items[0]).toEqual({
      id: third.id,
      label: "IG",
      url: "http://instagram.com/lushop",
      sortOrder: 0,
    });

    expect((await panelRequest(fixture, "DELETE", `/panel/links/${second.id}`)).status).toBe(204);
    expect((await panelRequest(fixture, "DELETE", `/panel/links/${second.id}`)).status).toBe(404);
    expect(
      (await panelRequest(fixture, "PATCH", `/panel/links/${second.id}`, { label: "Nope" }))
        .status,
    ).toBe(404);
  });

  it("responde 404 a la tienda sin enlaces en público y lista vacía", async () => {
    const fixture = await createStore();
    const response = await getJson(`/public/${fixture.slug}/links`);
    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({ items: [] });
  });

  it("con 10 enlaces existentes, POST responde 400 LINK_LIMIT_REACHED sin insertar", async () => {
    const fixture = await createStore();
    const now = Date.now();
    await testEnv.DB.batch(
      Array.from({ length: 10 }, (_, index) =>
        testEnv.DB.prepare(
          "INSERT INTO store_link (id, store_id, label, url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ).bind(
          crypto.randomUUID(),
          fixture.storeId,
          `Enlace ${index}`,
          `/enlace-${index}`,
          index,
          now + index,
          now + index,
        ),
      ),
    );

    const limited = await panelRequest(fixture, "POST", "/panel/links", {
      label: "Uno más",
      url: "/uno-mas",
    });
    expect(limited.status).toBe(400);
    expect(await readJson(limited)).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "LINK_LIMIT_REACHED" },
    });
    expect(await countLinks(fixture.storeId)).toBe(10);
  });

  it("valida URL y label: 400 VALIDATION_ERROR con details y sin insertar", async () => {
    const fixture = await createStore();
    const invalidPayloads: Record<string, unknown>[] = [
      { label: "Mal", url: "javascript:alert(1)" },
      { label: "Mal", url: "data:text/html,hola" },
      { label: "Mal", url: "mailto:hola@example.test" },
      { label: "Mal", url: "//evil.com" },
      { label: "Mal", url: "/\\evil.com" },
      { label: "Mal", url: "catalogo" },
      { label: "", url: "/catalogo" },
      { label: "a".repeat(41), url: "/catalogo" },
    ];

    for (const payload of invalidPayloads) {
      const response = await panelRequest(fixture, "POST", "/panel/links", payload);
      expect(response.status, JSON.stringify(payload)).toBe(400);
      const body = await readJson<{
        error: { code: string; details?: unknown[] };
      }>(response);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details?.length).toBeGreaterThan(0);
    }
    expect(await countLinks(fixture.storeId)).toBe(0);
  });

  it("reorder exige el conjunto exacto de ids de la tienda", async () => {
    const fixture = await createStore();
    const a = await createLink(fixture, { label: "A", url: "/a" });
    const b = await createLink(fixture, { label: "B", url: "/b" });

    const missing = await panelRequest(fixture, "PATCH", "/panel/links/reorder", {
      ids: [a.id],
    });
    expect(missing.status).toBe(400);
    expect(await readJson(missing)).toMatchObject({
      error: { code: "VALIDATION_ERROR", reason: "REORDER_MISMATCH" },
    });

    const extra = await panelRequest(fixture, "PATCH", "/panel/links/reorder", {
      ids: [a.id, b.id, "otro-id"],
    });
    expect(extra.status).toBe(400);
    expect(await readJson(extra)).toMatchObject({
      error: { reason: "REORDER_MISMATCH" },
    });

    const duplicated = await panelRequest(fixture, "PATCH", "/panel/links/reorder", {
      ids: [a.id, a.id],
    });
    expect(duplicated.status).toBe(400);
    expect(await readJson(duplicated)).toMatchObject({
      error: { reason: "REORDER_MISMATCH" },
    });
  });
});

describe("aislamiento de /panel/links y /public/:slug/links", () => {
  it("tienda B no actualiza ni borra enlaces de A y reorder con id ajeno es mismatch", async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    const linkA = await createLink(storeA, { label: "A", url: "/a" });
    const linkB = await createLink(storeB, { label: "B", url: "/b" });

    const crossPatch = await panelRequest(storeB, "PATCH", `/panel/links/${linkA.id}`, {
      label: "Hackeado",
    });
    expect(crossPatch.status).toBe(404);

    const crossDelete = await panelRequest(storeB, "DELETE", `/panel/links/${linkA.id}`);
    expect(crossDelete.status).toBe(404);

    const crossReorder = await panelRequest(storeB, "PATCH", "/panel/links/reorder", {
      ids: [linkB.id, linkA.id],
    });
    expect(crossReorder.status).toBe(400);
    expect(await readJson(crossReorder)).toMatchObject({
      error: { reason: "REORDER_MISMATCH" },
    });

    const stillA = await listPanelLinks(storeA);
    expect(stillA.items).toMatchObject([{ id: linkA.id, label: "A", url: "/a" }]);

    const publicA = await getJson(`/public/${storeA.slug}/links`);
    expect(await readJson<{ items: LinkBody[] }>(publicA)).toMatchObject({
      items: [{ id: linkA.id }],
    });
    const publicB = await getJson(`/public/${storeB.slug}/links`);
    expect(await readJson<{ items: LinkBody[] }>(publicB)).toMatchObject({
      items: [{ id: linkB.id }],
    });
  });

  it("exige sesión de tienda: sin cookie o con cookie console responde 401", async () => {
    const fixture = await createStore();
    const otherStore = await createStore();
    const admin = await createAdminSession();

    const anonymous = await api("/panel/links", {
      headers: { "x-store-slug": fixture.slug },
    });
    expect(anonymous.status).toBe(401);

    const wrongRealm = await api("/panel/links", {
      headers: { cookie: admin.cookie, "x-store-slug": fixture.slug },
    });
    expect(wrongRealm.status).toBe(401);

    const crossStore = await api("/panel/links", {
      headers: { cookie: fixture.cookie, "x-store-slug": otherStore.slug },
    });
    expect(crossStore.status).toBe(403);
  });

  it("404 idéntico en público para inexistente, suspendida y eliminada", async () => {
    const missing = await getJson("/public/no-existe-esta-tienda/links");
    expect(missing.status).toBe(404);
    const missingBody = await readJson<{ error: { code: string; message: string } }>(missing);

    const suspended = await createStore();
    await createLink(suspended, { label: "A", url: "/a" });
    await panelRequest(suspended, "POST", "/panel/store/suspend", { reason: "Prueba" });
    const suspendedResponse = await getJson(`/public/${suspended.slug}/links`);
    expect(suspendedResponse.status).toBe(404);
    const suspendedBody = await readJson<{ error: { code: string; message: string } }>(
      suspendedResponse,
    );
    expect({ code: suspendedBody.error.code, message: suspendedBody.error.message }).toEqual({
      code: missingBody.error.code,
      message: missingBody.error.message,
    });

    const deleted = await createStore();
    await createLink(deleted, { label: "B", url: "/b" });
    expect(
      (
        await panelRequest(deleted, "DELETE", "/panel/store", {
          password: STORE_PASSWORD,
          confirmSlug: deleted.slug,
        })
      ).status,
    ).toBe(204);
    const deletedResponse = await getJson(`/public/${deleted.slug}/links`);
    expect(deletedResponse.status).toBe(404);
    const deletedBody = await readJson<{ error: { code: string; message: string } }>(
      deletedResponse,
    );
    expect({ code: deletedBody.error.code, message: deletedBody.error.message }).toEqual({
      code: missingBody.error.code,
      message: missingBody.error.message,
    });
  });

  it("ordena por sortOrder ascendente y desempata por createdAt", async () => {
    const fixture = await createStore();
    const now = Date.now();
    await testEnv.DB.batch([
      testEnv.DB.prepare(
        "INSERT INTO store_link (id, store_id, label, url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind("link-new", fixture.storeId, "Nuevo", "/nuevo", 1, now + 1000, now + 1000),
      testEnv.DB.prepare(
        "INSERT INTO store_link (id, store_id, label, url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind("link-old", fixture.storeId, "Viejo", "/viejo", 1, now, now),
      testEnv.DB.prepare(
        "INSERT INTO store_link (id, store_id, label, url, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind("link-first", fixture.storeId, "Primero", "/primero", 0, now + 2000, now + 2000),
    ]);

    const response = await getJson(`/public/${fixture.slug}/links`);
    expect(response.status).toBe(200);
    const body = await readJson<{ items: LinkBody[] }>(response);
    expect(body.items.map((item) => item.id)).toEqual(["link-first", "link-old", "link-new"]);
  });
});

describe("contacto y bio de la tienda", () => {
  it("PATCH /panel/store guarda address/phone/bio, normaliza vacíos y no expone primaryColor", async () => {
    const fixture = await createStore();

    const initialPanel = await panelRequest(fixture, "GET", "/panel/store");
    const initialPanelBody = await readJson<Record<string, unknown>>(initialPanel);
    expect(initialPanelBody).toMatchObject({ address: null, phone: null, bio: null });
    expect(initialPanelBody).not.toHaveProperty("primaryColor");

    const initialPublic = await getJson(`/public/${fixture.slug}/store`);
    const initialPublicBody = await readJson<Record<string, unknown>>(initialPublic);
    expect(initialPublicBody).toMatchObject({ address: null, phone: null, bio: null });
    expect(initialPublicBody).not.toHaveProperty("primaryColor");

    const patch = await panelRequest(fixture, "PATCH", "/panel/store", {
      address: "Av. Álvaro Obregón 185, Col. Roma Norte, CDMX",
      phone: "+52 55 4820 9130",
      bio: "Maquillaje y accesorios para tu día a día.",
    });
    expect(patch.status).toBe(200);
    const patched = await readJson<Record<string, unknown>>(patch);
    expect(patched).toMatchObject({
      address: "Av. Álvaro Obregón 185, Col. Roma Norte, CDMX",
      phone: "+52 55 4820 9130",
      bio: "Maquillaje y accesorios para tu día a día.",
    });
    expect(patched).not.toHaveProperty("primaryColor");

    const publicStore = await getJson(`/public/${fixture.slug}/store`);
    const publicBody = await readJson<Record<string, unknown>>(publicStore);
    expect(publicBody).toMatchObject({
      address: "Av. Álvaro Obregón 185, Col. Roma Norte, CDMX",
      phone: "+52 55 4820 9130",
      bio: "Maquillaje y accesorios para tu día a día.",
    });
    expect(publicBody).not.toHaveProperty("primaryColor");

    for (const empty of ["", "   "]) {
      const cleared = await panelRequest(fixture, "PATCH", "/panel/store", {
        address: empty,
        phone: empty,
        bio: empty,
      });
      expect(cleared.status).toBe(200);
      expect(await readJson(cleared)).toMatchObject({ address: null, phone: null, bio: null });
    }
  });

  it("rechaza límites inválidos, primaryColor y campos desconocidos con 400", async () => {
    const fixture = await createStore();

    const invalidPayloads: Record<string, unknown>[] = [
      { address: "a".repeat(161) },
      { bio: "a".repeat(301) },
      { phone: "1".repeat(31) },
      { phone: "abc" },
      { primaryColor: "#112233" },
      { campoDesconocido: "x" },
    ];

    for (const payload of invalidPayloads) {
      const response = await panelRequest(fixture, "PATCH", "/panel/store", payload);
      expect(response.status, JSON.stringify(payload)).toBe(400);
      const body = await readJson<{ error: { code: string; details?: unknown[] } }>(response);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details?.length).toBeGreaterThan(0);
    }

    const unchanged = await panelRequest(fixture, "GET", "/panel/store");
    const body = await readJson<Record<string, unknown>>(unchanged);
    expect(body).toMatchObject({ address: null, phone: null, bio: null });
  });
});

describe("borrado de tienda con enlaces", () => {
  it("DELETE /panel/store borra los store_link de la tienda en el mismo batch", async () => {
    const fixture = await createStore();
    await createLink(fixture, { label: "Catálogo", url: "/catalogo" });
    await createLink(fixture, { label: "WhatsApp", url: "https://wa.me/584121234567" });
    await createLink(fixture, { label: "Instagram", url: "https://instagram.com/lushop" });
    expect(await countLinks(fixture.storeId)).toBe(3);

    const deleted = await panelRequest(fixture, "DELETE", "/panel/store", {
      password: STORE_PASSWORD,
      confirmSlug: fixture.slug,
    });
    expect(deleted.status).toBe(204);
    expect(await countLinks(fixture.storeId)).toBe(0);
  });

  it("DELETE /console/stores/:id borra los store_link de la tienda", async () => {
    const admin = await createAdminSession();
    const fixture = await createStore();
    await createLink(fixture, { label: "A", url: "/a" });
    await createLink(fixture, { label: "B", url: "/b" });
    expect(await countLinks(fixture.storeId)).toBe(2);

    const deleted = await consoleRequest(
      admin,
      "DELETE",
      `/console/stores/${fixture.storeId}`,
      { confirmSlug: fixture.slug },
    );
    expect(deleted.status).toBe(204);
    expect(await countLinks(fixture.storeId)).toBe(0);
  });
});
