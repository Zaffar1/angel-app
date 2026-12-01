import { SERVER_URL } from "./envConfig";

const LEGACY_UPLOAD_HOSTS = /(?:^|\.)(hostingersite\.com|airoapp\.ai)$/i;

export const getImageUrl = (src) => {
  if (!src) return null;
  if (src instanceof File) return URL.createObjectURL(src);
  if (typeof src === "string") {
    const trimmed = src.trim();
    if (!trimmed) return null;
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

    // Use SERVER_URL (root without /api for static assets like /uploads)
    const baseUrl = SERVER_URL?.endsWith("/") ? SERVER_URL.slice(0, -1) : SERVER_URL || "";
    const path = normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`;

    return `${baseUrl}${path}`;
  }
  return null;
};

