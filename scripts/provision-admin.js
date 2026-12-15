/**
 * Utility script to create or promote a system Admin account in Firebase Auth + Firestore.
 * Usage: node scripts/provision-admin.js <email> <password> [name]
 */
const fs = require("fs");
const path = require("path");
const admin = require("firebase-admin");

const [, , emailArg, passwordArg, ...nameParts] = process.argv;
if (!emailArg || !passwordArg || passwordArg.length < 6) {
  console.error("Usage: node scripts/provision-admin.js <email> <password(min 6 chars)> [Display Name]");
  process.exit(1);
}

const envPath = path.join(process.cwd(), ".env.local");
const env = {};
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    let val = line.slice(i + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    env[line.slice(0, i).trim()] = val;
  }
}

admin.initializeApp({
  credential: admin.credential.cert({
    projectId: env.FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
    clientEmail: env.FIREBASE_CLIENT_EMAIL || process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: (env.FIREBASE_PRIVATE_KEY || process.env.FIREBASE_PRIVATE_KEY).replace(/\\n/g, "\n"),
  }),
});

(async () => {
  const safeEmail = emailArg.trim().toLowerCase();
  const displayName = nameParts.join(" ").trim() || "System Administrator";

  try {
    const existing = await admin.auth().getUserByEmail(safeEmail);
    await admin.auth().updateUser(existing.uid, {
      password: passwordArg,
      displayName,
      emailVerified: true,
    });
  } catch (err) {
    if (err.code === "auth/user-not-found") {
      await admin.auth().createUser({
        email: safeEmail,
        password: passwordArg,
        displayName,
        emailVerified: true,
      });
    } else {
      throw err;
    }
  }

  await admin.firestore().collection("users").doc(safeEmail).set(
    {
      email: safeEmail,
      name: displayName,
      role: "admin",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  console.log(`Admin account ready: ${safeEmail} (role: admin)`);
})();
