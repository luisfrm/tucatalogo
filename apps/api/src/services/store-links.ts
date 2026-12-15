/**
 * Servicio de los enlaces de la tienda (issue #9).
 *
 * Reglas que viven aquí:
 * - tope de 10 enlaces por tienda (400 `LINK_LIMIT_REACHED`);
 * - reorder exige el conjunto exacto de ids de la tienda (400 `REORDER_MISMATCH`);
 * - todo enlace ajeno o inexistente es 404 sin revelar si existe en otra tienda;
 * - los públicos solo se sirven para la tienda `active` resuelta por slug.
 */
import type { Database, Store, StoreLink } from "@tucatalogo/db";
import type {
  PanelStoreLink,
  PanelStoreLinkList,
  PublicStoreLinkList,
  StoreLinkCreateInput,
  StoreLinkUpdateInput,
} from "@tucatalogo/types";

import {
  CATALOG_MESSAGES,
  CATALOG_REASONS,
  STORE_LINKS_LIMIT,
} from "../constants/catalog";
import { AppError } from "../errors";
import {
  countStoreLinks,
  deleteStoreLink,
  insertStoreLink,
  listStoreLinkIds,
  listStoreLinks,
  maxStoreLinkSortOrder,
  reorderStoreLinks,
  updateStoreLink,
} from "../repositories/store-links";
import { assertStoreReadable } from "./store";

export function toPanelStoreLink(link: StoreLink): PanelStoreLink {
  return {
    id: link.id,
    label: link.label,
    url: link.url,
    sortOrder: link.sortOrder,
  };
}

function notFound(): AppError {
  return new AppError(
    "NOT_FOUND",
    CATALOG_MESSAGES.linkNotFound,
    undefined,
    CATALOG_REASONS.linkNotFound,
  );
}

export async function listPanelStoreLinks(
  db: Database,
  store: Store,
): Promise<PanelStoreLinkList> {
  const links = await listStoreLinks(db, store.id);
  return {
    items: links.map(toPanelStoreLink),
    limit: STORE_LINKS_LIMIT,
  };
}

/** Storefront: solo enlaces de la tienda activa, ordenados. */
export async function listPublicStoreLinks(
  db: Database,
  store: Store,
): Promise<PublicStoreLinkList> {
  assertStoreReadable(store);
  const links = await listStoreLinks(db, store.id);
  return { items: links.map(toPanelStoreLink) };
}

export async function createPanelStoreLink(
  db: Database,
  store: Store,
  input: StoreLinkCreateInput,
): Promise<PanelStoreLink> {
  const total = await countStoreLinks(db, store.id);
  if (total >= STORE_LINKS_LIMIT) {
    throw new AppError(
      "VALIDATION_ERROR",
      CATALOG_MESSAGES.linkLimit,
      [{ path: "links", message: CATALOG_MESSAGES.linkLimit }],
      CATALOG_REASONS.linkLimit,
    );
  }

  const sortOrder = input.sortOrder ?? (await maxStoreLinkSortOrder(db, store.id)) + 1;
  const link = await insertStoreLink(db, {
    id: crypto.randomUUID(),
    storeId: store.id,
    label: input.label,
    url: input.url,
    sortOrder,
    now: new Date(),
  });
  return toPanelStoreLink(link);
}

export async function updatePanelStoreLink(
  db: Database,
  store: Store,
  linkId: string,
  input: StoreLinkUpdateInput,
): Promise<PanelStoreLink> {
  const updated = await updateStoreLink(
    db,
    store.id,
    linkId,
    {
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
    },
    new Date(),
  );
  if (!updated) throw notFound();
  return toPanelStoreLink(updated);
}

export async function deletePanelStoreLink(
  db: Database,
  store: Store,
  linkId: string,
): Promise<void> {
  const deleted = await deleteStoreLink(db, store.id, linkId);
  if (!deleted) throw notFound();
}

export async function reorderPanelStoreLinks(
  db: Database,
  store: Store,
  ids: readonly string[],
): Promise<PanelStoreLinkList> {
  const existing = await listStoreLinkIds(db, store.id);
  const requested = new Set(ids);
  if (
    existing.length !== requested.size ||
    ids.length !== requested.size ||
    existing.some((id) => !requested.has(id))
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      CATALOG_MESSAGES.reorderMismatch,
      [{ path: "ids", message: CATALOG_MESSAGES.reorderMismatch }],
      CATALOG_REASONS.reorderMismatch,
    );
  }

  await reorderStoreLinks(db, store.id, ids, new Date());
  return listPanelStoreLinks(db, store);
}
