import { NextResponse } from "next/server";
import { isMarketingOnlyMode } from "@/lib/deploymentMode";

const LOCAL_ONLY_PREFIXES = [
  "/login",
  "/signin",
  "/setup",
  "/admin",
  "/owner-dashboard",
  "/owner",
  "/provider",
];

function applyCorsHeaders(res) {
  res.headers.set("Access-Control-Allow-Origin", "*");
  res.headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, x-provider-secret");
  return res;
}

export function middleware(req) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (req.method === "OPTIONS") {
      return applyCorsHeaders(new NextResponse(null, { status: 204 }));
    }
    return applyCorsHeaders(NextResponse.next());
  }

  if (isMarketingOnlyMode()) {
    const isBlockedOnVercel = LOCAL_ONLY_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
    if (isBlockedOnVercel) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*",
    "/login/:path*",
    "/signin/:path*",
    "/setup/:path*",
    "/admin/:path*",
    "/owner-dashboard/:path*",
    "/owner/:path*",
    "/provider/:path*",
  ],
};
