import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import { createOrgPropertyUser, deleteOrgMember, updateOrgMemberPassword } from "@/app/backend";

export async function POST(req) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { email, password, name, whatsappNumber, address, coords, monitorPassword } = await req.json();
    if (!email || !password || !name || !address) {
      return NextResponse.json(
        { error: "Name, email, initial password, and property address are required." },
        { status: 400 }
      );
    }

    const result = await createOrgPropertyUser({
      orgId: auth.orgId,
      email,
      password,
      name,
      whatsappNumber,
      address,
      coords,
      monitorPassword,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err?.message || "Failed to provision property user";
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
