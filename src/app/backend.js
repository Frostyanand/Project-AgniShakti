// src/backend/backend.js
// Server-side backend helper functions for AgniShakti
import { db } from "@/lib/firebase";
import admin from "firebase-admin";
import bcrypt from "bcryptjs";
import fs from "fs";
import path from "path";
import { buildAlertMessage } from "@/lib/whatsapp";
import { isEmailInAdminEnv, normalizeRole } from "@/lib/roles";

const DEFAULT_SNAPSHOT_TTL_SEC = 60 * 60 * 24 * 7;
export const ACTIVE_ALERT_STATUSES = [
  "PENDING",
  "CONFIRMED_BY_AI",
  "CONFIRMED_BY_GEMINI",
  "SENDING_NOTIFICATIONS",
  "NOTIFIED_COOLDOWN",
  "DISPATCHED",
  "EN_ROUTE",
  "ON_SCENE",
];
export const PROVIDER_VISIBLE_STATUSES = [
  "CONFIRMED_BY_AI",
  "CONFIRMED_BY_GEMINI",
  "SENDING_NOTIFICATIONS",
  "NOTIFIED_COOLDOWN",
  "DISPATCHED",
  "EN_ROUTE",
  "ON_SCENE",
  "RESOLVED",
  "FALSE_ALARM",
];

/** --------------------------
 * Helper utilities
 * -------------------------- */

/** Normalize emails used as Firestore doc IDs */
export function normalizeEmail(email) {
  if (!email || typeof email !== "string") {
    throw new Error("Invalid email: must be a non-empty string");
  }

  const trimmed = email.trim().toLowerCase();

  // Basic email validation
  if (!trimmed.includes('@') || !trimmed.includes('.')) {
    throw new Error(`Invalid email format: ${email}. Must contain @ and domain`);
  }

  return trimmed;
}

/** Simple Haversine distance (km) */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // km
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
    Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/** Get Storage bucket (admin.storage) */
function getStorageBucket() {
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET || null;
  if (bucketName) return admin.storage().bucket(bucketName);
  return admin.storage().bucket(); // default
}

/**
 * Upload a snapshot from the Python AI service to Firebase Storage.
 * Makes the file publicly readable and returns a permanent public URL.
 *
 * @param {string} imageId   - Filename like "uuid.jpg" stored in Python's saved_snapshots/
 * @param {string} alertId   - Alert document ID (used to namespace the path in Storage)
 * @returns {Promise<string>} - Public URL: https://storage.googleapis.com/{bucket}/snapshots/{alertId}/{imageId}
 */
