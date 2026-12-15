import { NextResponse } from "next/server";
import { listPublicOrganizations } from "@/app/backend";
import { db } from "@/lib/firebase";

export async function GET() {
  if (!db) {
    return NextResponse.json({ success: true, organizations: [] });
  }
  try {
    const organizations = await listPublicOrganizations();
    return NextResponse.json({ success: true, organizations });
  } catch (err) {
    console.error("[API] /api/organizations/public error:", err.message);
    return NextResponse.json({ error: "Failed to list public organizations" }, { status: 500 });
  }
}
