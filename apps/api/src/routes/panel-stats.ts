/**
 * `/panel/stats` (E06, issue #152): agregados diarios de la tienda de la
 * sesión para el dashboard. La tienda sale siempre de `requireStoreSession`;
 * la query solo admite `period` (`storeId` u otro parámetro → 400).
 */
import { Hono } from "hono";

import { panelStatsQuerySchema, panelStatsSchema } from "@tucatalogo/types";

import { parseQuery } from "../libs/validate";
import { dbFor, requirePermission } from "../middleware/session";
import { sessionStore } from "../middleware/store-context";
import { getPanelStats } from "../services/stats";
import type { AppEnv } from "../types";

export const panelStatsRoutes = new Hono<AppEnv>()
  /** GET /panel/stats?period=7d|30d — owner, editor y reader (`dashboard:read`). */
  .get("/", requirePermission("dashboard", "read"), async (c) => {
    const { period } = parseQuery(c, panelStatsQuerySchema);
    const stats = await getPanelStats(c.env, dbFor(c), sessionStore(c), period, new Date());
    return c.json(panelStatsSchema.parse(stats));
  });
