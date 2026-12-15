import { NextResponse } from "next/server";
import { getUserByEmail } from "@/app/backend";

export async function POST(req) {
  try {
    const { email } = await req.json();
    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }
    const user = await getUserByEmail(email);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, user });
  } catch (err) {
    console.error("[API] /api/auth/login error:", err.message);
    return NextResponse.json({ error: "Failed to login" }, { status: 500 });
  }
}