export async function uploadSnapshotToFirebaseStorage(imageId, alertId) {
  if (!imageId || !alertId) {
    throw new Error("[Storage] imageId and alertId are required");
  }

  try {
    const bucket = getStorageBucket();
    const pythonUrl = `${process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000"}/snapshots/${imageId}`;

    // Fetch the image from the Python AI service
    const response = await fetch(pythonUrl, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) {
      throw new Error(`[Storage] Failed to fetch snapshot from Python: HTTP ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());

    // Upload to Firebase Storage at: snapshots/{alertId}/{imageId}
    const destPath = `snapshots/${alertId}/${imageId}`;
    const file = bucket.file(destPath);

    await file.save(buffer, {
      contentType: "image/jpeg",
      public: true, // Make the file publicly readable
      metadata: {
        cacheControl: "public, max-age=3600",
        metadata: { alertId, imageId, uploadedAt: new Date().toISOString() },
      },
    });

    const publicUrl = `https://storage.googleapis.com/${bucket.name}/${destPath}`;
    console.log(`[Storage] ✅ Snapshot uploaded: ${publicUrl}`);
    return publicUrl;
  } catch (err) {
    console.error(`[Storage] ❌ Failed to upload snapshot ${imageId}:`, err.message);
    throw err;
  }
}

/** Save base64 JPEG locally in /public/uploads and return URL */
export async function uploadSnapshotBase64({ base64Image, destinationPath }) {
  if (!base64Image || !destinationPath) throw new Error("Missing snapshot or path");

  const matches = base64Image.match(/^data:image\/\w+;base64,(.*)$/);
  const payload = matches ? matches[1] : base64Image;
  const buffer = Buffer.from(payload, "base64");

  const uploadDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

  const safeFileName = destinationPath.replace(/[\\/]/g, "-");
  const filePath = path.join(uploadDir, safeFileName);

  fs.writeFileSync(filePath, buffer);

  return `/uploads/${safeFileName}`;
}

/** Nodemailer transport (lazy-loaded to avoid cold startup overhead) */
async function getMailTransporter() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    throw new Error("SMTP env vars not configured (SMTP_HOST/SMTP_USER)");
  }
  const nodemailerMod = await import("nodemailer");
  const nodemailer = nodemailerMod.default || nodemailerMod;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    secure: (process.env.SMTP_SECURE || "false").toLowerCase() === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

/**
 * Convert Python service URL to Next.js API proxy URL for external access
 * Handles both full URLs and relative paths
 */
function getPublicImageUrl(imageUrl) {
  if (!imageUrl) return null;

  // If it's already a Next.js API URL, return as-is
  if (imageUrl.includes('/api/snapshots/')) {
    // Extract the base URL from environment or use default
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'http://localhost:3000';
    // If it's already a full URL, return as-is
    if (imageUrl.startsWith('http')) {
      return imageUrl;
    }
    // If it's relative, make it absolute
    return `${baseUrl}${imageUrl.startsWith('/') ? imageUrl : '/' + imageUrl}`;
  }

  // Extract imageId from Python service URL (e.g., http://127.0.0.1:8000/snapshots/uuid.jpg)
  let imageId = null;
  if (imageUrl.includes('/snapshots/')) {
    imageId = imageUrl.split('/snapshots/')[1];
  } else if (imageUrl.includes('http')) {
    // If it's a full URL but not our format, return as-is (might be external)
    return imageUrl;
  } else {
    // If it's just an imageId/filename, use it directly
    imageId = imageUrl;
  }

  if (!imageId) return imageUrl; // Fallback to original URL

  // Construct Next.js API proxy URL
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'http://localhost:3000';
  return `${baseUrl}/api/snapshots/${imageId}`;
}

/** send alert email to owner and provider (one mail per recipient) */
export async function sendAlertEmail({ toEmail, subject, textBody, htmlBody, imageUrl }) {
  const transporter = await getMailTransporter();
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER;

  const mailOptions = {
    from,
    to: toEmail,
    subject,
    text: textBody,
    html: htmlBody,
  };

  if (imageUrl) {
    // Convert to public-accessible Next.js API URL
    const publicImageUrl = getPublicImageUrl(imageUrl);
    mailOptions.html = (htmlBody || "") + `<p><a href="${publicImageUrl}" target="_blank">View detection image</a></p><p><img src="${publicImageUrl}" alt="Fire detection snapshot" style="max-width: 100%; height: auto;" /></p>`;
  }

  const info = await transporter.sendMail(mailOptions);
  return info;
}

// verifyWithGemini will be added later in the new alert pipeline section

/** --------------------------
 * Users (docs keyed by normalized email)
 * -------------------------- */

/**
 * registerUser
 * - Creates or merges a user document where doc ID = normalized email
 * - Only sets createdAt if user doesn't exist
 * - Firestore collections are automatically created on first write
 */
export async function registerUser({ name, email, role = "owner" }) {
  const safeEmail = normalizeEmail(email);
  const canonicalRole = isEmailInAdminEnv(safeEmail) ? "admin" : normalizeRole(role);
  const userRef = db.collection("users").doc(safeEmail);
  const existingUser = await userRef.get();

  const data = {
    name: name || "",
    email: safeEmail,
    role: canonicalRole,
  };
  if (!existingUser.exists) {
    data.createdAt = admin.firestore.FieldValue.serverTimestamp();
  }
  await userRef.set(data, { merge: true });
  return { success: true, email: safeEmail, name: data.name, role: canonicalRole };
}

/**
 * getUserByEmail
 */
export async function getUserByEmail(email) {
  const safeEmail = normalizeEmail(email);
  const doc = await db.collection("users").doc(safeEmail).get();
  if (!doc.exists) {
    if (isEmailInAdminEnv(safeEmail)) {
      const bootstrap = {
        name: safeEmail.split("@")[0],
        email: safeEmail,
        role: "admin",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      await db.collection("users").doc(safeEmail).set(bootstrap, { merge: true });
      return bootstrap;
    }
    return null;
  }
  const data = doc.data();
  const canonicalRole = isEmailInAdminEnv(safeEmail) ? "admin" : normalizeRole(data.role);
  if (canonicalRole !== data.role) {
    await db.collection("users").doc(safeEmail).set({ role: canonicalRole }, { merge: true });
  }
  return { ...data, role: canonicalRole };
}

/**
 * assignRole
 */
export async function assignRole(email, role) {
  const safeEmail = normalizeEmail(email);
  await db.collection("users").doc(safeEmail).set({ role }, { merge: true });
  return { success: true };
}

/** --------------------------
 * Houses
 * -------------------------- */

/**
 * createHouse
 * - ownerEmail (string) - will be normalized
 * - address (string)
 * - coords {lat, lng}
 * - monitorPassword (plaintext) - will be hashed & stored
 * - Automatically calculates and assigns nearest fire station
 * - Creates document in 'houses' collection (auto-created on first write)
 */
export async function createHouse({ ownerEmail, address, coords, monitorPassword }) {
  const safeEmail = normalizeEmail(ownerEmail);
  const housesRef = db.collection("houses").doc(); // auto id
  const houseId = housesRef.id;

  const salt = bcrypt.genSaltSync(10);
  const passwordHash = monitorPassword ? bcrypt.hashSync(monitorPassword, salt) : null;

  // Automatically find nearest fire station based on house coordinates
  let nearestFireStationId = null;
  if (coords && coords.lat && coords.lng) {
    const nearestStation = await findNearestFireStation(coords);
    nearestFireStationId = nearestStation ? nearestStation.stationId : null;
  }

  const payload = {
    houseId,
    ownerEmail: safeEmail,
    address: address || "",
    coords: coords || null,
    nearestFireStationId: nearestFireStationId,
    monitoringEnabled: true,
    monitorPasswordHash: passwordHash,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  await housesRef.set(payload);
  return { success: true, houseId };
}

/**
 * getHousesByOwnerEmail
 */
export async function getHousesByOwnerEmail(ownerEmail) {
  const safeEmail = normalizeEmail(ownerEmail);
  const snap = await db.collection("houses").where("ownerEmail", "==", safeEmail).get();
  return snap.docs.map((d) => d.data());
}

/**
 * getHouseById
 */
export async function getHouseById(houseId) {
  const doc = await db.collection("houses").doc(houseId).get();
  if (!doc.exists) return null;
  return doc.data();
}

/**
 * updateHouse (partial updates)
 * - updates object can include address, coords, nearestFireStationId, monitoringEnabled
 */
export async function updateHouse(houseId, updates = {}) {
  if (!houseId) throw new Error("houseId required");
  const safeUpdates = { ...updates, updatedAt: admin.firestore.FieldValue.serverTimestamp() };
  await db.collection("houses").doc(houseId).set(safeUpdates, { merge: true });
  return { success: true };
}

/**
 * setHouseMonitorPassword
 */
export async function setHouseMonitorPassword(houseId, newPassword) {
  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync(newPassword, salt);
  await db.collection("houses").doc(houseId).set({ monitorPasswordHash: hash }, { merge: true });
  return { success: true };
}

/**
 * verifyHousePassword
 */
export async function verifyHousePassword(houseId, candidatePassword) {
  const doc = await db.collection("houses").doc(houseId).get();
  if (!doc.exists) throw new Error("House not found");
  const data = doc.data();
  if (!data.monitorPasswordHash) return false;
  const ok = bcrypt.compareSync(candidatePassword, data.monitorPasswordHash);
  return ok;
}

/**
 * deleteHouse
 * - Deletes a house document from Firestore.
 * - Also deletes all associated camera documents (cascade delete)
 */
export async function deleteHouse(houseId) {
  if (!houseId) throw new Error("houseId required");

  // First, find and delete all cameras associated with this house
  console.log(`Deleting house ${houseId} and its associated cameras...`);
  const camerasSnapshot = await db.collection("cameras").where("houseId", "==", houseId).get();

  if (!camerasSnapshot.empty) {
    console.log(`Found ${camerasSnapshot.size} camera(s) to delete`);
    // Delete each camera document
    const deletePromises = camerasSnapshot.docs.map(doc => doc.ref.delete());
    await Promise.all(deletePromises);
    console.log(`Deleted ${camerasSnapshot.size} camera(s) for house ${houseId}`);
  } else {
    console.log(`No cameras found for house ${houseId}`);
  }

  // Then delete the house document itself
  await db.collection("houses").doc(houseId).delete();
  console.log(`House ${houseId} deleted successfully`);

  return { success: true };
}


/** --------------------------
 * Cameras
 * -------------------------- */

/**
 * addCamera
 * - houseId
 * - label
 * - source (rtsp, local-usb, etc.)
 * - streamType (rtsp|usb|webrtc|other)
 * - Creates document in 'cameras' collection (auto-created on first write)
 */
export async function addCamera({ houseId, label, source, streamType = "rtsp" }) {
  if (!houseId) throw new Error("houseId required");
  const cameraRef = db.collection("cameras").doc();
  const cameraId = cameraRef.id;
  const payload = {
    cameraId,
    houseId,
    label: label || "",
    source: source || "",
    streamType,
    isMonitoring: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    lastSeen: null,
  };
  await cameraRef.set(payload);
  return { success: true, cameraId };
}

/**
 * getCamerasByHouse
 */
export async function getCamerasByHouse(houseId) {
  const snap = await db.collection("cameras").where("houseId", "==", houseId).get();
  return snap.docs.map((d) => d.data());
}

/**
 * getCamerasByOwnerEmail
 * - collects all houses for owner then queries cameras using 'in' (chunked)
 */
export async function getCamerasByOwnerEmail(ownerEmail) {
  const safeEmail = normalizeEmail(ownerEmail);
  const housesSnap = await db.collection("houses").where("ownerEmail", "==", safeEmail).get();
  const houseIds = housesSnap.docs.map((d) => d.id || d.data().houseId).filter(Boolean);
  if (houseIds.length === 0) return [];

  const chunkSize = 10;
  const results = [];
  for (let i = 0; i < houseIds.length; i += chunkSize) {
    const chunk = houseIds.slice(i, i + chunkSize);
    const camerasSnap = await db.collection("cameras").where("houseId", "in", chunk).get();
    camerasSnap.forEach((d) => results.push(d.data()));
  }
  return results;
}

/**
 * updateCamera
 */
export async function updateCamera(cameraId, updates = {}) {
  await db.collection("cameras").doc(cameraId).set({ ...updates, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  return { success: true };
}

/**
 * deleteCamera
 */
export async function deleteCamera(cameraId) {
  await db.collection("cameras").doc(cameraId).delete();
  return { success: true };
}

/**
 * startMonitoring / stopMonitoring
 */
export async function startMonitoring(cameraId) {
  await db.collection("cameras").doc(cameraId).set({ isMonitoring: true, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  return { success: true };
}

export async function stopMonitoring(cameraId) {
  await db.collection("cameras").doc(cameraId).set({ isMonitoring: false, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  return { success: true };
}

/** --------------------------
 * Fire Stations & provider assignment
 * -------------------------- */

/**
 * addFireStation
 * - station: { name, phone, email, coords }
 * - Creates document in 'fireStations' collection (auto-created on first write)
 */
export async function addFireStation(station) {
  const ref = db.collection("fireStations").doc();
  const stationId = ref.id;
  const payload = {
    stationId,
    ...station,
    providerEmail: normalizeEmail(station.email),
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  };
  await ref.set(payload);
  return { success: true, stationId };
}

/**
 * registerFireStation
 * - High-level function that handles the entire provider registration flow.
 * - Automatically creates user in 'users' collection if they don't exist
 * - Creates fire station in 'fireStations' collection (auto-created on first write)
 * - Links station to provider in user's assignedStations array
 */
export async function registerFireStation({ email, name, stationName, stationAddress, stationPhone, coords }) {
  const safeEmail = normalizeEmail(email);
  await registerUser({ name, email: safeEmail, role: "provider" });

  const stationData = {
    name: stationName,
    address: stationAddress,
    phone: stationPhone,
    email: safeEmail,
    coords,
  };
  const { stationId } = await addFireStation(stationData);
  await assignStationToProvider(safeEmail, stationId);
  return { success: true, userEmail: safeEmail, stationId };
}

/**
 * findNearestFireStation(houseCoords)
 */
export async function findNearestFireStation({ lat, lng }) {
  const snap = await db.collection("fireStations").get();
  if (snap.empty) return null;
  let best = null;
  snap.forEach((d) => {
    const data = d.data();
    if (!data.coords) return;
    const dist = haversineKm(lat, lng, data.coords.lat, data.coords.lng);
    if (!best || dist < best.dist) best = { station: data, dist };
  });
  return best ? best.station : null;
}

/**
 * assignStationToProvider
 * - updates user's assignedStations array
 */
export async function assignStationToProvider(providerEmail, stationId) {
  const safeEmail = normalizeEmail(providerEmail);
  await db.collection("users").doc(safeEmail).set({ assignedStations: admin.firestore.FieldValue.arrayUnion(stationId) }, { merge: true });
  return { success: true };
}

/**
 * getProviderAssignedStations
 */
export async function getProviderAssignedStations(providerEmail) {
  const safeEmail = normalizeEmail(providerEmail);
  const userDoc = await db.collection("users").doc(safeEmail).get();
  if (!userDoc.exists) return [];
  const data = userDoc.data();
  return data.assignedStations || [];
}

/**
 * getProviderDashboardData(providerEmail)
 */
export async function getProviderDashboardData(providerEmail) {
  const safeProviderEmail = normalizeEmail(providerEmail);
  const stationIds = await getProviderAssignedStations(safeProviderEmail);

  const houses = [];
  const alertsByHouse = {};

  if (stationIds && stationIds.length > 0) {
    const chunkSize = 10;
    for (let i = 0; i < stationIds.length; i += chunkSize) {
      const chunk = stationIds.slice(i, i + chunkSize);
      const snap = await db.collection("houses").where("nearestFireStationId", "in", chunk).get();
      snap.forEach((d) => houses.push(d.data()));
    }

    const houseIds = houses.map((h) => h.houseId);
    if (houseIds.length) {
      for (let i = 0; i < houseIds.length; i += chunkSize) {
        const chunk = houseIds.slice(i, i + chunkSize);
        const alertsSnap = await db.collection("alerts")
          .where("houseId", "in", chunk)
          .where("status", "in", PROVIDER_VISIBLE_STATUSES)
          .get();
        alertsSnap.forEach((a) => {
          const ad = a.data();
          alertsByHouse[ad.houseId] = alertsByHouse[ad.houseId] || [];
          alertsByHouse[ad.houseId].push(ad);
        });
      }
    }
  }

  try {
    const dispatchedSnap = await db.collection("alerts")
      .where("dispatchedEmails", "array-contains", safeProviderEmail)
      .get();

    for (const doc of dispatchedSnap.docs) {
      const alert = doc.data();
      if (!PROVIDER_VISIBLE_STATUSES.includes(alert.status)) continue;

      alertsByHouse[alert.houseId] = alertsByHouse[alert.houseId] || [];
      if (!alertsByHouse[alert.houseId].find((a) => a.alertId === alert.alertId)) {
        alertsByHouse[alert.houseId].push(alert);
      }

      if (!houses.find((h) => h.houseId === alert.houseId)) {
        const houseDoc = await db.collection("houses").doc(alert.houseId).get();
        if (houseDoc.exists) {
          houses.push(houseDoc.data());
        }
      }
    }
  } catch (err) {
    console.error("[NEXT_BACKEND] Error fetching dispatched alerts:", err.message);
  }

  // Enrich houses with owner contact info once server-side so Provider incident view opens instantly
  const uniqueOwners = [...new Set(houses.map((h) => h.ownerEmail).filter(Boolean))];
  const ownerMap = {};
  if (uniqueOwners.length > 0) {
    const ownerDocs = await Promise.all(
      uniqueOwners.map((em) => db.collection("users").doc(normalizeEmail(em)).get())
    );
    ownerDocs.forEach((d) => {
      if (d.exists) ownerMap[d.id] = d.data();
    });
  }

  return houses.map((h) => {
    const owner = h.ownerEmail ? ownerMap[normalizeEmail(h.ownerEmail)] || null : null;
    return {
      ...h,
      ownerName: owner?.name || null,
      ownerWhatsapp: owner?.whatsappNumber || null,
      activeAlerts: alertsByHouse[h.houseId] || [],
    };
  });
}

// =================================================================
// --- NEW MASTER ALERT PIPELINE (REPLACES OLD triggerAlert) ---
// =================================================================

/**
 * [ALERT_PIPELINE] STEP 1 (NEW): Check for active alerts.
 * This is our "spam protection" gatekeeper.
 */
export async function checkActiveAlert(cameraId) {
  const q = db.collection("alerts")
    .where("cameraId", "==", cameraId)
    .where("status", "in", ACTIVE_ALERT_STATUSES);

  const snap = await q.get();
  if (snap.empty) return null;

  const alertDoc = snap.docs[0];
  const alertId = alertDoc.id;
  const alertData = alertDoc.data();

  const now = Date.now();
  const createdAt = alertData.createdAt?.toDate ? alertData.createdAt.toDate().getTime() : new Date(alertData.createdAt).getTime();
  const updatedAt = alertData.updatedAt?.toDate ? alertData.updatedAt.toDate().getTime() : (alertData.updatedAt ? new Date(alertData.updatedAt).getTime() : createdAt);
  const ageSeconds = (now - createdAt) / 1000;
  const lastUpdateSeconds = (now - updatedAt) / 1000;

  const isStalePending = alertData.status === "PENDING" && (ageSeconds > 120 || lastUpdateSeconds > 90);
  const isStaleConfirmed = (alertData.status === "CONFIRMED_BY_AI" || alertData.status === "CONFIRMED_BY_GEMINI") && lastUpdateSeconds > 180;

  if (isStalePending || isStaleConfirmed) {
    try {
      await deleteAlert(alertId);
      return null;
    } catch {
      return null;
    }
  }

  if (alertData.status === "NOTIFIED_COOLDOWN" && alertData.cooldownExpiresAt) {
    const cooldownExpiry = alertData.cooldownExpiresAt.toDate ? alertData.cooldownExpiresAt.toDate().getTime() : new Date(alertData.cooldownExpiresAt).getTime();
    if (now > cooldownExpiry) {
      try {
        await db.collection("alerts").doc(alertId).delete();
        return null;
      } catch (deleteErr) {
        console.error(`[ALERT] Failed to delete expired cooldown alert ${alertId}:`, deleteErr.message);
      }
    } else {
      return alertData;
    }
  }

  return alertData;
}

/**
 * Create an active alert from AgniShakti Vision Cascade or a Mock Drill.
 * Cloud Gemini verification is decoupled and disabled unless ENABLE_GEMINI=true.
 */
export async function createPendingAlert(payload) {
  const {
    cameraId,
    houseId: explicitHouseId,
    className = "fire",
    confidence = 0,
    bbox = null,
    timestamp = null,
    imageId,
    isMockDrill = false,
    verifierBgProb = null,
  } = payload;

  let houseId = explicitHouseId || null;
  if (!houseId && cameraId) {
    const camDoc = await db.collection("cameras").doc(cameraId).get();
    if (!camDoc.exists) throw new Error("Camera not found");
    houseId = camDoc.data().houseId;
  }
  if (!houseId) throw new Error("Property (houseId) is required");

  let snapshotUrl = null;
  if (imageId) {
    if (imageId.startsWith("http") || imageId.startsWith("/")) {
      snapshotUrl = imageId;
    } else {
      const pythonServiceUrl = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";
      snapshotUrl = `${pythonServiceUrl}/snapshots/${imageId}`;
    }
  } else if (isMockDrill) {
    snapshotUrl = "/uploads/snapshots-vnmfX8sBD2usMJAywQsP-1xzVjJQSWKrb08A2PJ4G.jpg";
  } else {
    throw new Error("imageId is required");
  }

  const useGeminiCloud = (process.env.ENABLE_GEMINI || "false").toLowerCase() === "true" && !isMockDrill;
  const initialStatus = useGeminiCloud ? "PENDING" : "CONFIRMED_BY_AI";
  const modelLabel = isMockDrill
    ? "Mock Drill Simulation"
    : "AgniShakti Vision (YOLO26-s 960px + EfficientNetV2-B0)";

  const alertRef = db.collection("alerts").doc();
  const nowDate = new Date();
  const alertPayload = {
    alertId: alertRef.id,
    cameraId: cameraId || `drill_${houseId}`,
    houseId,
    status: initialStatus,
    isMockDrill: Boolean(isMockDrill),
    source: isMockDrill ? "MOCK_DRILL" : "CAMERA_DETECTION",
    detectionImage: snapshotUrl,
    imageId: imageId || null,
    className,
    confidence,
    bbox,
    createdAt: timestamp ? new Date(timestamp) : nowDate,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    aiCheck: useGeminiCloud
      ? null
      : {
          isFire: true,
          score: confidence || 0.95,
          model: modelLabel,
          verifierBgProb,
          reason: isMockDrill
            ? "Owner-initiated Mock Drill escalation"
            : "Confirmed by local YOLO26-s + EfficientNetV2-B0 cascade",
          sensitive: false,
        },
    geminiCheck: null,
    statusHistory: [
      {
        status: initialStatus,
        notes: isMockDrill ? "Mock Drill started" : "Detected by local vision pipeline",
        updatedBy: isMockDrill ? "owner_drill" : "vision_cascade",
        timestamp: nowDate.toISOString(),
      },
    ],
  };

  await alertRef.set(alertPayload);
  console.log(`[ALERT] Created ${alertPayload.source} alert ${alertRef.id} (${initialStatus})`);

  if (useGeminiCloud) {
    runGeminiVerification(alertRef.id, snapshotUrl).catch((err) => {
      console.error(`[ALERT] Gemini verification error for ${alertRef.id}:`, err.message);
    });
  }

  return { alertId: alertRef.id, status: initialStatus, isMockDrill: Boolean(isMockDrill) };
}

/**
 * [ALERT_PIPELINE] STEP 3 (NEW - Stolen from friend): Run Gemini check.
 * This is the background task.
 */
async function runGeminiVerification(alertId, snapshotUrl) {
  try {
    console.log(`[NEXT_BACKEND] [Alert Pipeline] 3a. (Background) Gemini verification starting for ${alertId}...`);
    console.log(`[NEXT_BACKEND] [Alert Pipeline] 3b. (Background) Snapshot URL: ${snapshotUrl}`);

    const geminiRes = await verifyWithGemini({ imageUrl: snapshotUrl });
    console.log(`[NEXT_BACKEND] [Alert Pipeline] 3c. (Background) Gemini response received:`, {
      isFire: geminiRes.isFire,
      score: geminiRes.score,
      reason: geminiRes.reason?.substring(0, 100)
    });

    const alertRef = db.collection("alerts").doc(alertId);
    const alertDoc = await alertRef.get();

    if (!alertDoc.exists) {
      console.error(`[NEXT_BACKEND] [Alert Pipeline] 3d. (Background) Alert ${alertId} not found in database!`);
      return;
    }

    const currentStatus = alertDoc.data().status;
    console.log(`[NEXT_BACKEND] [Alert Pipeline] 3e. (Background) Current alert status: ${currentStatus}`);

    // Only update if the alert is still PENDING (i.e., user hasn't cancelled)
    if (currentStatus === "PENDING") {
      const updateData = {
        status: geminiRes.isFire ? "CONFIRMED_BY_GEMINI" : "REJECTED_BY_GEMINI",
        geminiCheck: geminiRes,
        updatedAt: admin.firestore.FieldValue.serverTimestamp() // Track when status was updated
      };

      console.log(`[NEXT_BACKEND] [Alert Pipeline] 3f. (Background) Updating alert ${alertId} with status: ${updateData.status}`);

      await alertRef.set(updateData, { merge: true });

      // Verify the update succeeded
      const verifyDoc = await alertRef.get();
      const verifyStatus = verifyDoc.exists ? verifyDoc.data().status : "NOT_FOUND";
      console.log(`[NEXT_BACKEND] [Alert Pipeline] 3g. (Background) Update verified. New status: ${verifyStatus}`);

      if (geminiRes.isFire) {
        console.log(`[NEXT_BACKEND] [Alert Pipeline] 4a. (Background) ✅ Gemini confirmed REAL fire for ${alertId}.`);

        try {
          // --- DISPATCH LOGIC START ---
          const alertData = alertDoc.data();
          const houseDoc = await db.collection("houses").doc(alertData.houseId).get();

          if (houseDoc.exists) {
            const houseData = houseDoc.data();
            if (houseData.coords && houseData.coords.lat && houseData.coords.lng) {

              // 1. Find Nearest Online Responders (Max 5, 50km radius)
              const responders = await findNearestOnlineResponders(
                houseData.coords.lat,
                houseData.coords.lng,
                50,
                5
              );

              if (responders.length > 0) {
                // 2. Dispatch Alerts
                const dispatchLog = [];
                for (const r of responders) {
                  try {
                    console.log(`[NEXT_BACKEND] [Dispatch] Sending alert to ${r.email} (${r.distKm.toFixed(1)}km)`);
                    await sendAlertEmail({
                      toEmail: r.email,
                      subject: `🔥 URGENT: FIRE DISPATCH - ${r.distKm.toFixed(1)}km away`,
                      textBody: `Emergency at ${houseData.address}. Distance: ${r.distKm.toFixed(1)}km. Status: ${geminiRes.reason}`,
                      htmlBody: `
                                <h2>🔥 FIRE DISPATCH ORDER</h2>
                                <p><strong>Location:</strong> ${houseData.address}</p>
                                <p><strong>Distance:</strong> ${r.distKm.toFixed(1)}km</p>
                                <p><strong>Severity:</strong> CRITICAL</p>
                                <p><strong>AI Assessment:</strong> ${geminiRes.reason}</p>
                                <p><a href="https://www.google.com/maps/dir/?api=1&destination=${houseData.coords.lat},${houseData.coords.lng}">Navigate to Location</a></p>
                              `,
                      imageUrl: snapshotUrl
                    });
                    dispatchLog.push({
                      responderId: r.email,
                      distKm: r.distKm,
                      dispatchedAt: new Date().toISOString()
                    });
                  } catch (sendErr) {
                    console.error(`[NEXT_BACKEND] [Dispatch] Failed to email ${r.email}:`, sendErr);
                  }
                }

                // 3. Update Alert State if anyone was Dispatched
                if (dispatchLog.length > 0) {
                  const dispatchedEmails = dispatchLog.map(d => d.responderId);
                  await alertRef.set({
                    status: "DISPATCHED",
                    dispatchedResponders: dispatchLog,
                    dispatchedEmails: dispatchedEmails // New field for array-contains query
                  }, { merge: true });
                  console.log(`[NEXT_BACKEND] [Alert Pipeline] 4b. ✅ SUCCESSFULLY DISPATCHED to ${dispatchLog.length} nearest responders.`);
                } else {
                  console.warn(`[NEXT_BACKEND] [Alert Pipeline] 4b. ⚠️ No dispatch emails succeeded.`);
                }
              } else {
                console.warn(`[NEXT_BACKEND] [Alert Pipeline] 4b. ⚠️ No nearby ONLINE responders found.`);
              }
            } else {
              console.warn(`[NEXT_BACKEND] [Alert Pipeline] 4b. ⚠️ House ${alertData.houseId} has no coordinates. Cannot dispatch.`);
            }
          }
          // --- DISPATCH LOGIC END ---
        } catch (dispatchErr) {
          console.error(`[NEXT_BACKEND] [Alert Pipeline] 4b. ❌ Critical Dispatch Error:`, dispatchErr);
        }

      } else {
        console.log(`[NEXT_BACKEND] [Alert Pipeline] 4b. (Background) ❌ Gemini rejected FAKE fire for ${alertId}.`);
        // No need to notify Python - cooldown is handled by Firebase via checkActiveAlert()
      }
    } else {
      console.log(`[NEXT_BACKEND] [Alert Pipeline] 4c. (Background) Gemini finished, but alert ${alertId} status is ${currentStatus} (not PENDING). No update.`);
    }
  } catch (err) {
    console.error(`[NEXT_BACKEND] [Alert Pipeline] 4d. (Background) ❌ Gemini verification FAILED for ${alertId}:`, err);
    console.error(`[NEXT_BACKEND] [Alert Pipeline] 4d. Error details:`, {
      message: err.message,
      stack: err.stack,
      code: err.code,
      details: err.details
    });

    try {
      const alertRef = db.collection("alerts").doc(alertId);
      await alertRef.set({
        status: "REJECTED_BY_GEMINI",
        geminiCheck: {
          isFire: false,
          reason: `Gemini API failed: ${err.message}`,
          error: err.message
        },
        updatedAt: admin.firestore.FieldValue.serverTimestamp() // Track when status was updated
      }, { merge: true });
      console.log(`[NEXT_BACKEND] [Alert Pipeline] 4e. (Background) Alert ${alertId} marked as REJECTED_BY_GEMINI due to error.`);
    } catch (dbErr) {
      console.error(`[NEXT_BACKEND] [Alert Pipeline] 4f. (Background) ❌ Failed to update alert after Gemini error:`, dbErr);
    }
  }
}

/**
 * [ALERT_PIPELINE] STEP 4 (NEW): The user's "Cancel" button.
 * This is called by the new /cancel API route.
 */
export async function cancelAlertByUser(alertId, userEmail) {
  const alertRef = db.collection("alerts").doc(alertId);
  const doc = await alertRef.get();
  if (!doc.exists) throw new Error("Alert not found");

  const status = doc.data().status;
  if (["PENDING", "REJECTED_BY_GEMINI", "CONFIRMED_BY_GEMINI", "CONFIRMED_BY_AI"].includes(status)) {
    await alertRef.set({
      status: "CANCELLED_BY_USER",
      canceledBy: userEmail || "unknown_user",
      canceledAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    return { success: true };
  }
  return { success: false, message: "Alert is already finalized." };
}

/**
 * Provider Incident Response Status Lifecycle updater.
 */
export async function updateAlertResponseStatus({ alertId, status, notes = "", updatedBy = "provider" }) {
  const ALLOWED = ["DISPATCHED", "EN_ROUTE", "ON_SCENE", "RESOLVED", "FALSE_ALARM"];
  if (!alertId || !ALLOWED.includes(status)) {
    throw new Error(`Invalid incident status: ${status}`);
  }
  const alertRef = db.collection("alerts").doc(alertId);
  const doc = await alertRef.get();
  if (!doc.exists) throw new Error("Alert not found");

  const prev = doc.data();
  const entry = {
    status,
    notes: String(notes || ""),
    updatedBy: String(updatedBy || "provider"),
    timestamp: new Date().toISOString(),
  };
  const history = Array.isArray(prev.statusHistory) ? [...prev.statusHistory, entry] : [entry];

  await alertRef.set({
    status,
    responseNotes: entry.notes || prev.responseNotes || "",
    responseUpdatedBy: entry.updatedBy,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    statusHistory: history,
  }, { merge: true });

  return { success: true, alertId, status, statusHistory: history };
}

/**
 * Dispatch confirmed alert (local vision cascade or mock drill) to Owner + Nearest Responder / Station + WhatsApp.
 */
export async function confirmAndSendAlerts(alertId) {
  const alertRef = db.collection("alerts").doc(alertId);
  const alertDoc = await alertRef.get();
  if (!alertDoc.exists) throw new Error("Alert not found.");

  const alert = alertDoc.data();
  const { status, houseId, className, detectionImage, geminiCheck, aiCheck, isMockDrill } = alert;

  if (status === "CANCELLED_BY_USER") {
    await deleteAlert(alertId);
    return { ok: true, message: "Alert was cancelled by user." };
  }
  if (status === "REJECTED_BY_GEMINI") {
    await deleteAlert(alertId);
    return { ok: true, message: "Alert was rejected." };
  }
  if (["NOTIFIED_COOLDOWN", "SENDING_NOTIFICATIONS", "DISPATCHED", "EN_ROUTE", "ON_SCENE"].includes(status)) {
    return { ok: true, message: "Alert already processed." };
  }
  if (status !== "CONFIRMED_BY_AI" && status !== "CONFIRMED_BY_GEMINI") {
    return { ok: false, message: `Alert not confirmed. Status: ${status}` };
  }

  await alertRef.set({ status: "SENDING_NOTIFICATIONS" }, { merge: true });

  try {
    const houseDoc = await db.collection("houses").doc(houseId).get();
    const house = houseDoc.data() || {};
    const ownerEmail = house.ownerEmail;
    const ownerDoc = ownerEmail ? await db.collection("users").doc(ownerEmail).get() : null;
    const owner = ownerDoc && ownerDoc.exists ? ownerDoc.data() : { email: ownerEmail };

    let station = null;
    let dispatchMethod = "none";

    try {
      const { dispatchAlertToNearestResponder } = require("./alertDispatch");
      const dispatchResult = await dispatchAlertToNearestResponder(
        alertId,
        house.coords,
        { className, detectionImage, aiCheck: aiCheck || geminiCheck, isMockDrill: Boolean(isMockDrill) },
        db
      );
      if (dispatchResult.success) {
        station = {
          email: dispatchResult.dispatchedTo.responderEmail,
          name: dispatchResult.dispatchedTo.responderEmail.split("@")[0],
          coords: dispatchResult.dispatchedTo.currentLocation,
        };
        dispatchMethod = "real_time_active_responder";
      }
    } catch {
      // Fallback handled below
    }

    if (!station && house.coords) {
      station = await findNearestFireStation(house.coords);
      dispatchMethod = "fallback_nearest_station";
    }

    const gpsLink = house.coords ? `http://maps.google.com/?q=${house.coords.lat},${house.coords.lng}` : null;
    const attachImage = !(geminiCheck && geminiCheck.sensitive);
    const snapshotUrl = detectionImage;
    const drillTag = isMockDrill ? "[MOCK DRILL] " : "";
    const reasonText = isMockDrill
      ? "Simulated Mock Drill escalation triggered by property owner."
      : (aiCheck?.reason || geminiCheck?.reason || "Confirmed by AgniShakti Vision Cascade (YOLO26-s + EfficientNetV2-B0).");

    if (ownerEmail) {
      try {
        await sendAlertEmail({
          toEmail: owner.email || ownerEmail,
          subject: `${drillTag}URGENT: ${(className || "Fire").toUpperCase()} detected at ${house.address || "Property"}`,
          htmlBody: `<p>Dear ${owner.name || "Owner"},</p><p>${drillTag}Detected <strong>${className}</strong> at ${house.address || "your property"}.</p><p>${reasonText}</p>${gpsLink ? `<p><a href="${gpsLink}" target="_blank">Open location in Google Maps</a></p>` : ""}`,
          imageUrl: attachImage ? snapshotUrl : null,
        });
      } catch (e) {
        console.warn(`[ALERT] Owner email error (${alertId}):`, e.message);
      }
    }

    if (station && station.email) {
      try {
        await sendAlertEmail({
          toEmail: station.email,
          subject: `${drillTag}DISPATCH: ${(className || "Fire").toUpperCase()} at ${house.address || "Property"}`,
          htmlBody: `<p>${drillTag}Incident at ${house.address || "Property"}</p><p>Owner: ${owner.email || "N/A"}</p><p>${reasonText}</p><p>Dispatch method: ${dispatchMethod}</p>${gpsLink ? `<p><a href="${gpsLink}" target="_blank">Navigate</a></p>` : ""}`,
          imageUrl: attachImage ? snapshotUrl : null,
        });
      } catch (e) {
        console.warn(`[ALERT] Station email error (${alertId}):`, e.message);
      }
    }

    let firebaseImageUrl = null;
    try {
      const imageId = alert.imageId || (detectionImage && detectionImage.includes("/snapshots/") ? detectionImage.split("/snapshots/").pop() : null);
      if (imageId) {
        firebaseImageUrl = await uploadSnapshotToFirebaseStorage(imageId, alertId);
      }
    } catch {
      // Non-fatal fallback to snapshotUrl
    }

    const waMessage = buildAlertMessage({
      className,
      confidence: alert.confidence,
      alertId,
      isUpdate: false,
      isMockDrill: Boolean(isMockDrill),
    });

    try {
      const waRecipients = [];
      if (owner.whatsappNumber) waRecipients.push(owner.whatsappNumber);
      if (waRecipients.length === 0) {
        const envNumbers = (process.env.WHATSAPP_ALERT_NUMBERS || "").split(",").map((n) => n.trim()).filter(Boolean);
        waRecipients.push(...envNumbers);
      }
      if (waRecipients.length > 0) {
        const { sendWhatsAppAlert } = await import("@/lib/whatsapp");
        await Promise.allSettled(
          waRecipients.map((to) => sendWhatsAppAlert({ to, message: waMessage, mediaUrl: firebaseImageUrl || undefined }))
        );
      }
    } catch {
      // Non-fatal WhatsApp fallback
    }

    const finalStatus = station ? "DISPATCHED" : "NOTIFIED_COOLDOWN";
    await alertRef.set({
      status: finalStatus,
      cooldownExpiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
      sentEmails: { ownerSent: true, stationSent: !!(station && station.email) },
      whatsappAlertSent: true,
      firebaseImageUrl: firebaseImageUrl || null,
      whatsappUpdateCount: 0,
      lastWhatsappUpdate: new Date(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    return { ok: true, alertId, status: finalStatus };
  } catch (err) {
    console.error(`[ALERT] Notification pipeline error for ${alertId}:`, err.message);
    await alertRef.set({ status: "CONFIRMED_BY_AI", error: "Notification failed" }, { merge: true });
    return { ok: false, message: "Notification dispatch failed." };
  }
}

/**
 * [ALERT_PIPELINE] STEP 6 (NEW): Update the image during cooldown.
 * This is for the 30s image update.
 */
export async function updateAlertImage(alertId, newImageId) {
  console.log(`[NEXT_BACKEND] [Alert Pipeline] Cooldown: Updating image for ${alertId} to ${newImageId}`);
  const pythonServiceUrl = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";
  const snapshotUrl = `${pythonServiceUrl}/snapshots/${newImageId}`;

  await db.collection("alerts").doc(alertId).set({
    detectionImage: snapshotUrl,
    lastImageUpdate: admin.firestore.FieldValue.serverTimestamp()
  }, { merge: true });

  return { success: true, newImageUrl: snapshotUrl };
}

/**
 * [ALERT_PIPELINE] STEP 8: Update images for active alerts every 30 seconds
 * This function requests new snapshots from Python service for active alerts
 */
export async function updateActiveAlertImages() {
  try {
    console.log(`[NEXT_BACKEND] [Image Update] Starting periodic image update for active alerts...`);

    // Get all active alerts
    const activeStatuses = ["CONFIRMED_BY_AI", "CONFIRMED_BY_GEMINI", "SENDING_NOTIFICATIONS", "NOTIFIED_COOLDOWN", "DISPATCHED", "EN_ROUTE", "ON_SCENE"];
    const activeAlertsSnapshot = await db.collection("alerts")
      .where("status", "in", activeStatuses)
      .get();

    if (activeAlertsSnapshot.empty) {
      console.log(`[NEXT_BACKEND] [Image Update] No active alerts to update.`);
      return { updated: 0 };
    }

    const pythonServiceUrl = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000";
    let updatedCount = 0;
    const updatePromises = [];

    for (const alertDoc of activeAlertsSnapshot.docs) {
      const alert = alertDoc.data();
      const alertId = alertDoc.id;
      const cameraId = alert.cameraId;

      // Skip if last update was less than 25 seconds ago (to avoid too frequent updates)
      const lastUpdate = alert.lastImageUpdate;
      if (lastUpdate) {
        const lastUpdateTime = lastUpdate.toDate ? lastUpdate.toDate().getTime() : new Date(lastUpdate).getTime();
        const secondsSinceUpdate = (Date.now() - lastUpdateTime) / 1000;
        if (secondsSinceUpdate < 25) {
          console.log(`[NEXT_BACKEND] [Image Update] Alert ${alertId} updated ${secondsSinceUpdate.toFixed(1)}s ago, skipping.`);
          continue;
        }
      }

      // Get the latest snapshot from Python service (from saved_snapshots directory)
      // First try latest_snapshot, fallback to capture_frame if needed
      updatePromises.push(
        (async () => {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000);

            // Try to get latest saved snapshot first (more efficient)
            let response = await fetch(`${pythonServiceUrl}/latest_snapshot/${cameraId}`, {
              method: 'GET',
              headers: {
                'Content-Type': 'application/json',
              },
              signal: controller.signal,
            });

            // If no saved snapshot, capture a new one
            if (response.status === 404) {
              clearTimeout(timeoutId);
              const controller2 = new AbortController();
              const timeoutId2 = setTimeout(() => controller2.abort(), 5000);

              response = await fetch(`${pythonServiceUrl}/capture_frame/${cameraId}`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                signal: controller2.signal,
              });

              clearTimeout(timeoutId2);
            } else {
              clearTimeout(timeoutId);
            }

            if (!response.ok) {
              throw new Error(`Python service returned ${response.status}`);
            }

            const data = await response.json();
            if (data.imageId) {
              // Update alert with the latest snapshot (using same URL format)
              await updateAlertImage(alertId, data.imageId);
              console.log(`[NEXT_BACKEND] [Image Update] ✅ Updated image for alert ${alertId} (camera: ${cameraId}) to latest snapshot: ${data.imageId}`);
              updatedCount++;
            } else {
              console.warn(`[NEXT_BACKEND] [Image Update] No imageId in response for alert ${alertId}`);
            }
          } catch (err) {
            if (err.name === 'AbortError') {
              console.error(`[NEXT_BACKEND] [Image Update] ❌ Timeout updating image for alert ${alertId}`);
            } else {
              console.error(`[NEXT_BACKEND] [Image Update] ❌ Failed to update image for alert ${alertId}: ${err.message}`);
            }
          }
        })()
      );
    }

    await Promise.all(updatePromises);
    console.log(`[NEXT_BACKEND] [Image Update] ✅ Updated ${updatedCount} alert images.`);
    return { updated: updatedCount };
  } catch (error) {
    console.error(`[NEXT_BACKEND] [Image Update] ❌ Error in updateActiveAlertImages:`, error);
    return { updated: 0, error: error.message };
  }
}

/**
 * [ALERT_PIPELINE] STEP 7 (NEW): The cleanup functions.
 * This is for your auto-delete requirement.
 */
export async function deleteAlert(alertId) {
  await db.collection("alerts").doc(alertId).delete();
  console.log(`[NEXT_BACKEND] [Alert Pipeline] Cleanup: Deleted alert ${alertId}.`);
  return { success: true };
}

// This is for a cron job to run to clean up old alerts
export async function cleanupResolvedAlerts() {
  console.log(`[NEXT_BACKEND] [Alert Pipeline] Cron: Running cleanupResolvedAlerts...`);
  const now = admin.firestore.Timestamp.now();
  const q = db.collection("alerts")
    .where("cooldownExpiresAt", "<=", now);

  const snap = await q.get();
  if (snap.empty) {
    console.log(`[NEXT_BACKEND] [Alert Pipeline] Cron: No resolved alerts to delete.`);
    return { deleted: 0 };
  }

  const deletePromises = [];
  snap.docs.forEach(doc => {
    console.log(`[NEXT_BACKEND] [Alert Pipeline] Cron: Deleting resolved alert ${doc.id}`);
    deletePromises.push(doc.ref.delete());
  });

  await Promise.all(deletePromises);
  console.log(`[NEXT_BACKEND] [Alert Pipeline] Cron: Cleaned up ${snap.size} resolved alerts.`);
  return { deleted: snap.size };
}

/**
 * [ALERT_PIPELINE] Gemini AI Fire Verification
 * Uses direct REST API calls for reliability.
 * Supports multiple API keys for quota exhaustion fallback.
 * Tested working models as of January 2026.
 */
export async function verifyWithGemini({ imageUrl }) {
  // Get all API keys (comma-separated in env)
  const apiKeysRaw = process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || "";
  const apiKeys = apiKeysRaw.split(",").map(k => k.trim()).filter(k => k.length > 0);
  const enableGemini = (process.env.ENABLE_GEMINI || "false").toLowerCase() === "true";

  console.log("[NEXT_BACKEND] [Gemini] verifyWithGemini called");
  console.log("[NEXT_BACKEND] [Gemini] ENABLE_GEMINI:", enableGemini);
  console.log("[NEXT_BACKEND] [Gemini] API Keys available:", apiKeys.length);
  console.log("[NEXT_BACKEND] [Gemini] Image URL:", imageUrl);

  if (!enableGemini || apiKeys.length === 0) {
    console.warn("[NEXT_BACKEND] [Gemini] Verification disabled or no API keys. ENABLE_GEMINI=" + enableGemini);
    return {
      isFire: true, score: 0.95,
      reason: "Gemini verification disabled - defaulting to fire detected",
      action: "trigger_alert",
      sensitive: false, sensitiveReason: "Skipped - verification disabled"
    };
  }

  // Fetch and prepare image
  let base64Image, mimeType;
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.status} ${response.statusText}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    base64Image = buffer.toString("base64");
    mimeType = response.headers.get("content-type") || "image/jpeg";
    console.log("[NEXT_BACKEND] [Gemini] Image fetched successfully, size:", buffer.length, "bytes");
  } catch (fetchError) {
    console.error("[NEXT_BACKEND] [Gemini] Error fetching image:", fetchError.message);
    return {
      isFire: false, score: 0.0,
      reason: `Failed to fetch image for verification: ${fetchError.message}`,
      action: "ignore",
      sensitive: false, sensitiveReason: "Could not analyze - image fetch failed"
    };
  }

  // TESTED WORKING MODELS (January 17, 2026)
  // Priority order: fastest and most reliable first
  const WORKING_MODELS = [
    "gemini-3-flash-preview",     // Working - Latest fastest model
    "gemini-2.5-flash",           // Working - Stable fast model
    "gemini-3-pro-preview",       // Rate limited but exists - High quality
    "gemini-2.5-pro",             // Rate limited but exists - High quality
    "gemini-2.0-flash",           // Rate limited but exists
    "gemini-2.0-flash-exp",       // Rate limited but exists
    "gemini-2.0-flash-lite",      // Rate limited but exists - Lightweight
    "gemini-3-pro-image-preview", // Rate limited but exists - Image focused
    "gemini-exp-1206",            // Rate limited but exists - Experimental
  ];

  // Define the AI prompt for Agnishakti fire-safety verification
  const prompt = `You are an AI fire-safety verification system used in the Agnishakti project.

Workflow:
1. A fire or smoke detection model first analyzes live camera footage.
2. When a possible fire is detected, a snapshot image is captured.
3. This image is sent to you for secondary verification to reduce false alarms.

Your task:
- Carefully analyze the image.
- Identify whether real fire or flames are present.
- DISTINGUISH between DANGEROUS UNCONTROLLED FIRES and HARMLESS HOUSEHOLD FIRES.
- **IGNORE** common controlled sources such as:
  - Lighters (cigarette lighters, kitchen lighters)
  - Candles (unless causing a secondary fire)
  - Gas stoves / Cooking flames (unless clearly out of control)
  - Incense sticks / Diyas
- **TRIGGER ALERT** for:
  - Burning paper, books, cloth, furniture, or trash.
  - Large structural fires.
  - Smoke billows indicating a fire source.
  - Any fire that looks uncontrolled or hazardous.

Based on your analysis:
- Confirm or reject the fire detection.
- Estimate confidence level.
- Recommend whether an emergency alert should be triggered.

Respond ONLY in valid JSON format:

{
  "fire_detected": true or false,
  "confidence": "low | medium | high",
  "reason": "brief explanation",
  "action": "trigger_alert | ignore"
}

Do not include any extra text outside the JSON.`;

  // Build request body
  const requestBody = {
    contents: [{
      parts: [
        { text: prompt },
        {
          inlineData: {
            mimeType: mimeType,
            data: base64Image
          }
        }
      ]
    }]
  };

  console.log("[NEXT_BACKEND] [Gemini] Starting model+key fallback loop...");
  console.log("[NEXT_BACKEND] [Gemini] Models to try:", WORKING_MODELS.length);
  console.log("[NEXT_BACKEND] [Gemini] API keys to try:", apiKeys.length);

  let lastError = null;

  // Try each API key
  for (let keyIndex = 0; keyIndex < apiKeys.length; keyIndex++) {
    const apiKey = apiKeys[keyIndex];
    console.log(`[NEXT_BACKEND] [Gemini] Using API key ${keyIndex + 1}/${apiKeys.length}: ${apiKey.substring(0, 10)}...`);

    // Try each model with this API key
    for (const modelName of WORKING_MODELS) {
      try {
        console.log(`[NEXT_BACKEND] [Gemini] Trying model: ${modelName}...`);

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody)
        });

        const data = await response.json();

        if (response.status === 429) {
          console.warn(`[NEXT_BACKEND] [Gemini] ⚠️ Model ${modelName} rate limited (429)`);
          lastError = new Error(`Rate limited: ${modelName}`);
          continue; // Try next model
        }

        if (response.status === 404) {
          console.warn(`[NEXT_BACKEND] [Gemini] ❌ Model ${modelName} not found (404)`);
          lastError = new Error(`Not found: ${modelName}`);
          continue; // Try next model
        }

        if (!response.ok) {
          console.warn(`[NEXT_BACKEND] [Gemini] ❌ Model ${modelName} error: ${response.status}`);
          lastError = new Error(`Error ${response.status}: ${JSON.stringify(data)}`);
          continue; // Try next model
        }

        // Success! Extract the response
        console.log(`[NEXT_BACKEND] [Gemini] ✅ Success with model: ${modelName}`);

        let text = "";
        if (data.candidates && data.candidates[0] && data.candidates[0].content) {
          text = data.candidates[0].content.parts[0].text || "";
        }

        if (!text) {
          console.warn(`[NEXT_BACKEND] [Gemini] ⚠️ Empty response from ${modelName}`);
          lastError = new Error(`Empty response from ${modelName}`);
          continue;
        }

        console.log("[NEXT_BACKEND] [Gemini] Raw response:", text.substring(0, 200));

        // Parse JSON response
        let analysis;
        try {
          const jsonMatch = text.match(/\{[\s\S]*\}/);
          if (!jsonMatch) throw new Error("No valid JSON found in response");
          analysis = JSON.parse(jsonMatch[0]);
        } catch (parseError) {
          console.error("[NEXT_BACKEND] [Gemini] ❌ Failed to parse JSON:", parseError.message);
          const isFireMatch = text.toLowerCase().includes('"fire_detected": true') ||
            text.toLowerCase().includes('"fire_detected":true');
          return {
            isFire: isFireMatch, score: isFireMatch ? 0.7 : 0.3,
            reason: text.substring(0, 500),
            action: isFireMatch ? "trigger_alert" : "ignore",
            sensitive: false, sensitiveReason: "Could not parse sensitivity check"
          };
        }

        // Convert response to internal format
        const isFire = analysis.fire_detected === true || analysis.isFire === true;

        // Convert confidence from string to number
        let confidenceScore;
        if (typeof analysis.confidence === "string") {
          const confStr = analysis.confidence.toLowerCase();
          if (confStr === "high") confidenceScore = 0.9;
          else if (confStr === "medium") confidenceScore = 0.6;
          else if (confStr === "low") confidenceScore = 0.3;
          else confidenceScore = isFire ? 0.7 : 0.3;
        } else if (typeof analysis.confidence === "number") {
          confidenceScore = analysis.confidence;
        } else {
          confidenceScore = isFire ? 0.85 : 0.15;
        }

        console.log("[NEXT_BACKEND] [Gemini] ✅ Verification complete:", {
          isFire,
          score: confidenceScore,
          reason: analysis.reason?.substring(0, 100),
          action: analysis.action
        });

        return {
          isFire,
          score: confidenceScore,
          reason: analysis.reason || analysis.reasoning || "Fire detection completed",
          action: analysis.action || (isFire ? "trigger_alert" : "ignore"),
          fireIndicators: analysis.fireIndicators || [],
          falsePositiveReasons: analysis.falsePositiveReasons || [],
          sensitive: analysis.sensitive === true,
          sensitiveReason: analysis.sensitiveReason || "No sensitive content detected"
        };

      } catch (modelError) {
        console.error(`[NEXT_BACKEND] [Gemini] ❌ Model ${modelName} threw error:`, modelError.message);
        lastError = modelError;
        continue; // Try next model
      }
    }

    // If we get here, all models failed with this API key
    console.warn(`[NEXT_BACKEND] [Gemini] ⚠️ All models failed with API key ${keyIndex + 1}. Trying next key...`);
  }

  // All API keys and models failed
  console.error("[NEXT_BACKEND] [Gemini] ❌ ALL API keys and models failed!");
  return {
    isFire: false, // Safe default
    score: 0.0,
    reason: `Gemini verification failed: ${lastError?.message || "All models failed"}`,
    action: "ignore",
    sensitive: false,
    sensitiveReason: "Could not verify - all attempts failed"
  };
}

/**
 * getActiveAlertsForOwner
 */
export async function getActiveAlertsForOwner(ownerEmail) {
  const safeEmail = normalizeEmail(ownerEmail);
  const houses = await getHousesByOwnerEmail(safeEmail);
  const houseIds = houses.map((h) => h.houseId);
  if (houseIds.length === 0) return [];

  const chunkSize = 10;
  const results = [];
  for (let i = 0; i < houseIds.length; i += chunkSize) {
    const chunk = houseIds.slice(i, i + chunkSize);
    const snap = await db.collection("alerts").where("houseId", "in", chunk).get();
    snap.forEach((d) => {
      const ad = d.data();
      if (ACTIVE_ALERT_STATUSES.includes(ad.status)) results.push(ad);
    });
  }
  return results;
}

/**
 * Fetch active + recent alerts for an owner with single-field query (zero composite index lag).
 */
export async function getAlertsByOwnerEmail(ownerEmail) {
  const safeEmail = normalizeEmail(ownerEmail);
  const housesSnapshot = await db.collection("houses").where("ownerEmail", "==", safeEmail).get();
  const houseIds = housesSnapshot.docs.map((doc) => doc.id);
  if (houseIds.length === 0) return [];

  const alerts = [];
  const tenMinutesAgoMs = Date.now() - 10 * 60 * 1000;
  const recentStatuses = new Set(["REJECTED_BY_GEMINI", "CANCELLED_BY_USER", "RESOLVED", "FALSE_ALARM"]);

  for (let i = 0; i < houseIds.length; i += 10) {
    const chunk = houseIds.slice(i, i + 10);
    try {
      const snap = await db.collection("alerts").where("houseId", "in", chunk).get();
      snap.forEach((doc) => {
        const ad = doc.data();
        if (ACTIVE_ALERT_STATUSES.includes(ad.status)) {
          alerts.push({ id: doc.id, ...ad });
        } else if (recentStatuses.has(ad.status)) {
          const ts = ad.createdAt?.toDate ? ad.createdAt.toDate().getTime() : new Date(ad.createdAt || 0).getTime();
          if (ts >= tenMinutesAgoMs) {
            alerts.push({ id: doc.id, ...ad });
          }
        }
      });
    } catch (err) {
      console.warn("[ALERT] Failed querying chunk:", err.message);
      if (err.code === 8 || String(err.message).includes("Quota exceeded")) break;
    }
  }
  return alerts;
}

// =================================================================
// --- RESPONDER TRACKING & DISPATCH (EXACT IMPLEMENTATION) ---
// =================================================================

/**
 * updateResponderHeartbeat
 * - Updates responder's live location and lastSeen timestamp
 * - Only runs if status is ONLINE (or explicitly passed)
 */
export async function updateResponderHeartbeat({ responderId, responderEmail, location, status }) {
  if (!responderId && !responderEmail) throw new Error("Responder identifier missing");

  // Use email as doc ID if available (normalized), else responderId
  let ref;
  if (responderEmail) {
    ref = db.collection("users").doc(normalizeEmail(responderEmail));
  } else {
    ref = db.collection("users").doc(responderId);
  }

  const updatePayload = {
    lastSeen: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  };

  if (location) {
    updatePayload.currentLocation = {
      lat: location.latitude,
      lng: location.longitude,
      accuracy: location.accuracy || 0,
      timestamp: location.timestamp || new Date().toISOString()
    };
  }

  if (status) {
    updatePayload.status = status;
  }

  // Use set with merge=true to handle case where doc might be missing fields
  await ref.set(updatePayload, { merge: true });
  console.log(`[BACKEND] [Heartbeat] Updated ${responderEmail || responderId} - Status: ${status || 'KEEP'}, Loc: ${location ? 'YES' : 'NO'}`);
  return { success: true };
}

/**
 * findNearestOnlineResponders
 * - Finds ONLINE responders within service radius
 * - Sorts by distance
 * - Returns top N
 */
export async function findNearestOnlineResponders(fireLat, fireLng, radiusKm = 50, limit = 5) {
  console.log(`[BACKEND] [Dispatch] Finding nearest responders to [${fireLat}, ${fireLng}] radius=${radiusKm}km...`);

  // 1. Query ONLINE responders
  const respondersSnap = await db.collection("users")
    .where("role", "==", "provider")
    .where("status", "==", "ONLINE")
    .get();

  if (respondersSnap.empty) {
    console.log(`[BACKEND] [Dispatch] No ONLINE responders found.`);
    return [];
  }

  const candidates = [];
  const now = Date.now();
  const MAX_SILENCE_MS = 5 * 60 * 1000; // 5 minutes

  respondersSnap.forEach(doc => {
    const data = doc.data();

    // Check liveness (lastSeen < 5 mins)
    if (!data.lastSeen) return;
    const lastSeenTime = data.lastSeen.toDate ? data.lastSeen.toDate().getTime() : new Date(data.lastSeen).getTime();
    if (now - lastSeenTime > MAX_SILENCE_MS) {
      // Stale - skip
      return;
    }

    // Check location existence
    if (!data.currentLocation || !data.currentLocation.lat || !data.currentLocation.lng) return;

    // Calculate distance
    const dist = haversineKm(fireLat, fireLng, data.currentLocation.lat, data.currentLocation.lng);

    if (dist <= radiusKm) {
      candidates.push({
        ...data,
        email: doc.id, // Normalized email is the ID
        distKm: dist
      });
    }
  });

  // Sort by distance ASC
  candidates.sort((a, b) => a.distKm - b.distKm);

  // Take top N
  const selected = candidates.slice(0, limit);

  console.log(`[BACKEND] [Dispatch] Found ${candidates.length} candidates. Selected top ${selected.length}.`);
  selected.forEach((c, i) => console.log(`   #${i + 1}: ${c.name} (${c.distKm.toFixed(2)}km)`));

  return selected;
}

/**
 * resetCooldownForUser
 * - Clears all active cooldown/blocked alerts for a user's cameras.
 * - Called on user login to ensure clean slate for demos.
 */
export async function resetCooldownForUser(ownerEmail) {
  console.log(`[BACKEND] [Demo Reset] Clearing cooldown for user: ${ownerEmail}`);

  const safeEmail = normalizeEmail(ownerEmail);

  // 1. Get all houses for this owner
  const housesSnap = await db.collection("houses").where("ownerEmail", "==", safeEmail).get();
  if (housesSnap.empty) {
    console.log(`[BACKEND] [Demo Reset] No houses found for ${safeEmail}`);
    return { success: true, deletedCount: 0 };
  }

  const houseIds = housesSnap.docs.map(d => d.id);
  console.log(`[BACKEND] [Demo Reset] Found ${houseIds.length} houses`);

  // 2. Get all cameras for these houses
  let cameraIds = [];
  for (let i = 0; i < houseIds.length; i += 10) {
    const chunk = houseIds.slice(i, i + 10);
    const camerasSnap = await db.collection("cameras").where("houseId", "in", chunk).get();
    camerasSnap.forEach(doc => cameraIds.push(doc.id));
  }

  if (cameraIds.length === 0) {
    console.log(`[BACKEND] [Demo Reset] No cameras found for user`);
    return { success: true, deletedCount: 0 };
  }

  console.log(`[BACKEND] [Demo Reset] Found ${cameraIds.length} cameras`);

  // 3. Delete ALL active alerts for these cameras (regardless of status)
  let deletedCount = 0;
  for (let i = 0; i < cameraIds.length; i += 10) {
    const chunk = cameraIds.slice(i, i + 10);
    const alertsSnap = await db.collection("alerts").where("cameraId", "in", chunk).get();

    for (const doc of alertsSnap.docs) {
      try {
        await doc.ref.delete();
        deletedCount++;
        console.log(`[BACKEND] [Demo Reset] Deleted alert ${doc.id}`);
      } catch (err) {
        console.error(`[BACKEND] [Demo Reset] Failed to delete alert ${doc.id}:`, err);
      }
    }
  }

  console.log(`[BACKEND] [Demo Reset] ✅ Cleared ${deletedCount} alerts for ${safeEmail}`);
  return { success: true, deletedCount };
}

/** --------------------------
 * Admin Console & Provisioning
 * -------------------------- */

export async function listAllAccountsAndStations() {
  const [usersSnap, stationsSnap, housesSnap, alertsSnap] = await Promise.all([
    db.collection("users").get(),
    db.collection("fireStations").get(),
    db.collection("houses").get(),
    db.collection("alerts").get(),
  ]);

  const housesByOwner = {};
  const alertsByStation = {};
  const houseStationMap = {};

  housesSnap.forEach((doc) => {
    const h = doc.data();
    const owner = (h.ownerEmail || "").toLowerCase();
    if (owner) housesByOwner[owner] = (housesByOwner[owner] || 0) + 1;
    if (h.nearestFireStationId) {
      houseStationMap[doc.id] = h.nearestFireStationId;
    }
  });

  alertsSnap.forEach((doc) => {
    const a = doc.data();
    const stId = a.nearestFireStationId || houseStationMap[a.houseId];
    if (stId) alertsByStation[stId] = (alertsByStation[stId] || 0) + 1;
  });

  const stationsByEmail = {};
  const stations = stationsSnap.docs.map((doc) => {
    const st = { ...doc.data(), stationId: doc.id };
    const em = (st.email || st.providerEmail || "").toLowerCase();
    if (em) stationsByEmail[em] = st;
    return st;
  });

  const owners = [];
  const admins = [];
  const providersByEmail = {};

  usersSnap.forEach((doc) => {
    const raw = doc.data();
    const canonical = normalizeRole(raw.role);
    const email = (raw.email || doc.id).toLowerCase();
    const item = {
      email,
      name: raw.name || "",
      role: canonical,
      whatsappNumber: raw.whatsappNumber || "",
      propertyCount: housesByOwner[email] || 0,
      assignedStations: raw.assignedStations || [],
      createdAt: raw.createdAt?._seconds ? raw.createdAt._seconds * 1000 : null,
    };

    if (canonical === "admin") {
      admins.push(item);
    } else if (canonical === "provider") {
      providersByEmail[email] = item;
    } else {
      owners.push(item);
    }
  });

  const mergedProviders = stations.map((st) => {
    const em = (st.email || st.providerEmail || "").toLowerCase();
    const usr = providersByEmail[em] || {};
    return {
      stationId: st.stationId,
      stationName: st.name || "Unnamed Station",
      address: st.address || "",
      phone: st.phone || "",
      email: em,
      officerName: usr.name || "",
      coords: st.coords || null,
      alertCount: alertsByStation[st.stationId] || 0,
      createdAt: st.createdAt?._seconds ? st.createdAt._seconds * 1000 : usr.createdAt || null,
    };
  });

  // Include any provider user without a linked fireStations doc yet
  Object.values(providersByEmail).forEach((usr) => {
    if (!stationsByEmail[usr.email]) {
      mergedProviders.push({
        stationId: null,
        stationName: "Unassigned Station Account",
        address: "",
        phone: "",
        email: usr.email,
        officerName: usr.name,
        coords: null,
        alertCount: 0,
        createdAt: usr.createdAt,
      });
    }
  });

  owners.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  mergedProviders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return {
    owners,
    providers: mergedProviders,
    admins,
    stats: {
      totalOwners: owners.length,
      totalProviders: mergedProviders.length,
      totalStations: stations.length,
      totalProperties: housesSnap.size,
      totalAlerts: alertsSnap.size,
    },
  };
}

export async function createProviderWithCredentials({
  email,
  password,
  officerName,
  stationName,
  stationAddress,
  stationPhone,
  coords,
}) {
  const safeEmail = normalizeEmail(email);
  if (!password || password.length < 6) {
    throw new Error("Initial provider password must be at least 6 characters");
  }

  const existingDoc = await db.collection("users").doc(safeEmail).get();
  if (existingDoc.exists) {
    const existingRole = normalizeRole(existingDoc.data()?.role);
    if (existingRole === "admin" || existingRole === "owner") {
      throw new Error(`Email ${safeEmail} is already registered as ${existingRole}`);
    }
  }

  let authUser = null;
  try {
    authUser = await admin.auth().getUserByEmail(safeEmail);
    await admin.auth().updateUser(authUser.uid, {
      password,
      displayName: officerName || stationName,
      emailVerified: true,
    });
  } catch (err) {
    if (err?.code === "auth/user-not-found") {
      authUser = await admin.auth().createUser({
        email: safeEmail,
        password,
        displayName: officerName || stationName,
        emailVerified: true,
      });
    } else {
      throw err;
    }
  }

  const result = await registerFireStation({
    email: safeEmail,
    name: officerName || stationName,
    stationName,
    stationAddress,
    stationPhone,
    coords,
  });

  return {
    success: true,
    uid: authUser?.uid || null,
    email: safeEmail,
    stationId: result.stationId,
  };
}

export async function updateProviderPassword(email, newPassword) {
  const safeEmail = normalizeEmail(email);
  if (!newPassword || newPassword.length < 6) {
    throw new Error("Password must be at least 6 characters");
  }
  const userDoc = await db.collection("users").doc(safeEmail).get();
  if (!userDoc.exists || normalizeRole(userDoc.data()?.role) !== "provider") {
    throw new Error("Target account is not a fire station provider");
  }
  const authUser = await admin.auth().getUserByEmail(safeEmail);
  await admin.auth().updateUser(authUser.uid, { password: newPassword });
  return { success: true, email: safeEmail };
}

export async function deleteProviderStation({ email, stationId }) {
  const safeEmail = normalizeEmail(email);
  if (stationId) {
    await db.collection("fireStations").doc(stationId).delete();
  }
  await db.collection("users").doc(safeEmail).delete();
  try {
    const authUser = await admin.auth().getUserByEmail(safeEmail);
    await admin.auth().deleteUser(authUser.uid);
  } catch {
    // Ignore if already absent in Firebase Auth
  }
  return { success: true };
}