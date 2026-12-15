import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import { createOrgResponder } from "@/app/backend";

export async function POST(request) {
  const auth = await verifyAdminRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { email, password, name, unitName, stationName, stationPhone } = await request.json();
    if (!email || !password || (!name && !unitName && !stationName)) {
      return NextResponse.json({ error: "Missing required responder fields" }, { status: 400 });
    }
    const result = await createOrgResponder({
      orgId: auth.orgId,
      email,
      password,
      name: name || stationName,
      unitName: unitName || stationName || name,
      phone: stationPhone || "",
      whatsappNumber: stationPhone || "",
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Provisioning failed" }, { status: 400 });
  }
}
