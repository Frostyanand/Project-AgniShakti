import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import { listAllAccountsAndStations } from "@/app/backend";

export async function GET(req) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const data = await listAllAccountsAndStations();
    return NextResponse.json({ success: true, ...data });
  } catch (err) {
    console.error("[API] /api/admin/overview error:", err.message);
    return NextResponse.json({ error: "Failed to load admin overview" }, { status: 500 });
  }
}
