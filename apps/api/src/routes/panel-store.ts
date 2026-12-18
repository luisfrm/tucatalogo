/**
 * `/panel/store` (PLAN §8.2): datos de la tienda, logo, suspensión y borrado.
 * La tienda sale siempre de `requireStoreSession`; aquí no se lee del body.
 */
import { Hono } from "hono";
import type { Context } from "hono";

import {
  panelDeleteStoreSchema,
  panelStoreLogoResponseSchema,
  panelStoreSchema,
  panelStoreUpdateSchema,
  panelSuspendStoreSchema,
} from "@tucatalogo/types";

import { MEDIA_LIMITS } from "../constants/catalog";
import { getClientIp } from "../libs/ip";
import { isFilePart, readImageUpload, readMultipart, readPngUpload } from "../libs/media";
import { parseJsonBody } from "../libs/validate";
import { dbFor, requirePermission } from "../middleware/session";
import { sessionRole, sessionStore, sessionStoreId, sessionUser } from "../middleware/store-context";
import {
  deleteStoreByOwner,
  deleteStoreLogo,
  getPanelStore,
  reactivateStoreByOwner,
  suspendStoreByOwner,
  updatePanelStore,
  uploadStoreLogo,
} from "../services/store";
import type { AppEnv } from "../types";

function context(c: Context<AppEnv>) {
  return {
    store: sessionStore(c),
    actor: sessionUser(c),
    role: sessionRole(c),
    requestId: c.get("requestId"),
  };
}

export const panelStoreRoutes = new Hono<AppEnv>()
  /** GET /panel/store */
  .get("/", requirePermission("settings", "read"), async (c) => {
    const store = await getPanelStore(c.env, dbFor(c), sessionStoreId(c), sessionRole(c));
    return c.json(panelStoreSchema.parse(store));
  })
  /** PATCH /panel/store — tema, contacto, bio, modo, moneda y WhatsApp validados. */
  .patch("/", requirePermission("settings", "write"), async (c) => {
    const input = await parseJsonBody(c, panelStoreUpdateSchema);
    const updated = await updatePanelStore(c.env, dbFor(c), context(c), input);
    return c.json(panelStoreSchema.parse(updated));
  })
  /** POST /panel/store/logo — multipart `logo` (WebP) + `favicon` (32x32 PNG) + optional `appleTouchIcon` (180x180 PNG). */
  .post("/logo", requirePermission("logo", "write"), async (c) => {
    const body = await readMultipart(c);
    const logo = await readImageUpload(body.logo, {
      field: "logo",
      maxWidth: MEDIA_LIMITS.fullMaxWidth,
    });
    const favicon = await readPngUpload(body.favicon, {
      field: "favicon",
      exactWidth: MEDIA_LIMITS.faviconSize,
      exactHeight: MEDIA_LIMITS.faviconSize,
      maxBytes: MEDIA_LIMITS.faviconMaxBytes,
    });
    const hasAppleTouchIcon =
      body.appleTouchIcon !== undefined &&
      (isFilePart(body.appleTouchIcon)
        ? body.appleTouchIcon.size > 0
        : String(body.appleTouchIcon).trim() !== "");
    const appleTouchIcon = hasAppleTouchIcon
      ? await readPngUpload(body.appleTouchIcon, {
          field: "appleTouchIcon",
          exactWidth: MEDIA_LIMITS.appleTouchIconSize,
          exactHeight: MEDIA_LIMITS.appleTouchIconSize,
          maxBytes: MEDIA_LIMITS.appleTouchIconMaxBytes,
        })
      : undefined;
    const result = await uploadStoreLogo(c.env, dbFor(c), context(c), {
      logo,
      favicon,
      appleTouchIcon,
    });
    return c.json(panelStoreLogoResponseSchema.parse(result), 201);
  })
  /** DELETE /panel/store/logo — removes the logo and derived favicons from R2 and clears `logo_key`, `favicon_key`, and `apple_touch_icon_key`. */
  .delete("/logo", requirePermission("logo", "write"), async (c) => {
    const store = await deleteStoreLogo(c.env, dbFor(c), context(c));
    return c.json(panelStoreSchema.parse(store));
  })
  /** POST /panel/store/suspend — `{reason?}`; suspensión del dueño. */
  .post("/suspend", requirePermission("store_status", "write"), async (c) => {
    const input = await parseJsonBody(c, panelSuspendStoreSchema);
    const store = await suspendStoreByOwner(c.env, dbFor(c), context(c), input.reason);
    return c.json(panelStoreSchema.parse(store));
  })
  /** POST /panel/store/reactivate — 403 si la suspensión fue del console. */
  .post("/reactivate", requirePermission("store_status", "write"), async (c) => {
    const store = await reactivateStoreByOwner(c.env, dbFor(c), context(c));
    return c.json(panelStoreSchema.parse(store));
  })
  /** DELETE /panel/store — `{password, confirmSlug}`; reautentica y borra. */
  .delete("/", requirePermission("store_delete", "write"), async (c) => {
    const input = await parseJsonBody(c, panelDeleteStoreSchema);
    await deleteStoreByOwner(
      c.env,
      dbFor(c),
      context(c),
      input,
      c.req.raw,
      getClientIp(c.req.raw.headers),
    );
    return c.body(null, 204);
  });
