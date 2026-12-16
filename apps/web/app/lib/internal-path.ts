import { documentUrl } from "@tucatalogo/shared";

const INTERNAL_BASE = "http://internal.invalid";
const UNSAFE_CHARS = /[\\\u0000-\u001f\u007f]/;
const UNSAFE_ENCODED = /%(?:5c|0d|0a)/i;

/**
 * Valida y normaliza un destino interno (pathname + query + hash) para un
 * redirect. Rechaza `//host`, esquemas, backslashes, controles y `..`; además
 * limpia `.data` y `_routes` con el helper compartido.
 */
export function parseInternalPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const target = value.trim();
  if (target.length === 0) return null;
  if (!target.startsWith("/") || target.startsWith("//")) return null;
  if (UNSAFE_CHARS.test(target) || UNSAFE_ENCODED.test(target)) return null;

  const pathPart = target.split(/[?#]/, 1)[0] ?? "";
  if (pathPart.split("/").includes("..")) return null;

  let url: URL;
  try {
    url = new URL(target, INTERNAL_BASE);
  } catch {
    return null;
  }
  if (url.origin !== INTERNAL_BASE) return null;

  const normalized = documentUrl(url);
  return `${normalized.pathname}${normalized.search}${normalized.hash}`;
}
