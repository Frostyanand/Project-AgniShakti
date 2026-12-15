import { initializeApp, getApps } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

const envFirebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

let app = null;
let auth = null;
let googleProvider = null;

export function initClientFirebase(customConfig = null) {
  const cfg = customConfig && customConfig.apiKey && customConfig.projectId ? customConfig : envFirebaseConfig;
  if (!cfg?.apiKey || !cfg?.projectId) return { app: null, auth: null, googleProvider: null };

  try {
    if (!getApps().length) {
      app = initializeApp(cfg);
    } else {
      app = getApps()[0];
      // If a user uploaded a different Firebase project config dynamically, create a named/reloaded instance cleanly
      if (customConfig && app.options?.projectId !== cfg.projectId) {
        const existingNamed = getApps().find((a) => a.name === `org-${cfg.projectId}`);
        app = existingNamed || initializeApp(cfg, `org-${cfg.projectId}`);
      }
    }
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
  } catch (error) {
    console.error("Failed to initialize Firebase client:", error);
  }
  return { app, auth, googleProvider };
}

initClientFirebase();

export function getClientAuth() {
  return auth;
}

export { app, auth, googleProvider };
