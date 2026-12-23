/**
 * Funciones de dominio del API (PLAN §9.2).
 *
 * Las usan los loaders/actions de `web`, `commercial` y `console`; el navegador
 * nunca habla con el API. Reenvían la cookie del navegador y devuelven los
 * `Set-Cookie` tal cual los emitió el API (sin reescribir host ni `Domain`).
 *
 * Todas las peticiones pasan por el motor único `createServerApi` y validan la
 * salida con los schemas Zod de `@tucatalogo/types`.
 */
import type {
  AdminSessionResponse,
  CategoryCreateInput,
  CategoryUpdateInput,
  ConsoleAuditList,
  ConsoleDeleteStoreInput,
  ConsoleInitInput,
  ConsoleInitResponse,
  ConsoleInitStatus,
  ConsoleLoginInput,
  ConsoleLoginResponse,
  ConsoleStoreDetail,
  ConsoleStoreList,
  ConsoleStoresQuery,
  ConsoleSuspendStoreInput,
  ForgotPasswordInput,
  HeroReorderInput,
  HeroUpdateInput,
  MediaImage,
  MemberInviteAcceptInput,
  MemberInviteAcceptResponse,
  MemberInviteCreateInput,
  MemberInvitePreview,
  MemberRemoveResponse,
  MemberRoleUpdateInput,
  OkResponse,
  PanelCategory,
  PanelCategoryList,
  PanelDeleteStoreInput,
  PanelHeroList,
  PanelHeroSlide,
  PanelInvitation,
  PanelMember,
  PanelMemberList,
  PanelProduct,
  PanelProductList,
  PanelProductsQuery,
  PanelStats,
  PanelStore,
  PanelStoreLink,
  PanelStoreLinkList,
  PanelStoreLogoResponse,
  PanelStoreUpdateInput,
  PanelSuspendStoreInput,
  ProductCreateInput,
  ProductImageOrderInput,
  ProductImageUpdateInput,
  ProductStatusInput,
  ProductUpdateInput,
  PublicCategoryList,
  PublicHero,
  PublicProductDetail,
  PublicProductList,
  PublicProductStatusInput,
  PublicProductStatusResponse,
  PublicProductsQuery,
  PublicSitemap,
  PublicStore,
  PublicStoreLinkList,
  ReorderInput,
  ResetPasswordInput,
  SignupInput,
  SignupOtpInput,
  SignupOtpResponse,
  SignupResponse,
  SlugCheckResponse,
  StatsEventBatch,
  StatsPeriod,
  StoreLinkCreateInput,
  StoreLinkReorderInput,
  StoreLinkUpdateInput,
  StoreLoginInput,
  StoreSessionResponse,
  TwoFactorConfirmInput,
  TwoFactorDisableInput,
  TwoFactorEnableInput,
  TwoFactorEnableResponse,
  TwoFactorVerifyInput,
} from "@tucatalogo/types";
import {
  adminSessionResponseSchema,
  consoleAuditListSchema,
  consoleInitResponseSchema,
  consoleInitStatusSchema,
  consoleLoginResponseSchema,
  consoleStoreDetailSchema,
  consoleStoreListSchema,
  mediaImageSchema,
  memberInviteAcceptResponseSchema,
  memberInvitePreviewSchema,
  memberRemoveResponseSchema,
  okResponseSchema,
  panelCategoryListSchema,
  panelCategorySchema,
  panelHeroListSchema,
  panelHeroSlideSchema,
  panelInvitationSchema,
  panelMemberListSchema,
  panelMemberSchema,
  panelProductListSchema,
  panelProductSchema,
  panelStatsSchema,
  panelStoreLinkListSchema,
  panelStoreLinkSchema,
  panelStoreLogoResponseSchema,
  panelStoreSchema,
  publicCategoryListSchema,
  publicHeroSchema,
  publicProductDetailSchema,
  publicProductListSchema,
  publicProductStatusResponseSchema,
  publicSitemapSchema,
  publicStoreLinkListSchema,
  publicStoreSchema,
  signupOtpResponseSchema,
  signupResponseSchema,
  slugCheckResponseSchema,
  storeSessionResponseSchema,
  twoFactorEnableResponseSchema,
} from "@tucatalogo/types";

