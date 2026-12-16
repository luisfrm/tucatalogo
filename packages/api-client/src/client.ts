import { hc } from "hono/client";
import type { AppType } from "@tucatalogo/api/app-type";

import { createApiTransport, type ApiTransport, type ApiTransportOptions } from "./transport";

/** Cliente Hono RPC tipado contra el `AppType` completo del API. */
export type HonoRpcClient = ReturnType<typeof hc<AppType>>;

export interface ApiClient extends ApiTransport {
  client: HonoRpcClient;
}

/**
 * Cliente del API para loaders/actions/resource routes (PLAN §9.2).
 *
 * Conserva el cliente RPC tipado y el `fetch` del transporte; las funciones de
 * dominio y las mutaciones pasan por el motor único `createServerApi`
 * (`server-api.ts`). El navegador nunca llama al API: esto solo corre en el
 * servidor.
 */
export function createApiClient(options: ApiTransportOptions): ApiClient {
  const transport = createApiTransport(options);
  return {
    ...transport,
    client: hc<AppType>(transport.baseUrl, { fetch: transport.fetch }),
  };
}
