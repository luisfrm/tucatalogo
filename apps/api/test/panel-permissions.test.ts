import { beforeEach, describe, expect, it } from "vitest";

import { MEMBER_ERROR_REASONS } from "@tucatalogo/types";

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
import { api, postJson } from "./helpers";
import { heroForm, logoForm, productImageForm } from "./webp";

beforeEach(async () => {
  await resetAdminRealm();
});

async function expectRoleForbidden(response: Response): Promise<void> {
  expect(response.status).toBe(403);
  expect(await readJson(response)).toMatchObject({
    error: {
      code: "FORBIDDEN",
      reason: MEMBER_ERROR_REASONS.roleForbidden,
    },
  });
}

async function expectStoreMismatch(response: Response): Promise<void> {
  expect(response.status).toBe(403);
  expect(await readJson(response)).toMatchObject({
    error: {
      code: "FORBIDDEN",
      reason: "STORE_MISMATCH",
    },
  });
}

describe("store membership and role permissions (#84)", () => {
  it("re-reads fresh membership on every request (role updates take effect immediately)", async () => {
    const owner = await createStore();
    const member = await createStoreMember(owner, "reader");

    // Reader cannot access GET /panel/store or create products.
    await expectRoleForbidden(await panelRequest(member, "GET", "/panel/store"));
    await expectRoleForbidden(
      await panelRequest(member, "POST", "/panel/products", {
        name: "Sandalia",
        slug: "sandalia",
        priceMinor: 1000,
      }),
    );

    // Promote reader -> editor directly in D1 without re-logging in.
    await testEnv.DB.prepare("UPDATE store_members SET role = 'editor', updated_at = ? WHERE id = ?")
      .bind(Date.now(), member.memberId)
      .run();

    const storeRes = await panelRequest(member, "GET", "/panel/store");
    expect(storeRes.status).toBe(200);
    expect(await readJson(storeRes)).toMatchObject({ role: "editor" });

    const productRes = await panelRequest(member, "POST", "/panel/products", {
      name: "Sandalia",
      slug: "sandalia",
      priceMinor: 1000,
    });
    expect(productRes.status).toBe(201);

    // Demote back to reader -> immediately blocked again.
    await testEnv.DB.prepare("UPDATE store_members SET role = 'reader', updated_at = ? WHERE id = ?")
      .bind(Date.now(), member.memberId)
      .run();

    await expectRoleForbidden(await panelRequest(member, "GET", "/panel/store"));
  });

  it("denies expelled member immediately on next request without caching", async () => {
    const owner = await createStore();
    const editor = await createStoreMember(owner, "editor");

    expect((await panelRequest(editor, "GET", "/panel/products")).status).toBe(200);

    await testEnv.DB.prepare("DELETE FROM store_members WHERE id = ?")
      .bind(editor.memberId)
      .run();

    await expectStoreMismatch(await panelRequest(editor, "GET", "/panel/products"));
    await expectStoreMismatch(await panelRequest(editor, "GET", "/panel/store"));
    await expectStoreMismatch(await panelRequest(editor, "GET", "/auth/store/session"));
  });

  it("fails closed (500) without fallback when owner membership invariant is broken", async () => {
    const owner = await createStore();
    const editor = await createStoreMember(owner, "editor");

    // Deleting the owner membership breaks the invariant for every member of the store.
    await testEnv.DB.prepare("DELETE FROM store_members WHERE store_id = ? AND user_id = ?")
      .bind(owner.storeId, owner.userId)
      .run();

    const ownerPanel = await panelRequest(owner, "GET", "/panel/store");
    expect(ownerPanel.status).toBe(500);
    expect(await readJson(ownerPanel)).toMatchObject({ error: { code: "INTERNAL" } });

    const editorPanel = await panelRequest(editor, "GET", "/panel/products");
    expect(editorPanel.status).toBe(500);
    expect(await readJson(editorPanel)).toMatchObject({ error: { code: "INTERNAL" } });

    // Reassigning role='owner' to a user other than store.owner_id is also data corruption -> 500.
    await testEnv.DB.prepare("UPDATE store_members SET role = 'owner' WHERE id = ?")
      .bind(editor.memberId)
      .run();

    const wrongOwner = await panelRequest(editor, "GET", "/panel/store");
    expect(wrongOwner.status).toBe(500);
  });

  it("allows editor to manage store settings, logo, products, categories, hero, and links, but forbids status and delete", async () => {
    const owner = await createStore();
    const editor = await createStoreMember(owner, "editor");

    // Dashboard reads (session + catalog modules) -> 200.
    const sessionRes = await panelRequest(editor, "GET", "/auth/store/session");
    expect(sessionRes.status).toBe(200);
    expect(await readJson(sessionRes)).toMatchObject({ role: "editor" });

    // Settings read + write -> 200 (preserving the real store owner in PanelStore.owner).
    const getStore = await panelRequest(editor, "GET", "/panel/store");
    expect(getStore.status).toBe(200);
    expect(await readJson(getStore)).toMatchObject({
      role: "editor",
      owner: { id: owner.userId, email: owner.email },
    });

    const patchStore = await panelRequest(editor, "PATCH", "/panel/store", {
      name: "Tienda Editada",
    });
    expect(patchStore.status).toBe(200);
    expect(await readJson(patchStore)).toMatchObject({
      name: "Tienda Editada",
      role: "editor",
      owner: { id: owner.userId, email: owner.email },
    });

    // Logo upload + delete -> 201 / 200.
    const uploadLogo = await panelMultipart(editor, "/panel/store/logo", logoForm());
    expect(uploadLogo.status).toBe(201);
    const deleteLogo = await panelRequest(editor, "DELETE", "/panel/store/logo");
    expect(deleteLogo.status).toBe(200);

    // Categories CRUD + reorder -> 201 / 200 / 204.
    const catRes = await panelRequest(editor, "POST", "/panel/categories", {
      name: "Zapatos",
      slug: "zapatos",
    });
    expect(catRes.status).toBe(201);
    const cat = await readJson<{ id: string }>(catRes);
    expect((await panelRequest(editor, "GET", "/panel/categories")).status).toBe(200);
    expect(
      (
        await panelRequest(editor, "PATCH", `/panel/categories/${cat.id}`, {
          name: "Calzado",
        })
      ).status,
    ).toBe(200);
    expect(
      (await panelRequest(editor, "PATCH", "/panel/categories/reorder", { ids: [cat.id] })).status,
    ).toBe(204);

    // Products CRUD + status + reorder + images -> 201 / 200 / 204.
    const prodRes = await panelRequest(editor, "POST", "/panel/products", {
      name: "Bota",
      slug: "bota",
      priceMinor: 4999,
      categoryId: cat.id,
    });
    expect(prodRes.status).toBe(201);
    const prod = await readJson<{ id: string }>(prodRes);
    expect((await panelRequest(editor, "GET", "/panel/products")).status).toBe(200);
    expect((await panelRequest(editor, "GET", `/panel/products/${prod.id}`)).status).toBe(200);
    expect(
      (await panelRequest(editor, "PATCH", `/panel/products/${prod.id}`, { name: "Bota Alta" }))
        .status,
    ).toBe(200);
    expect(
      (await panelRequest(editor, "PATCH", `/panel/products/${prod.id}/status`, { isActive: false }))
        .status,
    ).toBe(200);
    expect(
      (await panelRequest(editor, "PATCH", "/panel/products/reorder", { ids: [prod.id] })).status,
    ).toBe(204);

    const imgRes = await panelMultipart(
      editor,
      `/panel/products/${prod.id}/images`,
      productImageForm(),
    );
    expect(imgRes.status).toBe(201);
    const img = await readJson<{ id: string }>(imgRes);
    expect(
      (
        await panelRequest(editor, "PATCH", `/panel/products/${prod.id}/images/order`, {
          ids: [img.id],
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await panelRequest(editor, "PATCH", `/panel/products/${prod.id}/images/${img.id}`, {
          alt: "Nueva alt",
        })
      ).status,
    ).toBe(200);
    expect(
      (await panelRequest(editor, "DELETE", `/panel/products/${prod.id}/images/${img.id}`)).status,
    ).toBe(204);
    expect((await panelRequest(editor, "DELETE", `/panel/products/${prod.id}`)).status).toBe(204);
    expect((await panelRequest(editor, "DELETE", `/panel/categories/${cat.id}`)).status).toBe(204);

    // Hero CRUD + reorder + replace images -> 201 / 200 / 204.
    const heroRes = await panelMultipart(editor, "/panel/hero", heroForm({ title: "Hero 1" }));
    expect(heroRes.status).toBe(201);
    const slide = await readJson<{ id: string }>(heroRes);
    expect((await panelRequest(editor, "GET", "/panel/hero")).status).toBe(200);
    expect(
      (await panelRequest(editor, "PATCH", `/panel/hero/${slide.id}`, { title: "Hero 2" })).status,
    ).toBe(200);
    expect(
      (await panelRequest(editor, "PATCH", "/panel/hero/reorder", { ids: [slide.id] })).status,
    ).toBe(200);
    expect(
      (await panelMultipart(editor, `/panel/hero/${slide.id}/images`, heroForm())).status,
    ).toBe(200);
    expect((await panelRequest(editor, "DELETE", `/panel/hero/${slide.id}`)).status).toBe(204);

    // Links CRUD + reorder -> 201 / 200 / 204.
    const linkRes = await panelRequest(editor, "POST", "/panel/links", {
      label: "Catálogo",
      url: "/catalogo",
    });
    expect(linkRes.status).toBe(201);
    const link = await readJson<{ id: string }>(linkRes);
    expect((await panelRequest(editor, "GET", "/panel/links")).status).toBe(200);
    expect(
      (await panelRequest(editor, "PATCH", `/panel/links/${link.id}`, { label: "Tienda" })).status,
    ).toBe(200);
    expect(
      (await panelRequest(editor, "PATCH", "/panel/links/reorder", { ids: [link.id] })).status,
    ).toBe(200);
    expect((await panelRequest(editor, "DELETE", `/panel/links/${link.id}`)).status).toBe(204);

    // Editor cannot suspend, reactivate, or delete the store.
    await expectRoleForbidden(
      await panelRequest(editor, "POST", "/panel/store/suspend", { reason: "No autorizado" }),
    );
    await expectRoleForbidden(await panelRequest(editor, "POST", "/panel/store/reactivate"));
    await expectRoleForbidden(
      await panelRequest(editor, "DELETE", "/panel/store", {
        password: editor.password,
        confirmSlug: owner.slug,
      }),
    );
  });

  it("allows reader to read dashboard/catalog modules and forbids settings, logo, status, delete, and all writes", async () => {
    const owner = await createStore();
    const reader = await createStoreMember(owner, "reader");

    // Seed resources as owner so GET/PATCH/DELETE targets exist and are tested past auth.
    const cat = await readJson<{ id: string }>(
      await panelRequest(owner, "POST", "/panel/categories", {
        name: "Sandalias",
        slug: "sandalias",
      }),
    );
    const prod = await readJson<{ id: string }>(
      await panelRequest(owner, "POST", "/panel/products", {
        name: "Sandalia",
        slug: "sandalia",
        priceMinor: 2500,
      }),
    );
    const img = await readJson<{ id: string }>(
      await panelMultipart(owner, `/panel/products/${prod.id}/images`, productImageForm()),
    );
    const slide = await readJson<{ id: string }>(
      await panelMultipart(owner, "/panel/hero", heroForm({ title: "Slide" })),
    );
    const link = await readJson<{ id: string }>(
      await panelRequest(owner, "POST", "/panel/links", {
        label: "Instagram",
        url: "https://instagram.com/tienda",
      }),
    );

    // Allowed reads for reader (dashboard + catalog modules) -> 200.
    const sessionRes = await panelRequest(reader, "GET", "/auth/store/session");
    expect(sessionRes.status).toBe(200);
    expect(await readJson(sessionRes)).toMatchObject({ role: "reader" });

    expect((await panelRequest(reader, "GET", "/panel/products")).status).toBe(200);
    expect((await panelRequest(reader, "GET", `/panel/products/${prod.id}`)).status).toBe(200);
    expect((await panelRequest(reader, "GET", "/panel/categories")).status).toBe(200);
    expect((await panelRequest(reader, "GET", "/panel/hero")).status).toBe(200);
    expect((await panelRequest(reader, "GET", "/panel/links")).status).toBe(200);

    // Store settings, logo, suspend/reactivate, and delete -> 403 ROLE_FORBIDDEN.
    await expectRoleForbidden(await panelRequest(reader, "GET", "/panel/store"));
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", "/panel/store", { name: "Hack" }),
    );
    await expectRoleForbidden(await panelMultipart(reader, "/panel/store/logo", logoForm()));
    await expectRoleForbidden(await panelRequest(reader, "DELETE", "/panel/store/logo"));
    await expectRoleForbidden(
      await panelRequest(reader, "POST", "/panel/store/suspend", { reason: "No" }),
    );
    await expectRoleForbidden(await panelRequest(reader, "POST", "/panel/store/reactivate"));
    await expectRoleForbidden(
      await panelRequest(reader, "DELETE", "/panel/store", {
        password: reader.password,
        confirmSlug: owner.slug,
      }),
    );

    // Product writes -> 403 ROLE_FORBIDDEN.
    await expectRoleForbidden(
      await panelRequest(reader, "POST", "/panel/products", {
        name: "Nuevo",
        slug: "nuevo",
        priceMinor: 1000,
      }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", "/panel/products/reorder", { ids: [prod.id] }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", `/panel/products/${prod.id}`, { name: "Edit" }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "DELETE", `/panel/products/${prod.id}`),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", `/panel/products/${prod.id}/status`, { isActive: false }),
    );
    await expectRoleForbidden(
      await panelMultipart(reader, `/panel/products/${prod.id}/images`, productImageForm()),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", `/panel/products/${prod.id}/images/order`, {
        ids: [img.id],
      }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", `/panel/products/${prod.id}/images/${img.id}`, {
        alt: "Hack",
      }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "DELETE", `/panel/products/${prod.id}/images/${img.id}`),
    );

    // Category writes -> 403 ROLE_FORBIDDEN.
    await expectRoleForbidden(
      await panelRequest(reader, "POST", "/panel/categories", { name: "Otra", slug: "otra" }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", "/panel/categories/reorder", { ids: [cat.id] }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", `/panel/categories/${cat.id}`, { name: "Edit" }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "DELETE", `/panel/categories/${cat.id}`),
    );

    // Hero writes -> 403 ROLE_FORBIDDEN.
    await expectRoleForbidden(await panelMultipart(reader, "/panel/hero", heroForm()));
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", "/panel/hero/reorder", { ids: [slide.id] }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", `/panel/hero/${slide.id}`, { title: "Edit" }),
    );
    await expectRoleForbidden(await panelRequest(reader, "DELETE", `/panel/hero/${slide.id}`));
    await expectRoleForbidden(
      await panelMultipart(reader, `/panel/hero/${slide.id}/images`, heroForm()),
    );

    // Link writes -> 403 ROLE_FORBIDDEN.
    await expectRoleForbidden(
      await panelRequest(reader, "POST", "/panel/links", { label: "X", url: "/x" }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", "/panel/links/reorder", { ids: [link.id] }),
    );
    await expectRoleForbidden(
      await panelRequest(reader, "PATCH", `/panel/links/${link.id}`, { label: "Y" }),
    );
    await expectRoleForbidden(await panelRequest(reader, "DELETE", `/panel/links/${link.id}`));
  });

  it("isolates stores and realms for non-owner members (store A cannot access store B; realms stay separated)", async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    const editorA = await createStoreMember(storeA, "editor");
    const readerA = await createStoreMember(storeA, "reader");

    // Seed a product in store B to verify no data leaks.
    await panelRequest(storeB, "POST", "/panel/products", {
      name: "Secreto B",
      slug: "secreto-b",
      priceMinor: 9999,
    });

    for (const member of [editorA, readerA]) {
      const crossedProducts = await api("/panel/products", {
        headers: { cookie: member.cookie, "x-store-slug": storeB.slug },
      });
      await expectStoreMismatch(crossedProducts);

      const crossedStore = await api("/panel/store", {
        headers: { cookie: member.cookie, "x-store-slug": storeB.slug },
      });
      await expectStoreMismatch(crossedStore);

      const crossedSession = await api("/auth/store/session", {
        headers: { cookie: member.cookie, "x-store-slug": storeB.slug },
      });
      await expectStoreMismatch(crossedSession);

      // Login attempt against store B fails with 401 INVALID_CREDENTIALS (per-store isolated accounts) and leaves no cookie.
      const crossedLogin = await postJson(
        "/auth/store/login",
        { email: member.email, password: member.password },
        { "x-store-slug": storeB.slug },
      );
      expect(crossedLogin.status).toBe(401);
      expect(crossedLogin.headers.getSetCookie()).toHaveLength(0);
      expect(await readJson(crossedLogin)).toMatchObject({
        error: { code: "UNAUTHORIZED", reason: "INVALID_CREDENTIALS" },
      });

      // Store member cookie cannot open console routes.
      const toConsole = await api("/console/stores", {
        headers: { cookie: member.cookie },
      });
      expect(toConsole.status).toBe(401);
    }

    // Console admin cookie cannot open panel routes.
    const admin = await createAdminSession();
    expect(
      (
        await api("/panel/products", {
          headers: { cookie: admin.cookie, "x-store-slug": storeA.slug },
        })
      ).status,
    ).toBe(401);
    expect((await consoleRequest(admin, "GET", "/console/stores")).status).toBe(200);
  });
});