import type { ApiClient } from "./client";
import {
  ApiClientError,
  apiResponseErrorFromResponse,
  parseApiErrorBody,
} from "./errors";
import {
  applyParser,
  createServerApi,
  type ApiParser,
  type ServerApiRequestInit,
} from "./server-api";

export { ApiClientError } from "./errors";

/** Cabeceras internas que fija el worker que atiende el host público. */
export interface ApiContext {
  /** Cookie del navegador, tal cual (`request.headers.get("cookie")`). */
  cookie?: string;
  /** Slug resuelto del `Host` (o `?siteId` en dev). Nunca del navegador. */
  storeSlug?: string;
  /** IP real del cliente, solo para rate limit y `session.ip_address`. */
  clientIp?: string;
}

export interface ApiCallResult<T> {
  data: T;
  /** Copiar a la respuesta del navegador con `copyApiSetCookies`. */
  setCookies: string[];
}

interface ApiResponseLike {
  ok: boolean;
  status: number;
  headers: Headers;
  json(): Promise<unknown>;
}

export function apiHeaders(context: ApiContext = {}): Record<string, string> {
  const headers: Record<string, string> = {};
  if (context.cookie) headers.cookie = context.cookie;
  if (context.storeSlug) headers["x-store-slug"] = context.storeSlug;
  if (context.clientIp) headers["x-client-ip"] = context.clientIp;
  return headers;
}

/** Todos los `Set-Cookie` de una respuesta del API (uno por cookie). */
export function apiSetCookies(response: { headers: Headers }): string[] {
  return response.headers.getSetCookie();
}

/** Copia las cookies del API a la respuesta del navegador, sin reescribirlas. */
export function copyApiSetCookies(from: { headers: Headers }, to: Headers): void {
  for (const cookie of apiSetCookies(from)) {
    to.append("set-cookie", cookie);
  }
}

async function toApiClientError(response: ApiResponseLike): Promise<ApiClientError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const parsed = parseApiErrorBody(body);
  return new ApiClientError(
    response.status,
    parsed.code ?? "INTERNAL",
    parsed.message,
    parsed.reason,
    parsed.details,
    parsed.requestId,
  );
}

/** Lee una respuesta JSON antigua/Hono RPC y lanza `ApiClientError` si falla. */
export function readApiJson<T>(
  response: ApiResponseLike | Promise<ApiResponseLike>,
): Promise<T> {
  return Promise.resolve(response).then(async (resolved) => {
    if (!resolved.ok) throw await toApiClientError(resolved);
    return (await resolved.json()) as T;
  });
}

/** Comprueba una respuesta sin cuerpo (204) y lanza `ApiClientError` si falla. */
export function readApiVoid(
  response: ApiResponseLike | Promise<ApiResponseLike>,
): Promise<void> {
  return Promise.resolve(response).then(async (resolved) => {
    if (!resolved.ok) throw await toApiClientError(resolved);
  });
}

