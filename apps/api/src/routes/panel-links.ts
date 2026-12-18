/**
 * `/panel/links` (issue #9): CRUD de enlaces con orden.
 * La tienda sale siempre de `requireStoreSession`; aquí no se lee del body.
 */
import { Hono } from "hono";
import { z } from "zod";

import {
  panelStoreLinkListSchema,
  panelStoreLinkSchema,
  resourceIdSchema,
  storeLinkCreateSchema,
  storeLinkReorderSchema,
  storeLinkUpdateSchema,
} from "@tucatalogo/types";

import { parseJsonBody, parseParams } from "../libs/validate";
import { dbFor, requirePermission } from "../middleware/session";
import { sessionStore } from "../middleware/store-context";
import {
  createPanelStoreLink,
  deletePanelStoreLink,
  listPanelStoreLinks,
  reorderPanelStoreLinks,
  updatePanelStoreLink,
} from "../services/store-links";
import type { AppEnv } from "../types";

const linkParams = z.object({ id: resourceIdSchema });

export const panelLinksRoutes = new Hono<AppEnv>()
  /** GET /panel/links — todos los enlaces ordenados + tope. */
  .get("/", requirePermission("links", "read"), async (c) => {
    const list = await listPanelStoreLinks(dbFor(c), sessionStore(c));
    return c.json(panelStoreLinkListSchema.parse(list));
  })
  /** POST /panel/links — crea un enlace (al final si no se envía sortOrder). */
  .post("/", requirePermission("links", "write"), async (c) => {
    const input = await parseJsonBody(c, storeLinkCreateSchema);
    const link = await createPanelStoreLink(dbFor(c), sessionStore(c), input);
    return c.json(panelStoreLinkSchema.parse(link), 201);
  })
  /** PATCH /panel/links/reorder — antes que `/:id`. */
  .patch("/reorder", requirePermission("links", "write"), async (c) => {
    const input = await parseJsonBody(c, storeLinkReorderSchema);
    const list = await reorderPanelStoreLinks(dbFor(c), sessionStore(c), input.ids);
    return c.json(panelStoreLinkListSchema.parse(list));
  })
  /** PATCH /panel/links/:id — label y/o url. */
  .patch("/:id", requirePermission("links", "write"), async (c) => {
    const { id } = parseParams(c, linkParams);
    const input = await parseJsonBody(c, storeLinkUpdateSchema);
    const link = await updatePanelStoreLink(dbFor(c), sessionStore(c), id, input);
    return c.json(panelStoreLinkSchema.parse(link));
  })
  /** DELETE /panel/links/:id */
  .delete("/:id", requirePermission("links", "write"), async (c) => {
    const { id } = parseParams(c, linkParams);
    await deletePanelStoreLink(dbFor(c), sessionStore(c), id);
    return c.body(null, 204);
  });
