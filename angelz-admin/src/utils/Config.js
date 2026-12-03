import axios from "axios";
import { store } from "../store/store";
import { logout, loading } from "../store/authSlice";
import { getUserTimeZone } from "./dateUtils";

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

const rawBaseUrl = isProduction
  ? resolveRelativePath(
      import.meta.env.VITE_API_URL_PRODUCTION,
      resolveRelativePath(import.meta.env.VITE_API_URL, "/api")
    )
  : import.meta.env.VITE_API_URL_LOCAL ||
    import.meta.env.VITE_API_URL ||
    "http://localhost:5000/api";

// Normalize base URL: strip any trailing slash or accidental trailing /api
const cleanBaseUrl = rawBaseUrl.replace(/\/+$/, "").replace(/\/api$/, "");

export const SERVER_URL = cleanBaseUrl;

const API = axios.create({
  baseURL: `${cleanBaseUrl}/api`,
});

API.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("adminToken");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    config.headers["X-Timezone"] = getUserTimeZone();
    store.dispatch(loading(true));
    return config;
  },
  (error) => {
    store.dispatch(loading(false));
    return Promise.reject(error);
  }
);

API.interceptors.response.use(
  (response) => {
    store.dispatch(loading(false));
    return response;
  },
  (error) => {
    store.dispatch(loading(false));

    if (error.response && error.response.status === 401) {
      store.dispatch(logout());
    }

    return Promise.reject(error);
  }
);

export default API;
