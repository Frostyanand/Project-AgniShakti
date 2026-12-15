import { NextResponse } from "next/server";
import { createPendingAlert, checkActiveAlert } from "@/app/backend";

export async function POST(req) {
  try {
    const body = await req.json();
    const activeAlert = await checkActiveAlert(body.cameraId);
    if (activeAlert) {
      return NextResponse.json(
        { success: false, message: "An alert is already active for this camera." },
        { status: 429 }
      );
    }
    const created = await createPendingAlert(body);
    return NextResponse.json({ success: true, alertId: created.alertId, status: created.status }, { status: 201 });
  } catch (error) {
    console.error("[API] /api/alerts/client-trigger error:", error.message);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
