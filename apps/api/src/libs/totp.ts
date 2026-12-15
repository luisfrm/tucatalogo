/**
 * Helpers for standard RFC 6238 / RFC 4648 TOTP secrets and otpauth URIs.
 *
 * Better Auth's built-in generator produces a 32-byte UTF-8 string (52 Base32
 * characters) and builds `totpURI` with `URLSearchParams` (which encodes spaces
 * as `+`). Standard 20-byte (160-bit, 32-char Base32) secrets with clean
 * percent-encoded ASCII `issuer` and explicit `algorithm=SHA1` work reliably
 * across Microsoft Authenticator (QR and manual entry), Google Authenticator,
 * 1Password, Bitwarden, and Aegis.
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Encodes raw bytes as uppercase RFC 4648 Base32 without padding. */
export function encodeBase32(bytes: Uint8Array): string {
  let result = "";
  let buffer = 0;
  let bits = 0;

  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += BASE32_ALPHABET[(buffer >> bits) & 0x1f];
    }
  }

  if (bits > 0) {
    result += BASE32_ALPHABET[(buffer << (5 - bits)) & 0x1f];
  }

  return result;
}

/** Generates a standard 160-bit (20-byte = 32-char Base32) TOTP secret. */
export function generateBase32TotpSecret(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return encodeBase32(bytes);
}

/** Builds a canonical RFC 6238 `otpauth://totp/...` provisioning URI. */
export function buildOtpAuthUri(options: {
  issuer: string;
  account: string;
  secret: string;
  digits?: number;
  period?: number;
}): string {
  const digits = options.digits ?? 6;
  const period = options.period ?? 30;
  const issuer = encodeURIComponent(options.issuer);
  const account = encodeURIComponent(options.account);

  return (
    `otpauth://totp/${issuer}:${account}` +
    `?secret=${options.secret}&issuer=${issuer}&algorithm=SHA1&digits=${digits}&period=${period}`
  );
}