function queryString(query: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

function serverApiFor(api: ApiClient) {
  return createServerApi({ api });
}

function jsonInit(
  method: string,
  context: ApiContext | undefined,
  body?: unknown,
): ServerApiRequestInit {
  const init: ServerApiRequestInit = {
    method,
    headers: apiHeaders(context ?? {}),
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  return init;
}

async function requestJsonResult<T>(
  api: ApiClient,
  path: string,
  init: ServerApiRequestInit,
  parse: ApiParser<T>,
): Promise<ApiCallResult<T>> {
  const response = await serverApiFor(api).request(path, init);
  const setCookies = apiSetCookies(response);
  if (!response.ok) throw await apiResponseErrorFromResponse(response, path);
  const raw: unknown = await response.json();
  return { data: applyParser(parse, raw), setCookies };
}

async function requestJsonData<T>(
  api: ApiClient,
  path: string,
  init: ServerApiRequestInit,
  parse: ApiParser<T>,
): Promise<T> {
  const result = await requestJsonResult<T>(api, path, init, parse);
  return result.data;
}

async function requestVoidResult(
  api: ApiClient,
  path: string,
  init: ServerApiRequestInit,
): Promise<{ setCookies: string[] }> {
  const response = await serverApiFor(api).request(path, init);
  const setCookies = apiSetCookies(response);
  if (!response.ok) throw await apiResponseErrorFromResponse(response, path);
  return { setCookies };
}

async function requestFormData<T>(
  api: ApiClient,
  path: string,
  context: ApiContext,
  form: FormData,
  parse: ApiParser<T>,
): Promise<T> {
  const response = await serverApiFor(api).request(path, {
    method: "POST",
    headers: apiHeaders(context),
    body: form,
  });
  if (!response.ok) throw await apiResponseErrorFromResponse(response, path);
  const raw: unknown = await response.json();
  return applyParser(parse, raw);
}

// ---------------------------------------------------------------------------
// Auth tienda
// ---------------------------------------------------------------------------

export async function checkStoreSlug(api: ApiClient, slug: string): Promise<SlugCheckResponse> {
  return requestJsonData(
    api,
    `/auth/store/slug-check${queryString({ slug })}`,
    jsonInit("GET", undefined),
    slugCheckResponseSchema,
  );
}

export async function signupStoreOtp(
  api: ApiClient,
  input: SignupOtpInput,
  context: ApiContext = {},
): Promise<SignupOtpResponse> {
  return requestJsonData(
    api,
    "/auth/store/signup/otp",
    jsonInit("POST", context, input),
    signupOtpResponseSchema,
  );
}

export async function signupStore(
  api: ApiClient,
  input: SignupInput,
  context: ApiContext = {},
): Promise<SignupResponse> {
  return requestJsonData(
    api,
    "/auth/store/signup",
    jsonInit("POST", context, input),
    signupResponseSchema,
  );
}

export async function loginStore(
  api: ApiClient,
  input: StoreLoginInput,
  context: ApiContext & { storeSlug: string },
): Promise<ApiCallResult<StoreSessionResponse>> {
  return requestJsonResult(
    api,
    "/auth/store/login",
    jsonInit("POST", context, input),
    storeSessionResponseSchema,
  );
}

export async function readStoreSession(
  api: ApiClient,
  context: ApiContext & { storeSlug: string },
): Promise<ApiCallResult<StoreSessionResponse>> {
  return requestJsonResult(
    api,
    "/auth/store/session",
    jsonInit("GET", context),
    storeSessionResponseSchema,
  );
}

export async function logoutStore(
  api: ApiClient,
  context: ApiContext,
): Promise<{ setCookies: string[] }> {
  const result = await requestVoidResult(
    api,
    "/auth/store/logout",
    jsonInit("POST", context, {}),
  );
  return { setCookies: result.setCookies };
}

export async function forgotStorePassword(
  api: ApiClient,
  input: ForgotPasswordInput,
  context: ApiContext & { storeSlug: string },
): Promise<void> {
  await requestJsonData<OkResponse>(
    api,
    "/auth/store/password/forgot",
    jsonInit("POST", context, input),
    okResponseSchema,
  );
}

export async function resetStorePassword(
  api: ApiClient,
  input: ResetPasswordInput,
  context: ApiContext & { storeSlug: string },
): Promise<void> {
  await requestVoidResult(api, "/auth/store/password/reset", jsonInit("POST", context, input));
}

export async function previewStoreInvitation(
  api: ApiClient,
  token: string,
  context: ApiContext = {},
): Promise<MemberInvitePreview> {
  return requestJsonData(
    api,
    `/auth/store/invitations/preview${queryString({ token })}`,
    jsonInit("GET", context),
    memberInvitePreviewSchema,
  );
}

export async function acceptStoreInvitation(
  api: ApiClient,
  input: MemberInviteAcceptInput,
  context: ApiContext = {},
): Promise<MemberInviteAcceptResponse> {
  return requestJsonData(
    api,
    "/auth/store/invitations/accept",
    jsonInit("POST", context, input),
    memberInviteAcceptResponseSchema,
  );
}

// ---------------------------------------------------------------------------
// Auth console
// ---------------------------------------------------------------------------

export async function getConsoleInitStatus(api: ApiClient): Promise<ConsoleInitStatus> {
  return requestJsonData(
    api,
    "/auth/console/init-status",
    jsonInit("GET", undefined),
    consoleInitStatusSchema,
  );
}

export async function initConsole(
  api: ApiClient,
  input: ConsoleInitInput,
  context: ApiContext = {},
): Promise<ApiCallResult<ConsoleInitResponse>> {
  return requestJsonResult(
    api,
    "/auth/console/init",
    jsonInit("POST", context, input),
    consoleInitResponseSchema,
  );
}

/** Payload from `loginConsole` plus `Set-Cookie` headers (either session or `console.two_factor`). */
export interface ConsoleLoginResult extends ConsoleLoginResponse {
  setCookies: string[];
}

export async function loginConsole(
  api: ApiClient,
  input: ConsoleLoginInput,
  context: ApiContext = {},
): Promise<ConsoleLoginResult> {
  const result = await requestJsonResult(
    api,
    "/auth/console/login",
    jsonInit("POST", context, input),
    consoleLoginResponseSchema,
  );
  return { ...result.data, setCookies: result.setCookies };
}

export async function enableConsoleTwoFactor(
  api: ApiClient,
  input: TwoFactorEnableInput,
  context: ApiContext,
): Promise<TwoFactorEnableResponse> {
  return requestJsonData(
    api,
    "/auth/console/2fa/enable",
    jsonInit("POST", context, input),
    twoFactorEnableResponseSchema,
  );
}

export async function confirmConsoleTwoFactor(
  api: ApiClient,
  input: TwoFactorConfirmInput,
  context: ApiContext,
): Promise<{ setCookies: string[] }> {
  const result = await requestVoidResult(
    api,
    "/auth/console/2fa/confirm",
    jsonInit("POST", context, input),
  );
  return { setCookies: result.setCookies };
}

export async function disableConsoleTwoFactor(
  api: ApiClient,
  input: TwoFactorDisableInput,
  context: ApiContext,
): Promise<{ setCookies: string[] }> {
  const result = await requestVoidResult(
    api,
    "/auth/console/2fa/disable",
    jsonInit("POST", context, input),
  );
  return { setCookies: result.setCookies };
}

export async function verifyConsoleTwoFactor(
  api: ApiClient,
  input: TwoFactorVerifyInput,
  context: ApiContext,
): Promise<{ setCookies: string[] }> {
  const result = await requestVoidResult(
    api,
    "/auth/console/2fa/verify",
    jsonInit("POST", context, input),
  );
  return { setCookies: result.setCookies };
}

export async function readConsoleSession(
  api: ApiClient,
  context: ApiContext,
): Promise<ApiCallResult<AdminSessionResponse>> {
  return requestJsonResult(
    api,
    "/auth/console/session",
    jsonInit("GET", context),
    adminSessionResponseSchema,
  );
}

export async function logoutConsole(
  api: ApiClient,
  context: ApiContext,
): Promise<{ setCookies: string[] }> {
  const result = await requestVoidResult(
    api,
    "/auth/console/logout",
    jsonInit("POST", context, {}),
  );
  return { setCookies: result.setCookies };
}

export async function forgotConsolePassword(
  api: ApiClient,
  input: ForgotPasswordInput,
  context: ApiContext = {},
): Promise<void> {
  await requestJsonData<OkResponse>(
    api,
    "/auth/console/password/forgot",
    jsonInit("POST", context, input),
    okResponseSchema,
  );
}

export async function resetConsolePassword(
  api: ApiClient,
  input: ResetPasswordInput,
  context: ApiContext = {},
): Promise<void> {
  await requestVoidResult(api, "/auth/console/password/reset", jsonInit("POST", context, input));
}

// ---------------------------------------------------------------------------
// Público (storefront)
// ---------------------------------------------------------------------------

export async function getPublicStore(api: ApiClient, slug: string): Promise<PublicStore> {
  return requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/store`,
    jsonInit("GET", undefined),
    publicStoreSchema,
  );
}

export async function getPublicHero(api: ApiClient, slug: string): Promise<PublicHero> {
  return requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/hero`,
    jsonInit("GET", undefined),
    publicHeroSchema,
  );
}

export async function listPublicProducts(
  api: ApiClient,
  slug: string,
  query: Partial<PublicProductsQuery> = {},
): Promise<PublicProductList> {
  return requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/products${queryString({
      category: query.category,
      q: query.q,
      maxPrice: query.maxPrice,
      page: query.page,
    })}`,
    jsonInit("GET", undefined),
    publicProductListSchema,
  );
}

export async function getPublicProduct(
  api: ApiClient,
  slug: string,
  productSlug: string,
): Promise<PublicProductDetail> {
  return requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/products/${encodeURIComponent(productSlug)}`,
    jsonInit("GET", undefined),
    publicProductDetailSchema,
  );
}

