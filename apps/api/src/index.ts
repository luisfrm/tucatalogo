/**
 * Worker `api`: entrada del Worker.
 *
 * Las rutas de negocio (auth de los dos reinos, panel, público, console y
 * media) se montan encadenadas en `app.ts`, que es lo que define `AppType`
 * para `packages/api-client` (Hono RPC).
 *
 * Aquí solo se añade `/dev/*`, la ayuda de desarrollo del outbox de email en
 * memoria: se queda **fuera** del contrato tipado a propósito y se apaga sola
 * fuera de `local` (responde 404).
 *
 * `scheduled` es el cron horario de estadísticas (E06, #153, `triggers.crons`
 * en `wrangler.jsonc`): agrega Analytics Engine a `product_stats_daily`. Si
 * falla, rechaza para que la ejecución quede marcada como fallida.
 */
import { createDb } from "@tucatalogo/db";

import { app } from "./app";
import type { Env } from "./env";
import { devRoutes } from "./routes/dev";
import { aggregateStats } from "./services/stats-aggregate";

app.route("/dev", devRoutes);

const worker = {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    await aggregateStats(env, createDb(env.DB), {
      fetch: (input, init) => fetch(input, init),
      now: new Date(controller.scheduledTime),
      requestId: `cron-${crypto.randomUUID()}`,
    });
  },
} satisfies ExportedHandler<Env>;

export default worker;
