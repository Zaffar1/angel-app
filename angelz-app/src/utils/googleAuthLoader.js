import api from "../api/client";

const GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

let scriptLoadPromise = null;
let cachedClientId = null;

function loadGoogleIdentityScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Sign-In is only available in the browser."));
  }

  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
      if (existing) {
        if (window.google?.accounts?.oauth2) {
          resolve();
          return;
        }
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener(
          "error",
          () => {
            scriptLoadPromise = null;
            reject(new Error("Failed to load Google Sign-In script."));
          },
          { once: true }
        );
        return;
      }

      const script = document.createElement("script");
      script.src = GSI_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptLoadPromise = null;
        reject(new Error("Failed to load Google Sign-In script."));
      };
      document.head.appendChild(script);
    });
  }

  return scriptLoadPromise;
}

export async function resolveGoogleClientId() {
  const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if (envClientId) return envClientId;

  if (cachedClientId) return cachedClientId;

  const { data } = await api.get("/users/google-config");
  const serverClientId = data?.clientId?.trim() || "";
  if (serverClientId) {
    cachedClientId = serverClientId;
  }
  return serverClientId;
}

/**
 * Prompts the Google account chooser popup and resolves with a verified OAuth access token.
 */
export async function requestGoogleAccessToken() {
  const clientId = await resolveGoogleClientId();
  if (!clientId) {
    throw new Error("Google Sign-In is not configured (missing GOOGLE_CLIENT_ID).");
  }

  await loadGoogleIdentityScript();

  if (!window.google?.accounts?.oauth2?.initTokenClient) {
    throw new Error("Google Identity Services did not initialize properly.");
  }

  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "openid email profile",
      callback: (tokenResponse) => {
        if (tokenResponse?.error) {
          reject(
            new Error(
              tokenResponse.error_description ||
                tokenResponse.error ||
                "Google login was cancelled."
            )
          );
          return;
        }
        if (!tokenResponse?.access_token) {
          reject(new Error("Did not receive an access token from Google."));
          return;
        }
        resolve(tokenResponse.access_token);
      },
      error_callback: (err) => {
        const message =
          err?.type === "popup_closed"
            ? "Google sign-in popup was closed."
            : err?.type === "popup_failed_to_open"
              ? "Popup blocked. Please allow popups to sign in with Google."
              : err?.message || "Google sign-in failed.";
        reject(new Error(message));
      },
    });

    tokenClient.requestAccessToken({ prompt: "select_account" });
  });
}
