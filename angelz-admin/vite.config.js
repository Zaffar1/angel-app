import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());

  const rawLocalApi = env.VITE_API_URL_LOCAL || "http://localhost:5000";
  const serverUrl = /^https?:\/\//i.test(rawLocalApi)
    ? rawLocalApi.replace(/\/+$/, "").replace(/\/api$/, "")
    : "http://localhost:5000";

  return {
    plugins: [react()],

    base: mode === "production"
      ? "/admin/"
      : (env.VITE_BASE_URL_LOCAL || "/"),

    server: {
      proxy: {
        "/api": {
          target: serverUrl,
          changeOrigin: true,
          secure: false,
        },
        "/uploads": {
          target: serverUrl,
          changeOrigin: true,
          secure: false,
        },
      },
    },
  };
});
