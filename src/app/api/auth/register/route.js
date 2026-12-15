import { NextResponse } from "next/server";
import { getUserByEmail, registerUser } from "@/app/backend";
import { normalizeRole } from "@/lib/roles";

export async function POST(req) {
  try {
    const { email, name } = await req.json();
    if (!email || !name) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // Never allow overwriting an existing provider or admin via public signup
    const existing = await getUserByEmail(email);
    if (existing) {
      const existingRole = normalizeRole(existing.role);
      if (existingRole !== "owner") {
        return NextResponse.json(
          { error: `Email already belongs to a ${existingRole} account` },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: true, user: existing });
    }

    // Public registration strictly creates property owners ('owner')
    const user = await registerUser({ email, name, role: "owner" });
    return NextResponse.json({ success: true, user });
  } catch (err) {
    console.error("[API] /api/auth/register error:", err.message);
    return NextResponse.json({ error: "Failed to register user" }, { status: 500 });
  }
}
