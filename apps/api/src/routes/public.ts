/**
 * Rutas públicas consumidas **solo** por el worker `web` por service binding
 * (PLAN §8.2). Todas responden únicamente con una tienda `active`; el resto es
 * 404 sin distinguir motivo.
 */
import { Hono } from "hono";
import { z } from "zod";

import {
  okResponseSchema,
  publicCategoryListSchema,
  publicHeroSchema,
  publicProductDetailSchema,
  publicProductListSchema,
  publicProductStatusInputSchema,
  publicProductStatusResponseSchema,
  publicProductsQuerySchema,
  publicSitemapSchema,
  publicStoreLinkListSchema,
  publicStoreSchema,
  statsEventBatchSchema,
} from "@tucatalogo/types";

import { parseJsonBody, parseParams, parseQuery } from "../libs/validate";
import { publicStore, requirePublicStore } from "../middleware/public-store";
import { dbFor } from "../middleware/session";
import { listPublicCategories } from "../services/category";
import { listPublicHero } from "../services/hero";
import {
  getPublicProduct,
  getPublicProductsStatus,
  getPublicSitemap,
  listPublicProducts,
} from "../services/product";
import { ingestStatsEvents } from "../services/stats-ingest";
import { toPublicStore } from "../services/store";
import { listPublicStoreLinks } from "../services/store-links";
import type { AppEnv } from "../types";

export const publicRoutes = new Hono<AppEnv>()
  .use("/:slug/*", requirePublicStore)
  /** GET /public/:slug/store — tienda + tema + moneda + WhatsApp + logo. */
  .get("/:slug/store", (c) => {
    const data = toPublicStore(c.env, publicStore(c));
    return c.json(publicStoreSchema.parse(data));
  })
  /** GET /public/:slug/hero — slides activos ordenados. */
  .get("/:slug/hero", async (c) => {
    const hero = await listPublicHero(c.env, dbFor(c), publicStore(c));
    return c.json(publicHeroSchema.parse(hero));
  })
  /** GET /public/:slug/links — enlaces ordenados de la tienda activa. */
  .get("/:slug/links", async (c) => {
    const links = await listPublicStoreLinks(dbFor(c), publicStore(c));
    return c.json(publicStoreLinkListSchema.parse(links));
  })
  /** GET /public/:slug/products?category=&q=&maxPrice=&page= — solo activos y vivos. */
  .get("/:slug/products", async (c) => {
    const query = parseQuery(c, publicProductsQuerySchema);
    const list = await listPublicProducts(c.env, dbFor(c), publicStore(c), query);
    return c.json(publicProductListSchema.parse(list));
  })
  /** POST /public/:slug/products/status — batch product availability check by IDs. */
  .post("/:slug/products/status", async (c) => {
    const body = await parseJsonBody(c, publicProductStatusInputSchema);
    const statuses = await getPublicProductsStatus(c.env, dbFor(c), publicStore(c), body.ids);
    return c.json(publicProductStatusResponseSchema.parse(statuses));
  })
  /** GET /public/:slug/products/:productSlug — ficha pública. */
  .get("/:slug/products/:productSlug", async (c) => {
    const params = parseParams(c, z.object({ productSlug: z.string().trim().min(1).max(63) }));
    const product = await getPublicProduct(c.env, dbFor(c), publicStore(c), params.productSlug);
    return c.json(publicProductDetailSchema.parse(product));
  })
  /** GET /public/:slug/categories — categorías ordenadas con conteo de activos. */
  .get("/:slug/categories", async (c) => {
    const categories = await listPublicCategories(dbFor(c), publicStore(c));
    return c.json(publicCategoryListSchema.parse(categories));
  })
  /** GET /public/:slug/sitemap — slugs y `updatedAt` para que `web` genere el XML. */
  .get("/:slug/sitemap", async (c) => {
    const sitemap = await getPublicSitemap(dbFor(c), publicStore(c));
    return c.json(publicSitemapSchema.parse(sitemap));
  })
  /**
   * POST /public/:slug/events — lote de eventos anónimos (E06, #153) hacia
   * Analytics Engine. `storeId` del slug; todo o nada; 202 `{ ok: true }`.
   */
  .post("/:slug/events", async (c) => {
    const body = await parseJsonBody(c, statsEventBatchSchema);
    const result = await ingestStatsEvents(c.env, dbFor(c), publicStore(c), body, c.get("requestId"));
    return c.json(okResponseSchema.parse(result), 202);
  });
