import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import { listOrgOverviewForAdmin, updateOrganizationSettings } from "@/app/backend";

export async function GET(req) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const data = await listOrgOverviewForAdmin(auth.orgId);
    return NextResponse.json({ success: true, ...data });
  } catch (err) {
    console.error("[API] /api/admin/overview GET error:", err.message);
    return NextResponse.json({ error: "Failed to load organization overview" }, { status: 500 });
  }
}

export async function PATCH(req) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { name, accessMode } = await req.json();
    const res = await updateOrganizationSettings(auth.orgId, { name, accessMode });
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json({ error: err.message || "Update failed" }, { status: 400 });
  }
}
