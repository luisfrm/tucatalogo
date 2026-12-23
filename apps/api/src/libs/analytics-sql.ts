/**
 * Cliente mínimo de la SQL API de Workers Analytics Engine (E06, #153).
 *
 * `POST https://api.cloudflare.com/client/v4/accounts/<account_id>/analytics_engine/sql`
 * con `Authorization: Bearer <token>` (permiso Account → Account Analytics →
 * Read) y la consulta SQL como cuerpo. AE no se lee por binding: solo así.
 *
 * Errores visibles, nunca fallback: respuesta no-2xx o cuerpo que no es JSON
 * lanzan `AnalyticsSqlError` (con el status, sin el token ni el cuerpo).
 */

export const ANALYTICS_SQL_API_BASE = "https://api.cloudflare.com/client/v4/accounts";

export class AnalyticsSqlError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AnalyticsSqlError";
  }
}

export interface AnalyticsSqlConfig {
  accountId: string;
  token: string;
}

export async function queryAnalyticsSql(
  config: AnalyticsSqlConfig,
  query: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const response = await fetchImpl(
    `${ANALYTICS_SQL_API_BASE}/${config.accountId}/analytics_engine/sql`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "text/plain" },
      body: query,
    },
  );

  if (!response.ok) {
    await response.body?.cancel();
    throw new AnalyticsSqlError(`La SQL API de Analytics Engine respondió ${response.status}`, response.status);
  }

  try {
    return (await response.json()) as unknown;
  } catch {
    throw new AnalyticsSqlError("La SQL API de Analytics Engine no devolvió JSON", response.status);
  }
}