export async function getPublicProductsStatus(
  api: ApiClient,
  slug: string,
  input: PublicProductStatusInput,
): Promise<PublicProductStatusResponse> {
  return requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/products/status`,
    jsonInit("POST", undefined, input),
    publicProductStatusResponseSchema,
  );
}

/**
 * Envía un lote de eventos anónimos del storefront (E06, #153) a
 * `POST /public/:slug/events`. La tienda la resuelve el API del slug; el lote
 * nunca lleva `storeId`. Lo consume la resource route same-origin de `web`.
 */
export async function sendPublicStatsEvents(
  api: ApiClient,
  slug: string,
  batch: StatsEventBatch,
): Promise<void> {
  await requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/events`,
    jsonInit("POST", undefined, batch),
    okResponseSchema,
  );
}

export async function getPublicSitemap(api: ApiClient, slug: string): Promise<PublicSitemap> {
  return requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/sitemap`,
    jsonInit("GET", undefined),
    publicSitemapSchema,
  );
}

export async function listPublicCategories(api: ApiClient, slug: string): Promise<PublicCategoryList> {
  return requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/categories`,
    jsonInit("GET", undefined),
    publicCategoryListSchema,
  );
}

export async function listPublicStoreLinks(
  api: ApiClient,
  slug: string,
): Promise<PublicStoreLinkList> {
  return requestJsonData(
    api,
    `/public/${encodeURIComponent(slug)}/links`,
    jsonInit("GET", undefined),
    publicStoreLinkListSchema,
  );
}

