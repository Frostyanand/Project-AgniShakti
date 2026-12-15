import fs from "fs";
import path from "path";

const CONFIG_DIR = path.join(process.cwd(), "config");
const CONFIG_FILE = path.join(CONFIG_DIR, "local-firebase.json");

export function readLocalConfigFile() {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return null;
    const raw = fs.readFileSync(CONFIG_FILE, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function writeLocalConfigFile(payload) {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
  const existing = readLocalConfigFile() || {};
  const merged = {
    ...existing,
    ...payload,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(merged, null, 2), "utf8");
  return merged;
}

export function getEnvWebConfig() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!apiKey || !projectId) return null;
  return {
    apiKey,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "",
  };
}

export function getEnvServiceAccount() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (!projectId || !clientEmail || !privateKey) return null;
  return {
    projectId,
    clientEmail,
    privateKey: privateKey.replace(/\\n/g, "\n"),
    privateKeyId: process.env.FIREBASE_PRIVATE_KEY_ID || undefined,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
  };
}

export function getResolvedRuntimeState() {
  const fileCfg = readLocalConfigFile();
  const webConfig = fileCfg?.firebaseConfig || getEnvWebConfig();
  const serviceAccount = fileCfg?.serviceAccount || getEnvServiceAccount();
  const mode = fileCfg?.mode || (serviceAccount ? "admin_host" : "unconfigured");

  return {
    mode,
    hubUrl: fileCfg?.hubUrl || "",
    orgId: fileCfg?.orgId || "",
    orgName: fileCfg?.orgName || "",
    orgCode: fileCfg?.orgCode || "",
    firebaseConfig: webConfig,
    serviceAccount,
    hasWebConfig: Boolean(webConfig?.apiKey && webConfig?.projectId),
    hasServiceAccount: Boolean(serviceAccount?.project_id || serviceAccount?.projectId) &&
      Boolean(serviceAccount?.private_key || serviceAccount?.privateKey),
  };
}
