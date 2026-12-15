import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import {
  createProviderWithCredentials,
  deleteProviderStation,
  updateProviderPassword,
} from "@/app/backend";

export async function POST(req) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const {
      email,
      password,
      officerName,
      stationName,
      stationAddress,
      stationPhone,
      coords,
    } = await req.json();

    if (
      !email ||
      !password ||
      !stationName ||
      !stationAddress ||
      !stationPhone ||
      coords?.lat == null ||
      coords?.lng == null
    ) {
      return NextResponse.json(
        { error: "All station fields, coordinates, email, and initial password are required." },
        { status: 400 }
      );
    }

    const result = await createProviderWithCredentials({
      email,
      password,
      officerName,
      stationName,
      stationAddress,
      stationPhone,
      coords,
    });
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (err) {
    const msg = err?.message || "Failed to provision provider";
    const status = msg.includes("already registered") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function PATCH(req) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { email, password } = await req.json();
    if (!email || !password) {
      return NextResponse.json({ error: "email and new password are required" }, { status: 400 });
    }
    const result = await updateProviderPassword(email, password);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err.message || "Password reset failed" }, { status: 400 });
  }
}

export async function DELETE(req) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { email, stationId } = await req.json();
    if (!email) {
      return NextResponse.json({ error: "email is required" }, { status: 400 });
    }
    await deleteProviderStation({ email, stationId });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message || "Delete failed" }, { status: 400 });
  }
}
