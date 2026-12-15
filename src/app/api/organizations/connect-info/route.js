import { NextResponse } from "next/server";
import { getDb } from "@/lib/firebase";
import { getResolvedRuntimeState } from "@/lib/runtimeConfig";

/**
 * Public non-secret endpoint served by an Organization's Hub Server so remote User/Responder
 * laptops can connect cleanly using only the Org Hub URL (without any Service Account private key).
 */
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const requestedOrg = searchParams.get("orgId") || "";

  const state = getResolvedRuntimeState();
  if (!state.firebaseConfig?.apiKey || !state.firebaseConfig?.projectId) {
    return NextResponse.json({ error: "Organization Firebase Web Config not configured on Hub" }, { status: 404 });
  }

  let orgSummary = null;
  const firestore = getDb();
  if (firestore) {
    try {
      if (requestedOrg) {
        const doc = await firestore.collection("organizations").doc(requestedOrg).get();
        if (doc.exists) orgSummary = doc.data();
      } else {
        const snap = await firestore.collection("organizations").limit(2).get();
        if (snap.size === 1) {
          orgSummary = snap.docs[0].data();
        }
      }
    } catch {
      // Non-fatal metadata lookup
    }
  }

  return NextResponse.json({
    ok: true,
    orgId: orgSummary?.orgId || state.orgId || "",
    orgName: orgSummary?.name || state.orgName || "",
    orgCode: orgSummary?.orgCode || state.orgCode || "",
    accessMode: orgSummary?.accessMode || null,
    firebaseConfig: {
      apiKey: state.firebaseConfig.apiKey,
      authDomain: state.firebaseConfig.authDomain,
      projectId: state.firebaseConfig.projectId,
      storageBucket: state.firebaseConfig.storageBucket,
      messagingSenderId: state.firebaseConfig.messagingSenderId,
      appId: state.firebaseConfig.appId,
    },
  });
}