// ---------------------------------------------------------------------------
// Panel del dueño — tienda
// ---------------------------------------------------------------------------

export async function getPanelStore(api: ApiClient, context: ApiContext): Promise<PanelStore> {
  return requestJsonData(
    api,
    "/panel/store",
    jsonInit("GET", context),
    panelStoreSchema,
  );
}

export async function updatePanelStore(
  api: ApiClient,
  context: ApiContext,
  input: PanelStoreUpdateInput,
): Promise<PanelStore> {
  return requestJsonData(
    api,
    "/panel/store",
    jsonInit("PATCH", context, input),
    panelStoreSchema,
  );
}

export async function uploadStoreLogo(
  api: ApiClient,
  context: ApiContext,
  form: FormData,
): Promise<PanelStoreLogoResponse> {
  return requestFormData(api, "/panel/store/logo", context, form, panelStoreLogoResponseSchema);
}

export async function deleteStoreLogo(api: ApiClient, context: ApiContext): Promise<PanelStore> {
  return requestJsonData(
    api,
    "/panel/store/logo",
    jsonInit("DELETE", context),
    panelStoreSchema,
  );
}

export async function suspendPanelStore(
  api: ApiClient,
  context: ApiContext,
  input: PanelSuspendStoreInput,
): Promise<PanelStore> {
  return requestJsonData(
    api,
    "/panel/store/suspend",
    jsonInit("POST", context, input),
    panelStoreSchema,
  );
}

export async function reactivatePanelStore(api: ApiClient, context: ApiContext): Promise<PanelStore> {
  return requestJsonData(
    api,
    "/panel/store/reactivate",
    jsonInit("POST", context),
    panelStoreSchema,
  );
}

export async function deletePanelStore(
  api: ApiClient,
  context: ApiContext,
  input: PanelDeleteStoreInput,
): Promise<void> {
  await requestVoidResult(api, "/panel/store", jsonInit("DELETE", context, input));
}

// ---------------------------------------------------------------------------
// Panel del dueño — enlaces (home linktree)
// ---------------------------------------------------------------------------

export async function listPanelStoreLinks(
  api: ApiClient,
  context: ApiContext,
): Promise<PanelStoreLinkList> {
  return requestJsonData(
    api,
    "/panel/links",
    jsonInit("GET", context),
    panelStoreLinkListSchema,
  );
}

export async function createPanelStoreLink(
  api: ApiClient,
  context: ApiContext,
  input: StoreLinkCreateInput,
): Promise<PanelStoreLink> {
  return requestJsonData(
    api,
    "/panel/links",
    jsonInit("POST", context, input),
    panelStoreLinkSchema,
  );
}

