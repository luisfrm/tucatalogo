/**
 * Returns exact lowercase Better Auth verification identifiers for an email.
 * Never use `LIKE '%email%'` when purging `store_verifications`.
 */
export function storeVerificationIdentifiers(email: string): [string, string, string] {
  const normalized = email.trim().toLowerCase();
  return [normalized, `email:${normalized}`, `verify-email:${normalized}`];
}
