/**
 * Store panel routes (`/panel/*`, PLAN §8.2). All routes require a valid store
 * session + active store membership (`requireStoreSession`) and enforce the
 * shared role permission matrix per endpoint.
 */
import { Hono } from "hono";

import { requireStoreSession } from "../middleware/session";
import type { AppEnv } from "../types";
import { panelCategoriesRoutes } from "./panel-categories";
import { panelHeroRoutes } from "./panel-hero";
import { panelLinksRoutes } from "./panel-links";
import { panelMembersRoutes } from "./panel-members";
import { panelProductsRoutes } from "./panel-products";
import { panelStatsRoutes } from "./panel-stats";
import { panelStoreRoutes } from "./panel-store";

export const panelRoutes = new Hono<AppEnv>()
  .use("*", requireStoreSession)
  .route("/store", panelStoreRoutes)
  .route("/products", panelProductsRoutes)
  .route("/categories", panelCategoriesRoutes)
  .route("/hero", panelHeroRoutes)
  .route("/links", panelLinksRoutes)
  .route("/members", panelMembersRoutes)
  .route("/stats", panelStatsRoutes);