export async function updatePanelStoreLink(
  api: ApiClient,
  context: ApiContext,
  linkId: string,
  input: StoreLinkUpdateInput,
): Promise<PanelStoreLink> {
  return requestJsonData(
    api,
    `/panel/links/${encodeURIComponent(linkId)}`,
    jsonInit("PATCH", context, input),
    panelStoreLinkSchema,
  );
}

export async function deletePanelStoreLink(
  api: ApiClient,
  context: ApiContext,
  linkId: string,
): Promise<void> {
  await requestVoidResult(
    api,
    `/panel/links/${encodeURIComponent(linkId)}`,
    jsonInit("DELETE", context),
  );
}

export async function reorderPanelStoreLinks(
  api: ApiClient,
  context: ApiContext,
  input: StoreLinkReorderInput,
): Promise<PanelStoreLinkList> {
  return requestJsonData(
    api,
    "/panel/links/reorder",
    jsonInit("PATCH", context, input),
    panelStoreLinkListSchema,
  );
}

// ---------------------------------------------------------------------------
// Panel del dueño — productos
// ---------------------------------------------------------------------------

export async function listPanelProducts(
  api: ApiClient,
  context: ApiContext,
  query: Partial<PanelProductsQuery> = {},
): Promise<PanelProductList> {
  return requestJsonData(
    api,
    `/panel/products${queryString({
      q: query.q,
      category: query.category,
      status: query.status,
      page: query.page,
    })}`,
    jsonInit("GET", context),
    panelProductListSchema,
  );
}

// ---------------------------------------------------------------------------
// Panel — estadísticas (E06, issue #152)
// ---------------------------------------------------------------------------

/** `GET /panel/stats?period=7d|30d` (owner, editor y reader). */
export async function getPanelStats(
  api: ApiClient,
  context: ApiContext,
  period: StatsPeriod,
): Promise<PanelStats> {
  return requestJsonData(
    api,
    `/panel/stats${queryString({ period })}`,
    jsonInit("GET", context),
    panelStatsSchema,
  );
}

export async function createPanelProduct(
  api: ApiClient,
  context: ApiContext,
  input: ProductCreateInput,
): Promise<PanelProduct> {
  return requestJsonData(
    api,
    "/panel/products",
    jsonInit("POST", context, input),
    panelProductSchema,
  );
}

export async function getPanelProduct(
  api: ApiClient,
  context: ApiContext,
  productId: string,
): Promise<PanelProduct> {
  return requestJsonData(
    api,
    `/panel/products/${encodeURIComponent(productId)}`,
    jsonInit("GET", context),
    panelProductSchema,
  );
}

export async function updatePanelProduct(
  api: ApiClient,
  context: ApiContext,
  productId: string,
  input: ProductUpdateInput,
): Promise<PanelProduct> {
  return requestJsonData(
    api,
    `/panel/products/${encodeURIComponent(productId)}`,
    jsonInit("PATCH", context, input),
    panelProductSchema,
  );
}

export async function deletePanelProduct(
  api: ApiClient,
  context: ApiContext,
  productId: string,
): Promise<void> {
  await requestVoidResult(
    api,
    `/panel/products/${encodeURIComponent(productId)}`,
    jsonInit("DELETE", context),
  );
}

export async function setPanelProductStatus(
  api: ApiClient,
  context: ApiContext,
  productId: string,
  input: ProductStatusInput,
): Promise<PanelProduct> {
  return requestJsonData(
    api,
    `/panel/products/${encodeURIComponent(productId)}/status`,
    jsonInit("PATCH", context, input),
    panelProductSchema,
  );
}

export async function reorderPanelProducts(
  api: ApiClient,
  context: ApiContext,
  input: ReorderInput,
): Promise<void> {
  await requestVoidResult(
    api,
    "/panel/products/reorder",
    jsonInit("PATCH", context, input),
  );
}

export async function uploadPanelProductImage(
  api: ApiClient,
  context: ApiContext,
  productId: string,
  form: FormData,
): Promise<MediaImage> {
  return requestFormData(
    api,
    `/panel/products/${encodeURIComponent(productId)}/images`,
    context,
    form,
    mediaImageSchema,
  );
}

