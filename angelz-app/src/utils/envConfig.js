// src/utils/envConfig.js
const isProduction = import.meta.env.MODE === "production";

// In production, only honor relative paths so host-level preview env vars cannot hijack requests
const resolveRelativePath = (value, fallback) => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
      return trimmed;
    }
  }
  return fallback;
};

export const BASE_URL = isProduction
  ? resolveRelativePath(import.meta.env.VITE_BASE_URL_PRODUCTION, "/")
  : (import.meta.env.VITE_BASE_URL_LOCAL || "/");

const rawApiUrl = isProduction
  ? resolveRelativePath(
      import.meta.env.VITE_API_URL_PRODUCTION,
      resolveRelativePath(import.meta.env.VITE_API_URL, "/api")
    )
  : (import.meta.env.VITE_API_URL_LOCAL || import.meta.env.VITE_API_URL || "http://localhost:5000/api");

// Standardize API_URL: strip any trailing slash
export const API_URL = (rawApiUrl || "/api").replace(/\/+$/, "") || "/api";

// Server root URL without /api (for static uploads or socket connections)
export const SERVER_URL = API_URL.replace(/\/api$/, "");
