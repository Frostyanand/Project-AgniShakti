import * as admin from "firebase-admin";
import { getResolvedRuntimeState } from "@/lib/runtimeConfig";

let cachedKeySignature = null;

/**
 * Ensures Firebase Admin SDK is initialized from either config/local-firebase.json
 * or .env.local, hot-reloading automatically when new credentials are uploaded.
 */
export function ensureFirebaseAdmin() {
  const { serviceAccount } = getResolvedRuntimeState();
  if (!serviceAccount) return null;

  const projectId = serviceAccount.project_id || serviceAccount.projectId;
  const clientEmail = serviceAccount.client_email || serviceAccount.clientEmail;
  const privateKeyRaw = serviceAccount.private_key || serviceAccount.privateKey;
  if (!projectId || !clientEmail || !privateKeyRaw) return null;

  const privateKey = privateKeyRaw.replace(/\\n/g, "\n");
  const sig = `${projectId}:${clientEmail}:${privateKey.slice(-24)}`;

  if (admin.apps.length && cachedKeySignature === sig) {
    return admin.app();
  }

  let appInstance = admin.apps.find((a) => a.name === sig);
  if (!appInstance) {
    const appName = !admin.apps.length ? "[DEFAULT]" : sig;
    appInstance = admin.initializeApp(
      {
        credential: admin.credential.cert({
          projectId,
          privateKeyId: serviceAccount.private_key_id || serviceAccount.privateKeyId,
          privateKey,
          clientEmail,
        }),
        storageBucket: serviceAccount.storageBucket || `${projectId}.firebasestorage.app`,
      },
      appName === "[DEFAULT]" ? undefined : appName
    );
  }
  cachedKeySignature = sig;
  return appInstance;
}

export function getAdminApp() {
  return ensureFirebaseAdmin();
}

export function getDb() {
  const app = ensureFirebaseAdmin();
  return app ? admin.firestore(app) : null;
}

export function getAdminAuth() {
  const app = ensureFirebaseAdmin();
  return app ? admin.auth(app) : null;
}

// Dynamic Proxy so existing `db.collection(...)` callers hot-switch cleanly after /setup uploads
const db = new Proxy(
  {},
  {
    get(_target, prop) {
      const firestore = getDb();
      if (!firestore) return undefined;
      const val = firestore[prop];
      return typeof val === "function" ? val.bind(firestore) : val;
    },
  }
);

const FieldValue = admin.firestore.FieldValue;
const Timestamp = admin.firestore.Timestamp;

export { db, FieldValue, Timestamp };
