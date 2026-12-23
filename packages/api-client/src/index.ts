// Motor único de peticiones: `createServerApi` para lecturas (`request`/`json`)
// y `sendMutation` con `MutationResult<T>` para mutaciones JSON tipadas.
export {
  ApiTransportError,
  SERVICE_BINDING_BASE_URL,
  createApiTransport,
  cookieHeadersFrom,
} from "./transport";
export type {
  ApiServiceBinding,
  ApiTransport,
  ApiTransportOptions,
} from "./transport";

export {
  ApiClientError,
  ApiResponseError,
  apiResponseErrorFromResponse,
  parseApiErrorBody,
} from "./errors";
export type { ApiResponseErrorOptions, ParsedApiError } from "./errors";

export {
  applyParser,
  createServerApi,
  forwardRequestHeaders,
  sendMutation,
} from "./server-api";
export type {
  ApiParser,
  MutationFailure,
  MutationResult,
  Parseable,
  ServerApi,
  ServerApiApiContext,
  ServerApiBody,
  ServerApiClient,
  ServerApiLogger,
  ServerApiRequestInit,
  ServerApiRuntime,
} from "./server-api";

export { createApiClient } from "./client";
export type { ApiClient, HonoRpcClient } from "./client";

export {
  apiHeaders,
  apiSetCookies,
  copyApiSetCookies,
  readApiJson,
  readApiVoid,
  // Auth tienda
  checkStoreSlug,
  signupStoreOtp,
  signupStore,
  loginStore,
  readStoreSession,
  logoutStore,
  forgotStorePassword,
  resetStorePassword,
  previewStoreInvitation,
  acceptStoreInvitation,
  // Auth console
  getConsoleInitStatus,
  initConsole,
  loginConsole,
  enableConsoleTwoFactor,
  confirmConsoleTwoFactor,
  disableConsoleTwoFactor,
  verifyConsoleTwoFactor,
  readConsoleSession,
  logoutConsole,
  forgotConsolePassword,
  resetConsolePassword,
  // Público
  getPublicStore,
  getPublicHero,
  listPublicProducts,
  getPublicProduct,
  getPublicProductsStatus,
  getPublicSitemap,
  listPublicCategories,
  listPublicStoreLinks,
  sendPublicStatsEvents,
  // Panel — tienda
  getPanelStore,
  updatePanelStore,
  uploadStoreLogo,
  deleteStoreLogo,
  suspendPanelStore,
  reactivatePanelStore,
  deletePanelStore,
  // Panel — enlaces
  listPanelStoreLinks,
  createPanelStoreLink,
  updatePanelStoreLink,
  deletePanelStoreLink,
  reorderPanelStoreLinks,
  // Panel — productos
  listPanelProducts,
  createPanelProduct,
  getPanelProduct,
  updatePanelProduct,
  deletePanelProduct,
  setPanelProductStatus,
  reorderPanelProducts,
  uploadPanelProductImage,
  updatePanelProductImage,
  deletePanelProductImage,
  reorderPanelProductImages,
  // Panel — estadísticas
  getPanelStats,
  // Panel — categorías y hero
  listPanelCategories,
  createPanelCategory,
  updatePanelCategory,
  deletePanelCategory,
  reorderPanelCategories,
  listPanelHero,
  createPanelHero,
  updatePanelHero,
  deletePanelHero,
  reorderPanelHero,
  replacePanelHeroImages,
  // Panel — members
  listPanelMembers,
  invitePanelMember,
  resendPanelInvitation,
  revokePanelInvitation,
  updatePanelMemberRole,
  removePanelMember,
  // Console
  listConsoleStores,
  getConsoleStore,
  suspendConsoleStore,
  reactivateConsoleStore,
  deleteConsoleStore,
  listConsoleAudit,
} from "./domain";
export type {
  ApiCallResult,
  ApiContext,
  ConsoleLoginResult,
} from "./domain";