export async function updatePanelProductImage(
  api: ApiClient,
  context: ApiContext,
  productId: string,
  imageId: string,
  input: ProductImageUpdateInput,
): Promise<MediaImage> {
  return requestJsonData(
    api,
    `/panel/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
    jsonInit("PATCH", context, input),
    mediaImageSchema,
  );
}

export async function deletePanelProductImage(
  api: ApiClient,
  context: ApiContext,
  productId: string,
  imageId: string,
): Promise<void> {
  await requestVoidResult(
    api,
    `/panel/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
    jsonInit("DELETE", context),
  );
}

export async function reorderPanelProductImages(
  api: ApiClient,
  context: ApiContext,
  productId: string,
  input: ProductImageOrderInput,
): Promise<PanelProduct> {
  return requestJsonData(
    api,
    `/panel/products/${encodeURIComponent(productId)}/images/order`,
    jsonInit("PATCH", context, input),
    panelProductSchema,
  );
}

// ---------------------------------------------------------------------------
// Panel del dueño — categorías y hero
// ---------------------------------------------------------------------------

export async function listPanelCategories(
  api: ApiClient,
  context: ApiContext,
): Promise<PanelCategoryList> {
  return requestJsonData(
    api,
    "/panel/categories",
    jsonInit("GET", context),
    panelCategoryListSchema,
  );
}

export async function createPanelCategory(
  api: ApiClient,
  context: ApiContext,
  input: CategoryCreateInput,
): Promise<PanelCategory> {
  return requestJsonData(
    api,
    "/panel/categories",
    jsonInit("POST", context, input),
    panelCategorySchema,
  );
}

export async function updatePanelCategory(
  api: ApiClient,
  context: ApiContext,
  categoryId: string,
  input: CategoryUpdateInput,
): Promise<PanelCategory> {
  return requestJsonData(
    api,
    `/panel/categories/${encodeURIComponent(categoryId)}`,
    jsonInit("PATCH", context, input),
    panelCategorySchema,
  );
}

export async function deletePanelCategory(
  api: ApiClient,
  context: ApiContext,
  categoryId: string,
): Promise<void> {
  await requestVoidResult(
    api,
    `/panel/categories/${encodeURIComponent(categoryId)}`,
    jsonInit("DELETE", context),
  );
}

export async function reorderPanelCategories(
  api: ApiClient,
  context: ApiContext,
  input: ReorderInput,
): Promise<void> {
  await requestVoidResult(
    api,
    "/panel/categories/reorder",
    jsonInit("PATCH", context, input),
  );
}

export async function listPanelHero(api: ApiClient, context: ApiContext): Promise<PanelHeroList> {
  return requestJsonData(
    api,
    "/panel/hero",
    jsonInit("GET", context),
    panelHeroListSchema,
  );
}

export async function createPanelHero(
  api: ApiClient,
  context: ApiContext,
  form: FormData,
): Promise<PanelHeroSlide> {
  return requestFormData(api, "/panel/hero", context, form, panelHeroSlideSchema);
}

export async function updatePanelHero(
  api: ApiClient,
  context: ApiContext,
  slideId: string,
  input: HeroUpdateInput,
): Promise<PanelHeroSlide> {
  return requestJsonData(
    api,
    `/panel/hero/${encodeURIComponent(slideId)}`,
    jsonInit("PATCH", context, input),
    panelHeroSlideSchema,
  );
}

export async function deletePanelHero(
  api: ApiClient,
  context: ApiContext,
  slideId: string,
): Promise<void> {
  await requestVoidResult(
    api,
    `/panel/hero/${encodeURIComponent(slideId)}`,
    jsonInit("DELETE", context),
  );
}

export async function reorderPanelHero(
  api: ApiClient,
  context: ApiContext,
  input: HeroReorderInput,
): Promise<PanelHeroList> {
  return requestJsonData(
    api,
    "/panel/hero/reorder",
    jsonInit("PATCH", context, input),
    panelHeroListSchema,
  );
}

export async function replacePanelHeroImages(
  api: ApiClient,
  context: ApiContext,
  slideId: string,
  form: FormData,
): Promise<PanelHeroSlide> {
  return requestFormData(
    api,
    `/panel/hero/${encodeURIComponent(slideId)}/images`,
    context,
    form,
    panelHeroSlideSchema,
  );
}

// ---------------------------------------------------------------------------
// Panel — members and invitations (E03)
// ---------------------------------------------------------------------------

