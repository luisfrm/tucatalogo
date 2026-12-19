export const STORE_VERIFICATION_PREFIX = "store:";
export const EMAIL_VERIFICATION_PREFIX = "email:";
export const VERIFY_EMAIL_VERIFICATION_PREFIX = "verify-email:";

/**
 * Canonical per-store prefix for `store_verifications.identifier` rows so
 * pending resets and email verifications for the same address never collide
 * across stores (E05, issue #129).
 */
export function storeVerificationPrefix(storeId: string): string {
  return `${STORE_VERIFICATION_PREFIX}${storeId}:`;
}

/** Prefixes a Better Auth verification identifier with the owning store scope. */
export function scopeStoreVerificationIdentifier(storeId: string, identifier: string): string {
  const prefix = storeVerificationPrefix(storeId);
  return identifier.startsWith(prefix) ? identifier : `${prefix}${identifier}`;
}

/** Removes the store scope prefix before returning a verification row to Better Auth. */
export function unscopeStoreVerificationIdentifier(storeId: string, identifier: string): string {
  const prefix = storeVerificationPrefix(storeId);
  return identifier.startsWith(prefix) ? identifier.slice(prefix.length) : identifier;
}

/**
 * Returns exact lowercase legacy (unprefixed) Better Auth verification
 * identifiers for an email. Never use `LIKE '%email%'` when purging
 * `store_verifications`.
 */
export function storeVerificationIdentifiers(email: string): [string, string, string] {
  const normalized = email.trim().toLowerCase();
  return [
    normalized,
    `${EMAIL_VERIFICATION_PREFIX}${normalized}`,
    `${VERIFY_EMAIL_VERIFICATION_PREFIX}${normalized}`,
  ];
}

/**
 * Returns exact lowercase store-scoped Better Auth verification identifiers
 * for `(storeId, email)`.
 */
export function scopedStoreVerificationIdentifiers(
  storeId: string,
  email: string,
): [string, string, string] {
  const prefix = storeVerificationPrefix(storeId).toLowerCase();
  const [plain, emailPrefixed, verifyPrefixed] = storeVerificationIdentifiers(email);
  return [`${prefix}${plain}`, `${prefix}${emailPrefixed}`, `${prefix}${verifyPrefixed}`];
}
