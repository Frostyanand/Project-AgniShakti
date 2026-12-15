import { NextResponse } from "next/server";
import { updateAlertResponseStatus } from "@/app/backend";

export async function POST(req) {
  try {
    const { alertId, status, notes, updatedBy } = await req.json();
    if (!alertId || !status) {
      return NextResponse.json({ success: false, message: "alertId and status are required" }, { status: 400 });
    }
    const result = await updateAlertResponseStatus({ alertId, status, notes, updatedBy });
    return NextResponse.json(result);
  } catch (error) {
    console.error("[API] /api/alerts/status error:", error.message);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
