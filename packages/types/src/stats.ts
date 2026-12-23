import { z } from "zod";

import { resourceIdSchema } from "./catalog";

/**
 * Per-store statistics contracts (E06, issue #152).
 *
 * - Days are always UTC (`YYYY-MM-DD`).
 * - No schema accepts `storeId`: the store is resolved server-side from the
 *   session (panel) or the slug (public events, #153).
 * - Only counts per (store, product, day): no personal data.
 */

// ---------------------------------------------------------------------------
// Period and day
// ---------------------------------------------------------------------------

export const STATS_PERIODS = ["7d", "30d"] as const;
export const statsPeriodSchema = z.enum(STATS_PERIODS, {
  error: "El periodo debe ser 7d o 30d",
});
export type StatsPeriod = z.infer<typeof statsPeriodSchema>;

/** Number of UTC days covered by each period (inclusive of today). */
export const STATS_PERIOD_DAYS = { "7d": 7, "30d": 30 } as const satisfies Record<StatsPeriod, number>;

/** Maximum number of products in `topProducts`. */
export const STATS_TOP_PRODUCTS_LIMIT = 5;

const DAY_MS = 86_400_000;

/** UTC day `YYYY-MM-DD` that exists in the calendar. */
export const statsDaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "El día debe tener el formato AAAA-MM-DD")
  .refine((value) => {
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  }, "El día no existe");

/** `?period=7d|30d`, required (no default that hides a bad request). */
export const panelStatsQuerySchema = z.strictObject({ period: statsPeriodSchema });
export type PanelStatsQuery = z.infer<typeof panelStatsQuerySchema>;

// ---------------------------------------------------------------------------
// Response
// ---------------------------------------------------------------------------

const countSchema = z.number().int().min(0);

export const statsCountsSchema = z.object({
  productViews: countSchema,
  addToCart: countSchema,
  whatsappOrders: countSchema,
});
export type StatsCounts = z.infer<typeof statsCountsSchema>;

export const panelStatsDaySchema = statsCountsSchema.extend({ date: statsDaySchema });
export type PanelStatsDay = z.infer<typeof panelStatsDaySchema>;

export const panelStatsTopProductSchema = statsCountsSchema.extend({
  productId: z.string(),
  name: z.string(),
  slug: z.string(),
  /** Thumb of the first image; `null` = product without images (never a placeholder). */
  thumbUrl: z.string().nullable(),
});
export type PanelStatsTopProduct = z.infer<typeof panelStatsTopProductSchema>;

/**
 * `GET /panel/stats`. `from`/`to` are inclusive UTC days; `previousTotals`
 * covers the previous period of equal length; `daily` has exactly one item
 * per day from `from` to `to` (days without data as 0); `topProducts` is
 * ordered by `productViews` desc (max 5).
 */
export const panelStatsSchema = z
  .object({
    period: statsPeriodSchema,
    from: statsDaySchema,
    to: statsDaySchema,
    totals: statsCountsSchema,
    previousTotals: statsCountsSchema,
    daily: z.array(panelStatsDaySchema),
    topProducts: z.array(panelStatsTopProductSchema).max(STATS_TOP_PRODUCTS_LIMIT),
  })
  .superRefine((value, context) => {
    // Zod 4 runs refinements even when field checks failed (non-aborting
    // issues): skip the range check if its inputs are already invalid, so
    // `safeParse` reports `success: false` instead of throwing.
    if (
      !statsPeriodSchema.safeParse(value.period).success ||
      !statsDaySchema.safeParse(value.from).success ||
      !statsDaySchema.safeParse(value.to).success ||
      !Array.isArray(value.daily)
    ) {
      return;
    }
    const length = STATS_PERIOD_DAYS[value.period];
    const start = Date.parse(`${value.from}T00:00:00Z`);
    const expected = Array.from({ length }, (_, index) =>
      new Date(start + index * DAY_MS).toISOString().slice(0, 10),
    );
    if (expected[expected.length - 1] !== value.to) {
      context.addIssue({ code: "custom", path: ["to"], message: "El rango no coincide con el periodo" });
    }
    const dates = value.daily.map((day) => day.date);
    if (dates.length !== expected.length || dates.some((date, index) => date !== expected[index])) {
      context.addIssue({
        code: "custom",
        path: ["daily"],
        message: "La serie diaria debe tener un día por cada día del periodo",
      });
    }
  });
export type PanelStats = z.infer<typeof panelStatsSchema>;

// ---------------------------------------------------------------------------
// Events V1 (ingestion in #153, capture in #154)
// ---------------------------------------------------------------------------

export const STATS_EVENT_TYPES = ["product_view", "add_to_cart", "whatsapp_order"] as const;
export const statsEventTypeSchema = z.enum(STATS_EVENT_TYPES);
export type StatsEventType = z.infer<typeof statsEventTypeSchema>;

/** Maximum number of events per batch sent by the storefront. */
export const STATS_EVENT_BATCH_MAX = 50;

export const statsEventSchema = z.strictObject({
  type: statsEventTypeSchema,
  productId: resourceIdSchema,
});
export type StatsEvent = z.infer<typeof statsEventSchema>;

export const statsEventBatchSchema = z.strictObject({
  events: z.array(statsEventSchema).min(1).max(STATS_EVENT_BATCH_MAX),
});
export type StatsEventBatch = z.infer<typeof statsEventBatchSchema>;