export async function listPanelMembers(
  api: ApiClient,
  context: ApiContext,
): Promise<PanelMemberList> {
  return requestJsonData(
    api,
    "/panel/members",
    jsonInit("GET", context),
    panelMemberListSchema,
  );
}

export async function invitePanelMember(
  api: ApiClient,
  context: ApiContext,
  input: MemberInviteCreateInput,
): Promise<PanelInvitation> {
  return requestJsonData(
    api,
    "/panel/members/invite",
    jsonInit("POST", context, input),
    panelInvitationSchema,
  );
}

export async function resendPanelInvitation(
  api: ApiClient,
  context: ApiContext,
  invitationId: string,
): Promise<PanelInvitation> {
  return requestJsonData(
    api,
    `/panel/members/invitations/${encodeURIComponent(invitationId)}/resend`,
    jsonInit("POST", context),
    panelInvitationSchema,
  );
}

export async function revokePanelInvitation(
  api: ApiClient,
  context: ApiContext,
  invitationId: string,
): Promise<void> {
  await requestVoidResult(
    api,
    `/panel/members/invitations/${encodeURIComponent(invitationId)}`,
    jsonInit("DELETE", context),
  );
}

export async function updatePanelMemberRole(
  api: ApiClient,
  context: ApiContext,
  memberId: string,
  input: MemberRoleUpdateInput,
): Promise<PanelMember> {
  return requestJsonData(
    api,
    `/panel/members/${encodeURIComponent(memberId)}`,
    jsonInit("PATCH", context, input),
    panelMemberSchema,
  );
}

export async function removePanelMember(
  api: ApiClient,
  context: ApiContext,
  memberId: string,
): Promise<MemberRemoveResponse> {
  return requestJsonData(
    api,
    `/panel/members/${encodeURIComponent(memberId)}`,
    jsonInit("DELETE", context),
    memberRemoveResponseSchema,
  );
}

// ---------------------------------------------------------------------------
// Console
// ---------------------------------------------------------------------------

export async function listConsoleStores(
  api: ApiClient,
  context: ApiContext,
  query: Partial<ConsoleStoresQuery> = {},
): Promise<ConsoleStoreList> {
  return requestJsonData(
    api,
    `/console/stores${queryString({
      q: query.q,
      status: query.status,
      page: query.page,
    })}`,
    jsonInit("GET", context),
    consoleStoreListSchema,
  );
}

export async function getConsoleStore(
  api: ApiClient,
  context: ApiContext,
  storeId: string,
): Promise<ConsoleStoreDetail> {
  return requestJsonData(
    api,
    `/console/stores/${encodeURIComponent(storeId)}`,
    jsonInit("GET", context),
    consoleStoreDetailSchema,
  );
}

export async function suspendConsoleStore(
  api: ApiClient,
  context: ApiContext,
  storeId: string,
  input: ConsoleSuspendStoreInput,
): Promise<ConsoleStoreDetail> {
  return requestJsonData(
    api,
    `/console/stores/${encodeURIComponent(storeId)}/suspend`,
    jsonInit("POST", context, input),
    consoleStoreDetailSchema,
  );
}

export async function reactivateConsoleStore(
  api: ApiClient,
  context: ApiContext,
  storeId: string,
): Promise<ConsoleStoreDetail> {
  return requestJsonData(
    api,
    `/console/stores/${encodeURIComponent(storeId)}/reactivate`,
    jsonInit("POST", context),
    consoleStoreDetailSchema,
  );
}

export async function deleteConsoleStore(
  api: ApiClient,
  context: ApiContext,
  storeId: string,
  input: ConsoleDeleteStoreInput,
): Promise<void> {
  await requestVoidResult(
    api,
    `/console/stores/${encodeURIComponent(storeId)}`,
    jsonInit("DELETE", context, input),
  );
}

export async function listConsoleAudit(
  api: ApiClient,
  context: ApiContext,
  query: { storeId?: string; action?: string; page?: number } = {},
): Promise<ConsoleAuditList> {
  return requestJsonData(
    api,
    `/console/audit${queryString({
      storeId: query.storeId,
      action: query.action,
      page: query.page,
    })}`,
    jsonInit("GET", context),
    consoleAuditListSchema,
  );
}
