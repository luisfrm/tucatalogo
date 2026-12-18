export const EMAIL_VERIFICATION_PREFIX = "email:";
export const VERIFY_EMAIL_VERIFICATION_PREFIX = "verify-email:";

/**
 * Returns exact lowercase Better Auth verification identifiers for an email.
 * Never use `LIKE '%email%'` when purging `store_verifications`.
 */
export function storeVerificationIdentifiers(email: string): [string, string, string] {
  const normalized = email.trim().toLowerCase();
  return [
    normalized,
    `${EMAIL_VERIFICATION_PREFIX}${normalized}`,
    `${VERIFY_EMAIL_VERIFICATION_PREFIX}${normalized}`,
  ];
}
