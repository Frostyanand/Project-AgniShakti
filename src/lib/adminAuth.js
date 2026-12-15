import admin from "firebase-admin";
import { db } from "@/lib/firebase";
import { isEmailInAdminEnv, normalizeRole } from "@/lib/roles";

/**
 * Verifies the Firebase ID token from Authorization: Bearer <token>
 * and asserts that the caller holds the 'admin' role in Firestore or ADMIN_EMAIL(S).
 */
export async function verifyAdminRequest(req) {
  const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Missing bearer authorization token" };
  }

  const idToken = authHeader.slice("Bearer ".length).trim();
  if (!idToken) {
    return { ok: false, status: 401, error: "Empty bearer token" };
  }

  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    const safeEmail = (decoded.email || "").trim().toLowerCase();
    if (!safeEmail) {
      return { ok: false, status: 403, error: "Authenticated account lacks an email" };
    }

    const userSnap = await db.collection("users").doc(safeEmail).get();
    const dbRole = userSnap.exists ? normalizeRole(userSnap.data()?.role) : null;
    const isAdmin = dbRole === "admin" || isEmailInAdminEnv(safeEmail);

    if (!isAdmin) {
      return { ok: false, status: 403, error: "Administrator privileges required" };
    }

    return { ok: true, email: safeEmail, uid: decoded.uid };
  } catch (err) {
    return { ok: false, status: 401, error: `Invalid token: ${err.message}` };
  }
}
