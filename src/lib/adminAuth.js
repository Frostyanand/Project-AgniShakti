import { getAdminAuth, getDb } from "@/lib/firebase";
import { normalizeRole } from "@/lib/roles";

/**
 * Verifies the Firebase ID token from Authorization: Bearer <token>
 * and asserts that the caller holds the 'admin' role scoped to an organization.
 */
export async function verifyAdminRequest(req) {
  const firestore = getDb();
  const auth = getAdminAuth();
  if (!firestore || !auth) {
    return { ok: false, status: 503, error: "Firebase backend is not configured" };
  }

  const authHeader = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Missing bearer authorization token" };
  }

  const idToken = authHeader.slice("Bearer ".length).trim();
  if (!idToken) {
    return { ok: false, status: 401, error: "Empty bearer token" };
  }

  try {
    const decoded = await auth.verifyIdToken(idToken);
    const safeEmail = (decoded.email || "").trim().toLowerCase();
    if (!safeEmail) {
      return { ok: false, status: 403, error: "Authenticated account lacks an email" };
    }

    const userSnap = await firestore.collection("users").doc(safeEmail).get();
    if (!userSnap.exists) {
      return { ok: false, status: 403, error: "Account profile not found" };
    }

    const userData = userSnap.data();
    const dbRole = normalizeRole(userData?.role);
    if (dbRole !== "admin") {
      return { ok: false, status: 403, error: "Organization administrator privileges required" };
    }

    if (!userData?.orgId) {
      return { ok: false, status: 403, error: "Admin account is not linked to an organization" };
    }

    return { ok: true, email: safeEmail, uid: decoded.uid, orgId: userData.orgId };
  } catch (err) {
    return { ok: false, status: 401, error: `Invalid token: ${err.message}` };
  }
}
