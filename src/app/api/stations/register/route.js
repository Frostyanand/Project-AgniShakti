import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import { createProviderWithCredentials } from "@/app/backend";

export async function POST(request) {
  try {
    const auth = await verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const { email, password, officerName, name, stationName, stationAddress, stationPhone, coords } = body;
    if (!email || !password || !stationName || !stationAddress || !stationPhone || coords?.lat == null || coords?.lng == null) {
      return NextResponse.json(
        { error: "Missing required fields for station provisioning" },
        { status: 400 }
      );
    }

    const result = await createProviderWithCredentials({
      email,
      password,
      officerName: officerName || name || stationName,
      stationName,
      stationAddress,
      stationPhone,
      coords,
    });
    return NextResponse.json({
      success: true,
      ...result,
      message: "Fire station and login credentials provisioned",
    });
  } catch (error) {
    console.error("[API] /api/stations/register error:", error.message);
    return NextResponse.json(
      { error: error.message || "Failed to provision station" },
      { status: 400 }
    );
  }
}
