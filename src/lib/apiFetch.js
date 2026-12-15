import { getClientAuth } from "@/lib/firebaseClient";

let cachedHubUrl = null;
let hubLoadedPromise = null;

export function setActiveHubUrl(url) {
  cachedHubUrl = url ? String(url).trim().replace(/\/+$/, "") : "";
}

async function resolveHubUrl() {
  if (cachedHubUrl !== null) return cachedHubUrl;
  if (!hubLoadedPromise) {
    hubLoadedPromise = fetch("/api/config/firebase")
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        cachedHubUrl = cfg?.mode === "remote_member" && cfg?.hubUrl ? cfg.hubUrl.replace(/\/+$/, "") : "";
        return cachedHubUrl;
      })
      .catch(() => {
        cachedHubUrl = "";
        return "";
      });
  }
  return hubLoadedPromise;
}

/**
 * Unified fetch wrapper for AgniShakti client components:
 * - Locally hosted/Hub nodes call `/api/...` on the local Next.js server.
 * - Remote User/Responder nodes forward `/api/...` directly to the Organization Hub over HTTPS.
 * - Attaches the signed Firebase ID token in `Authorization: Bearer <token>` when signed in.
 */
export async function apiFetch(path, options = {}) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const isLocalConfigPath = cleanPath.startsWith("/api/config/");
  const hubUrl = isLocalConfigPath ? "" : await resolveHubUrl();
  const targetUrl = hubUrl ? `${hubUrl}${cleanPath}` : cleanPath;

  const headers = new Headers(options.headers || {});
  const auth = getClientAuth();
  if (auth?.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      if (token && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    } catch {
      // Non-fatal if token fetch races signout
    }
  }

  return fetch(targetUrl, { ...options, headers });
}
