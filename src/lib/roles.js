/**
 * Canonical role helpers bridging legacy Firestore values ("owner", "provider")
 * and explicit role constants consistently across frontend, APIs, and middleware.
 */

export function normalizeRole(role) {
  const raw = String(role || "").trim().toLowerCase();
  if (raw === "admin") return "admin";
  if (raw === "provider" || raw === "responder") return "provider";
  return "owner";
}

export function getDashboardPathForRole(role) {
  const canonical = normalizeRole(role);
  if (canonical === "admin") return "/admin";
  if (canonical === "provider") return "/provider/dashboard";
  return "/owner-dashboard";
}

export function isEmailInAdminEnv(email) {
  if (!email) return false;
  const safe = email.trim().toLowerCase();
  const rawList = [process.env.ADMIN_EMAIL, process.env.ADMIN_EMAILS]
    .filter(Boolean)
    .join(",");
  if (!rawList) return false;
  return rawList
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(safe);
}
