import { SERVER_URL } from "./Config";

const LEGACY_UPLOAD_HOSTS = /(?:^|\.)(hostingersite\.com|airoapp\.ai)$/i;

/**
 * Normalize upload/image paths so production uses /uploads/... on the current domain
 * and never sends image requests to legacy Hostinger or GoDaddy preview URLs.
 */
export const getImageUrl = (src) => {
  if (!src || typeof src !== "string") return "";

  const trimmed = src.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return trimmed;

  let normalizedPath = trimmed;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const isUploadPath = parsed.pathname.startsWith("/uploads/");
      const isKnownServerHost =
        LEGACY_UPLOAD_HOSTS.test(parsed.hostname) ||
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "angelzapp.com" ||
        parsed.hostname === "www.angelzapp.com";

      if (isUploadPath && isKnownServerHost) {
        normalizedPath = parsed.pathname;
      } else {
        return trimmed;
      }
    } catch {
      return trimmed;
    }
  }

  const baseUrl = SERVER_URL?.endsWith("/") ? SERVER_URL.slice(0, -1) : SERVER_URL || "";
  const path = normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`;

  return `${baseUrl}${path}`;
};
