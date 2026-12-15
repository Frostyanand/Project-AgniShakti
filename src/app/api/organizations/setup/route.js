import { NextResponse } from "next/server";
import { createOrganizationAndAdmin } from "@/app/backend";

export async function POST(req) {
  try {
    const { orgName, accessMode, adminName, adminEmail, adminPassword, skipAuthCreate } = await req.json();
    if (!orgName || !adminEmail || (!skipAuthCreate && !adminPassword)) {
      return NextResponse.json(
        { error: "Organization name and admin credentials are required." },
        { status: 400 }
      );
    }

    const res = await createOrganizationAndAdmin({
      orgName,
      accessMode,
      adminName,
      adminEmail,
      adminPassword,
      skipAuthCreate: Boolean(skipAuthCreate),
    });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    const msg = err?.message || "Failed to initialize organization";
    const status = msg.includes("already registered") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
