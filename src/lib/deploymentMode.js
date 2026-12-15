/**
 * Deployment mode detection:
 * - On Vercel (VERCEL=1 or NEXT_PUBLIC_SITE_MODE=marketing), AgniShakti renders ONLY
 *   the commercial product landing page and directs users via "Get AgniShakti" to GitHub.
 * - Locally cloned instances run the full multi-tenant application (auth, setup, admin,
 *   owner monitoring, responder command, and local AI detection).
 */
export function isMarketingOnlyMode() {
  if (process.env.NEXT_PUBLIC_ENABLE_FULL_APP === "true") return false;
  if (process.env.NEXT_PUBLIC_SITE_MODE === "marketing") return true;
  if (process.env.VERCEL === "1" || process.env.NEXT_PUBLIC_IS_VERCEL === "1") return true;
  return false;
}

export function getGithubRepoUrl() {
  return process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com/Frostyanand/Project-AgniShakti";
}
