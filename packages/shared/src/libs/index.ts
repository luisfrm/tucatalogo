export {
  normalizeSlugInput,
  isValidSlugFormat,
  getSlugRejectionReason,
} from "./slug";
export type { SlugRejectionReason } from "./slug";

export {
  CURRENCY_MINOR_EXPONENT,
  minorUnitsToMajor,
  formatPriceMinor,
} from "./price";

export {
  calculateCartTotalMinor,
  buildCartWhatsappMessage,
  buildCartWhatsappUrl,
} from "./cart-whatsapp";
export type {
  CartWhatsappItem,
  CartWhatsappMessageInput,
  CartWhatsappUrlInput,
} from "./cart-whatsapp";

export {
  BASE_PERMISSIONS_POLICY,
  PRODUCTION_HSTS,
  withSecurityHeaders,
} from "./security-headers";
export type {
  SecurityHeadersOptions,
  SecurityHeadersSurface,
} from "./security-headers";

export {
  documentPath,
  documentPathname,
  documentUrl,
  normalizeDocumentPathname,
} from "./document-path";

export { absoluteUrl, socialMetaDescriptors } from "./social-meta";
export type {
  SocialImage,
  SocialMeta,
  SocialMetaDescriptor,
  SocialMetaTag,
} from "./social-meta";

export {
  DEFAULT_NAVIGATION_DELAY_MS,
  resolveNavigationFlags,
  scheduleNavigationPending,
} from "./navigation-pending";
export type { NavigationFlags, NavigationFlagsInput } from "./navigation-pending";

export {
  DETAIL_FIELD_ALIASES,
  ERROR_COPY,
  OTP_COOLDOWN_SECONDS,
  REASON_FIELDS,
  SUCCESS_COPY,
  defaultErrorCopy,
  reasonField,
  resolveConsoleApiError,
  resolveErrorCopy,
  resolveFieldErrors,
  resolveSignupApiError,
  resolveSlugCheckCopy,
  resolveSuccessCopy,
} from "./error-copy";
export type {
  ConsoleApiErrorShape,
  ErrorCopyApp,
  FieldErrorDetail,
  ResolveErrorCopyOptions,
  ResolveFieldErrorsInput,
  SignupApiErrorDescription,
  SignupApiErrorLike,
} from "./error-copy";

export {
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  ROLE_PERMISSIONS,
  allowedModules,
  can,
  canRead,
  canWrite,
} from "./permissions";
export type {
  PermissionAction,
  PermissionModule,
  RolePermissionMatrix,
} from "./permissions";
