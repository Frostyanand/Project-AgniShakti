import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import {
  createOrgResponder,
  deleteOrgMember,
  updateOrgMemberPassword,
} from "@/app/backend";

export async function POST(req) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { email, password, name, unitName, phone, whatsappNumber } = await req.json();
    if (!email || !password || (!name && !unitName)) {
      return NextResponse.json(
        { error: "Responder email, password, and name/unit are required." },
        { status: 400 }
      );
    }

    const result = await createOrgResponder({
      orgId: auth.orgId,
      email,
      password,
      name,
      unitName,
      phone,
      whatsappNumber,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err?.message || "Failed to provision responder";
    return NextResponse.json({ error: msg }, { status: msg.includes("already") ? 409 : 400 });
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
      return NextResponse.json({ error: "email and password required" }, { status: 400 });
    }
    const result = await updateOrgMemberPassword({ orgId: auth.orgId, email, newPassword: password });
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
    const { email } = await req.json();
    if (!email) {
      return NextResponse.json({ error: "email required" }, { status: 400 });
    }
    await deleteOrgMember({ orgId: auth.orgId, email });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message || "Delete failed" }, { status: 400 });
  }
}
