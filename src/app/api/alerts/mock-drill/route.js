import { NextResponse } from "next/server";
import { createPendingAlert, confirmAndSendAlerts } from "@/app/backend";

export async function POST(req) {
  try {
    const { houseId, cameraId, className = "fire", immediate = false } = await req.json();
    if (!houseId) {
      return NextResponse.json({ success: false, message: "houseId is required for mock drill" }, { status: 400 });
    }

    // Attempt to pull latest snapshot from Python AI backend if available, else fallback to sample fire frame
    let imageId = null;
    const pythonUrl = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";
    if (cameraId) {
      try {
        const res = await fetch(`${pythonUrl}/latest_snapshot/${encodeURIComponent(cameraId)}`, {
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
          const snapData = await res.json();
          if (snapData.imageId) imageId = snapData.imageId;
        }
      } catch {
        // Fallback snapshot handled inside createPendingAlert
      }
    }

    const created = await createPendingAlert({
      cameraId: cameraId || `drill_${houseId}`,
      houseId,
      className,
      confidence: 0.99,
      bbox: [180, 120, 460, 380],
      timestamp: new Date().toISOString(),
      imageId,
      isMockDrill: true,
    });

    if (immediate) {
      await confirmAndSendAlerts(created.alertId);
    }

    return NextResponse.json({ success: true, ...created }, { status: 201 });
  } catch (error) {
    console.error("[API] /api/alerts/mock-drill error:", error.message);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
