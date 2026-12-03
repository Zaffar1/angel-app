import axios from "axios";
import { store } from "../app/store";
import { clearCredentials } from "../features/auth/authSlice";
import { queryClient } from "../app/queryClient";
import { API_URL } from "../utils/envConfig";
import { getUserTimeZone } from "../utils/dateUtils";

// Ensure baseURL ends with /api without duplicating if API_URL already has /api
const baseURL = API_URL.endsWith("/api") ? API_URL : `${API_URL}/api`;

const api = axios.create({
  baseURL,
  withCredentials: true,
});

// Deduplicate concurrent identical GET requests per auth token
const pendingGetRequests = new Map();
const originalGet = api.get.bind(api);

export function clearPendingGetRequests() {
  pendingGetRequests.clear();
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers["X-Timezone"] = getUserTimeZone();
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      clearPendingGetRequests();
      queryClient.clear();
      localStorage.removeItem("token");
      store.dispatch(clearCredentials());
    }
    return Promise.reject(err);
  }
);

api.get = function (url, config = {}) {
  const explicitAuth = config?.headers?.Authorization;
  const activeToken = explicitAuth || localStorage.getItem("token") || "anon";
  const key = `${activeToken}:${url}?${JSON.stringify(config.params || {})}`;
  if (pendingGetRequests.has(key)) {
    return pendingGetRequests.get(key);
  }

  const promise = originalGet(url, config).finally(() => {
    pendingGetRequests.delete(key);
  });

  pendingGetRequests.set(key, promise);
  return promise;
};

export default api;

