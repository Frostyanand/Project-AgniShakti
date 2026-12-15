import { NextResponse } from "next/server";
import { joinPublicOrganizationAsUser } from "@/app/backend";

export async function POST(req) {
  try {
    const body = await req.json();
    const {
      orgIdentifier,
      email,
      password,
      name,
      whatsappNumber,
      address,
      coords,
      monitorPassword,
      skipAuthCreate,
    } = body;

    if (!orgIdentifier || !email || (!skipAuthCreate && !password) || !address) {
      return NextResponse.json(
        { error: "Organization, email, password, and property address are required." },
        { status: 400 }
      );
    }

    const result = await joinPublicOrganizationAsUser({
      orgIdentifier,
      email,
      password,
      name,
      whatsappNumber,
      address,
      coords,
      monitorPassword,
      skipAuthCreate: Boolean(skipAuthCreate),
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err?.message || "Failed to join organization";
    const status = msg.includes("private") ? 403 : msg.includes("already exists") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
