import "dotenv/config";
import fs from "fs";
import path from "path";
import { initializeApp, getApps, getApp, cert, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getMessaging } from "firebase-admin/messaging";
import { getFirestore } from "firebase-admin/firestore";
import {
  syncFcmAdminDevicesToSupabase,
  getFcmAdminDevicesFromSupabase,
  syncFcmLogsToSupabase,
  getFcmLogsFromSupabase
} from "./supabaseHelper.ts";
import {
  recordRecentNotification,
  type AdminNotificationEvent
} from "./onesignalService.ts";
import { recordInquiryFromNotification } from "./inquiryHelper.ts";

export const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "my-portfolio-website-d9419";

function getAdminEmails(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (fromEnv.length) return fromEnv;
  return ["techbaseaxis@gmail.com", "techbaseaixe@gmail.com", "bgho40185@gmail.com"];
}

let cachedCredentialMode: "service_account_json" | "env_cert" | "adc_or_project_only" = "adc_or_project_only";

function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawJson && rawJson.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(rawJson);
      cachedCredentialMode = "service_account_json";
      return initializeApp({
        credential: cert(parsed),
        projectId: parsed.project_id || FIREBASE_PROJECT_ID
      });
    } catch (err: any) {
      console.warn("[FCM] Invalid FIREBASE_SERVICE_ACCOUNT_JSON:", err?.message || err);
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (clientEmail && privateKey) {
    cachedCredentialMode = "env_cert";
    return initializeApp({
      credential: cert({
        projectId: FIREBASE_PROJECT_ID,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, "\n")
      }),
      projectId: FIREBASE_PROJECT_ID
    });
  }

  cachedCredentialMode = "adc_or_project_only";
  return initializeApp({ projectId: FIREBASE_PROJECT_ID });
}

export function isFcmMessagingConfigured(): boolean {
  getAdminApp();
  return (
    cachedCredentialMode === "service_account_json" ||
    cachedCredentialMode === "env_cert" ||
    Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS) ||
    Boolean(process.env.FUNCTION_TARGET && process.env.FIREBASE_CONFIG)
  );
}

export interface AdminDeviceRecord {
  deviceId: string;
  adminUid: string;
  adminEmail: string;
  role: "admin";
  token: string;
  deviceLabel: string;
  active: boolean;
  authorizedAt: string;
  lastRefreshedAt: string;
  revokedAt?: string | null;
  revokedReason?: string | null;
}

export interface AdminNotificationLog {
  id: string;
  eventType: string;
  title: string;
  body: string;
  targetDeviceId: string | null;
  targetAdminUid: string | null;
  status: "sent" | "failed" | "skipped";
  messageId?: string;
  error?: string;
  idempotencyKey?: string;
  timestamp: string;
}

const dataDir = path.join(process.cwd(), "data");
const devicesFilePath = path.join(dataDir, "fcm_admin_devices.json");
const logsFilePath = path.join(dataDir, "fcm_notification_logs.json");
const idempotencyFilePath = path.join(dataDir, "fcm_idempotency.json");

function ensureDataDir() {
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  } catch (_) {}
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
    }
  } catch (_) {}
  return fallback;
}

function writeJsonFile(filePath: string, data: any) {
  try {
    ensureDataDir();
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  } catch (_) {}
}

let devicesHydrated = false;
async function loadDevices(): Promise<AdminDeviceRecord[]> {
  const local = readJsonFile<AdminDeviceRecord[]>(devicesFilePath, []);
  if (!devicesHydrated) {
    devicesHydrated = true;
    try {
      const supa = await getFcmAdminDevicesFromSupabase();
      if (Array.isArray(supa) && supa.length > 0 && local.length === 0) {
        writeJsonFile(devicesFilePath, supa);
        return supa as AdminDeviceRecord[];
      }
    } catch (_) {}
  }
  return Array.isArray(local) ? local : [];
}

async function saveDevices(devices: AdminDeviceRecord[]): Promise<void> {
  writeJsonFile(devicesFilePath, devices);
  syncFcmAdminDevicesToSupabase(devices).catch(() => {});
}

async function syncDeviceToFirestoreBestEffort(device: AdminDeviceRecord): Promise<void> {
  if (!isFcmMessagingConfigured()) return;
  try {
    const db = getFirestore(getAdminApp());
    await db.collection("admin_devices").doc(device.deviceId).set(device, { merge: true });
  } catch (_) {
    // Non-fatal when running without Firestore IAM on preview
  }
}

async function loadLogs(): Promise<AdminNotificationLog[]> {
  const local = readJsonFile<AdminNotificationLog[]>(logsFilePath, []);
  if (local.length === 0) {
    try {
      const supa = await getFcmLogsFromSupabase();
      if (Array.isArray(supa) && supa.length > 0) {
        writeJsonFile(logsFilePath, supa);
        return supa as AdminNotificationLog[];
      }
    } catch (_) {}
  }
  return Array.isArray(local) ? local : [];
}

async function appendLog(entry: AdminNotificationLog): Promise<void> {
  const current = await loadLogs();
  const next = [entry, ...current].slice(0, 100);
  writeJsonFile(logsFilePath, next);
  syncFcmLogsToSupabase(next).catch(() => {});
  if (isFcmMessagingConfigured()) {
    try {
      const db = getFirestore(getAdminApp());
      await db.collection("admin_notification_logs").doc(entry.id).set(entry);
    } catch (_) {}
  }
}

// Persistent + In-Memory Idempotency (15-minute TTL)
const memoryIdempotency = new Map<string, number>();

async function acquireIdempotencyLock(key: string): Promise<boolean> {
  if (!key) return true;
  const now = Date.now();
  const ttlMs = 15 * 60 * 1000;

  for (const [k, ts] of memoryIdempotency.entries()) {
    if (now - ts > ttlMs) memoryIdempotency.delete(k);
  }
  if (memoryIdempotency.has(key)) {
    return false;
  }

  const stored = readJsonFile<Record<string, number>>(idempotencyFilePath, {});
  const cleaned: Record<string, number> = {};
  for (const [k, ts] of Object.entries(stored)) {
    if (now - Number(ts) <= ttlMs) cleaned[k] = Number(ts);
  }
  if (cleaned[key]) {
    memoryIdempotency.set(key, cleaned[key]);
    return false;
  }

  // Also attempt atomic Firestore lock when Admin SDK is configured
  if (isFcmMessagingConfigured()) {
    try {
      const safeKey = key.replace(/[^a-zA-Z0-9_:-]/g, "_").slice(0, 120);
      const db = getFirestore(getAdminApp());
      await db.collection("notification_idempotency").doc(safeKey).create({
        key,
        createdAt: new Date(now).toISOString(),
        expiresAt: now + ttlMs
      });
    } catch (err: any) {
      // ALREADY_EXISTS (code 6) means another backend instance / Cloud Function already sent this event!
      if (err?.code === 6 || String(err?.message || "").includes("ALREADY_EXISTS")) {
        memoryIdempotency.set(key, now);
        return false;
      }
    }
  }

  memoryIdempotency.set(key, now);
  cleaned[key] = now;
  writeJsonFile(idempotencyFilePath, cleaned);
  return true;
}

export interface VerifiedAdminIdentity {
  uid: string;
  email: string;
}

/**
 * Verifies the Firebase ID Token from `Authorization: Bearer <token>` and validates
 * that the caller is an authorized Admin email. Never trusts client-supplied UID/role.
 */
export async function verifyAdminBearerToken(authHeader?: string | string[]): Promise<VerifiedAdminIdentity> {
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!raw || !raw.startsWith("Bearer ")) {
    const err: any = new Error("Missing or invalid Authorization Bearer token");
    err.status = 401;
    throw err;
  }

  const idToken = raw.slice("Bearer ".length).trim();
  if (!idToken) {
    const err: any = new Error("Empty Firebase ID token");
    err.status = 401;
    throw err;
  }

  let decoded: any;
  try {
    decoded = await getAuth(getAdminApp()).verifyIdToken(idToken);
  } catch (verifyErr: any) {
    const err: any = new Error(`Invalid or expired Firebase ID token: ${verifyErr?.message || "unauthorized"}`);
    err.status = 401;
    throw err;
  }

  const email = String(decoded?.email || "").trim().toLowerCase();
  const allowedAdmins = getAdminEmails();
  if (!email || !allowedAdmins.includes(email)) {
    const err: any = new Error("Forbidden: Only authorized Admin accounts can perform this operation.");
    err.status = 403;
    throw err;
  }

  const provider = decoded?.firebase?.sign_in_provider;
  if (!decoded?.email_verified && provider !== "password") {
    const err: any = new Error("Forbidden: Admin email must be verified.");
    err.status = 403;
    throw err;
  }

  return { uid: String(decoded.uid), email };
}

function isValidDeviceId(id: string): boolean {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{4,128}$/.test(id);
}

function isValidFcmToken(token: string): boolean {
  return typeof token === "string" && token.trim().length >= 20 && token.trim().length <= 512;
}

/**
 * Registers and binds an FCM device token to the verified Admin UID.
 * Enforces single active Admin device policy and explicit authorization for device switching.
 */
export async function registerAdminFcmDevice(params: {
  admin: VerifiedAdminIdentity;
  deviceId: string;
  token: string;
  deviceLabel?: string;
  explicitAuthorize?: boolean;
}): Promise<{
  success: boolean;
  status: number;
  code?: string;
  error?: string;
  device?: Omit<AdminDeviceRecord, "token">;
  revokedCount?: number;
}> {
  const { admin, deviceId, token, deviceLabel, explicitAuthorize } = params;

  if (!isValidDeviceId(deviceId)) {
    return { success: false, status: 400, error: "Invalid deviceId format." };
  }
  if (!isValidFcmToken(token)) {
    return { success: false, status: 400, error: "Invalid FCM registration token." };
  }

  const devices = await loadDevices();
  const activeOther = devices.filter((d) => d.active && d.deviceId !== deviceId);

  if (activeOther.length > 0 && !explicitAuthorize) {
    return {
      success: false,
      status: 409,
      code: "ANOTHER_DEVICE_ACTIVE",
      error: "Another admin device is already authorized for push notifications. Explicit authorization is required to switch devices."
    };
  }

  const now = new Date().toISOString();
  let revokedCount = 0;

  const updatedDevices: AdminDeviceRecord[] = devices.map((d) => {
    if (d.deviceId !== deviceId && d.active) {
      revokedCount++;
      const revoked: AdminDeviceRecord = {
        ...d,
        active: false,
        revokedAt: now,
        revokedReason: "replaced_by_explicit_admin_authorization"
      };
      syncDeviceToFirestoreBestEffort(revoked).catch(() => {});
      return revoked;
    }
    return d;
  });

  const existingIndex = updatedDevices.findIndex((d) => d.deviceId === deviceId);
  const nextRecord: AdminDeviceRecord = {
    deviceId,
    adminUid: admin.uid,
    adminEmail: admin.email,
    role: "admin",
    token: token.trim(),
    deviceLabel: (deviceLabel || "Admin Browser").slice(0, 200),
    active: true,
    authorizedAt: existingIndex >= 0 && updatedDevices[existingIndex].active ? updatedDevices[existingIndex].authorizedAt : now,
    lastRefreshedAt: now,
    revokedAt: null,
    revokedReason: null
  };

  if (existingIndex >= 0) {
    updatedDevices[existingIndex] = nextRecord;
  } else {
    updatedDevices.unshift(nextRecord);
  }

  await saveDevices(updatedDevices);
  await syncDeviceToFirestoreBestEffort(nextRecord);

  const { token: _omitted, ...safeSummary } = nextRecord;
  return {
    success: true,
    status: 200,
    device: safeSummary,
    revokedCount
  };
}

/**
 * Refreshes the FCM token ONLY if this exact deviceId is already the active authorized device
 * bound to the same Admin UID.
 */
export async function refreshAdminFcmToken(params: {
  admin: VerifiedAdminIdentity;
  deviceId: string;
  token: string;
}): Promise<{ success: boolean; status: number; error?: string }> {
  const { admin, deviceId, token } = params;
  if (!isValidDeviceId(deviceId) || !isValidFcmToken(token)) {
    return { success: false, status: 400, error: "Invalid deviceId or FCM token." };
  }

  const devices = await loadDevices();
  const idx = devices.findIndex((d) => d.deviceId === deviceId && d.active);
  if (idx < 0) {
    return { success: false, status: 403, error: "Device is not currently authorized for admin notifications." };
  }
  if (devices[idx].adminUid !== admin.uid) {
    return { success: false, status: 403, error: "Device is bound to a different Admin UID." };
  }

  devices[idx] = {
    ...devices[idx],
    token: token.trim(),
    lastRefreshedAt: new Date().toISOString()
  };

  await saveDevices(devices);
  await syncDeviceToFirestoreBestEffort(devices[idx]);
  return { success: true, status: 200 };
}

/**
 * Revokes/deactivates an Admin device registration (e.g., on logout or manual revoke).
 */
export async function revokeAdminFcmDevice(params: {
  admin: VerifiedAdminIdentity;
  deviceId?: string;
  revokeAll?: boolean;
}): Promise<{ success: boolean; status: number; revokedCount: number }> {
  const { admin, deviceId, revokeAll } = params;
  const devices = await loadDevices();
  const now = new Date().toISOString();
  let revokedCount = 0;

  const updated = devices.map((d) => {
    const matchesDevice = deviceId ? d.deviceId === deviceId : false;
    const matchesOwner = d.adminUid === admin.uid || d.adminEmail === admin.email;
    if (d.active && matchesOwner && (revokeAll || matchesDevice)) {
      revokedCount++;
      const next: AdminDeviceRecord = {
        ...d,
        active: false,
        revokedAt: now,
        revokedReason: revokeAll ? "admin_revoked_all" : "admin_logout_or_revoke"
      };
      syncDeviceToFirestoreBestEffort(next).catch(() => {});
      return next;
    }
    return d;
  });

  if (revokedCount > 0) {
    await saveDevices(updated);
  }
  return { success: true, status: 200, revokedCount };
}

export async function getAdminFcmDeviceStatus(params: {
  admin: VerifiedAdminIdentity;
  deviceId?: string;
}): Promise<{
  fcmBackendReady: boolean;
  thisDeviceActive: boolean;
  anotherDeviceActive: boolean;
  activeDevice: Omit<AdminDeviceRecord, "token"> | null;
  totalDevicesCount: number;
}> {
  const devices = await loadDevices();
  const activeDevices = devices.filter((d) => d.active);
  const primaryActive = activeDevices[0] || null;
  const thisDeviceActive = Boolean(
    params.deviceId && activeDevices.some((d) => d.deviceId === params.deviceId && d.adminUid === params.admin.uid)
  );
  const anotherDeviceActive = Boolean(
    activeDevices.length > 0 && !thisDeviceActive
  );

  let safeActive: Omit<AdminDeviceRecord, "token"> | null = null;
  if (primaryActive) {
    const { token: _t, ...rest } = primaryActive;
    safeActive = rest;
  }

  return {
    fcmBackendReady: isFcmMessagingConfigured(),
    thisDeviceActive,
    anotherDeviceActive,
    activeDevice: safeActive,
    totalDevicesCount: devices.length
  };
}

export async function getAdminFcmLogs(): Promise<AdminNotificationLog[]> {
  return loadLogs();
}

function formatCurrency(val?: number | string): string {
  if (val === undefined || val === null || val === "") return "";
  const num = typeof val === "string" ? parseFloat(val.replace(/[^0-9.]/g, "")) : val;
  if (isNaN(num)) return String(val).replace(/₹/g, "").trim();
  return num.toLocaleString("en-IN");
}

function resolveBusinessEventType(event: AdminNotificationEvent & { planCategory?: string }): string {
  const rawType = String(event.eventType || "contact_enquiry");
  if (rawType === "package_booking" || rawType === "payment_success") {
    const pkgLower = String(event.packageName || event.selectedPackage || "").toLowerCase();
    const detailsLower = String(event.details || "").toLowerCase();
    if (
      event.planCategory === "maintenance" ||
      pkgLower.includes("maintenance") ||
      detailsLower.includes("maintenance")
    ) {
      return "maintenance_booking";
    }
  }
  return rawType;
}

export function buildFcmNotificationPayload(event: AdminNotificationEvent & { planCategory?: string }): {
  resolvedType: string;
  title: string;
  body: string;
  deepLink: string;
} {
  const clientName = (event.clientName || "Client").trim();
  const resolvedType = resolveBusinessEventType(event);
  let title = "Tech Base Axis Alert";
  let body = `${clientName} performed an action. Please check your Admin Panel.`;
  let deepLink = "/admin?tab=inquiries";

  switch (resolvedType) {
    case "appointment": {
      const dateStr = event.date || event.appointmentDate || "";
      const timeStr = event.time || event.appointmentTime || "";
      const when = dateStr ? ` for ${dateStr}${timeStr ? ` at ${timeStr}` : ""}` : "";
      title = "New Appointment Booking";
      body = `A new client (${clientName}) has booked an appointment${when}. Please check your Admin Panel.`;
      const ref = event.appointmentId || event.inquiryId || "";
      deepLink = ref ? `/admin?tab=inquiries&id=${encodeURIComponent(ref)}` : "/admin?tab=inquiries";
      break;
    }

    case "review_submitted": {
      const stars = Number(event.rating) || 0;
      const ratingNote = stars ? ` (${stars}/5)` : "";
      title = "New Client Review";
      body = `A new client review has been submitted by ${clientName}${ratingNote}. Please review it.`;
      deepLink = "/admin?tab=inquiries";
      break;
    }

    case "account_created":
    case "user_signup": {
      title = "New Customer Registration";
      body = `A new customer (${clientName}) has successfully registered on your website.`;
      deepLink = "/admin?tab=activity";
      break;
    }

    case "maintenance_booking": {
      const pkgName = event.packageName || event.selectedPackage || "Maintenance Plan";
      title = "New Maintenance Request";
      body = `A customer (${clientName}) has submitted a new maintenance service request (${pkgName}).`;
      deepLink = "/admin?tab=plans";
      break;
    }

    case "package_booking": {
      const pkgName = event.packageName || event.selectedPackage || "Service Package";
      const amountVal = formatCurrency(event.packagePrice || event.totalPrice || event.amount);
      title = "New Package Booking";
      body = amountVal
        ? `A customer (${clientName}) has submitted a new package booking request for ${pkgName} (₹${amountVal}).`
        : `A customer (${clientName}) has submitted a new package booking request for ${pkgName}.`;
      deepLink = "/admin?tab=plans";
      break;
    }

    case "payment_success": {
      const pkgName = event.packageName || event.selectedPackage || "Service Package";
      const amountVal = formatCurrency(event.amount || event.packagePrice || event.totalPrice);
      title = "New Package Booking";
      body = amountVal
        ? `Payment of ₹${amountVal} verified from ${clientName} for ${pkgName}. Please check your Admin Panel.`
        : `A customer (${clientName}) completed payment for ${pkgName}.`;
      deepLink = "/admin?tab=plans";
      break;
    }

    case "quote_request": {
      const websiteType = event.websiteType || event.service || "Website Project";
      title = "New Quote Request";
      body = `${clientName} requested a quote for ${websiteType}. Please check your Admin Panel.`;
      const ref = event.quoteId || event.inquiryId || "";
      deepLink = ref ? `/admin?tab=inquiries&id=${encodeURIComponent(ref)}` : "/admin?tab=inquiries";
      break;
    }

    case "contact_enquiry":
    case "inquiry_message": {
      title = "New Client Enquiry";
      body = `${clientName} sent a new enquiry. Please check your Admin Panel.`;
      const ref = event.enquiryId || event.inquiryId || "";
      deepLink = ref ? `/admin?tab=inquiries&id=${encodeURIComponent(ref)}` : "/admin?tab=inquiries";
      break;
    }

    default: {
      title = "Tech Base Axis Notification";
      body = `${clientName} submitted a new request. Please check your Admin Panel.`;
      deepLink = "/admin?tab=inquiries";
    }
  }

  if (event.targetUrl) {
    deepLink = event.targetUrl;
  }

  return { resolvedType, title, body, deepLink };
}

/**
 * Sends a real-time FCM push notification strictly to the single authorized, active Admin device.
 * Never broadcasts to topics or client/visitor devices. Enforces idempotency and cleans up invalid tokens.
 */
export async function sendAdminFcmNotification(
  eventData: AdminNotificationEvent & { planCategory?: string; skipRecord?: boolean }
): Promise<{
  success: boolean;
  id?: string;
  recipients?: number;
  cached?: boolean;
  errors?: string[];
  code?: string;
}> {
  if (!eventData.skipRecord) {
    try {
      recordRecentNotification(eventData);
    } catch (_) {}
    try {
      recordInquiryFromNotification(eventData);
    } catch (_) {}
  }

  const { resolvedType, title, body, deepLink } = buildFcmNotificationPayload(eventData);

  const referenceId =
    eventData.idempotencyKey ||
    eventData.bookingId ||
    eventData.appointmentId ||
    eventData.quoteId ||
    eventData.enquiryId ||
    eventData.inquiryId ||
    eventData.paymentId ||
    eventData.revisionId ||
    eventData.ticketId ||
    eventData.clientId ||
    "";

  const idempotencyKey = referenceId ? `${resolvedType}:${referenceId}` : "";
  if (idempotencyKey) {
    const acquired = await acquireIdempotencyLock(idempotencyKey);
    if (!acquired) {
      return { success: true, cached: true, recipients: 1 };
    }
  }

  const devices = await loadDevices();
  // Also check Firestore admin_devices if server store is empty and Admin SDK Firestore is available
  let activeDevice = devices.find((d) => d.active && d.role === "admin" && isValidFcmToken(d.token)) || null;
  if (!activeDevice && isFcmMessagingConfigured()) {
    try {
      const snap = await getFirestore(getAdminApp())
        .collection("admin_devices")
        .where("active", "==", true)
        .limit(1)
        .get();
      if (!snap.empty) {
        activeDevice = snap.docs[0].data() as AdminDeviceRecord;
      }
    } catch (_) {}
  }

  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  if (!activeDevice) {
    await appendLog({
      id: logId,
      eventType: resolvedType,
      title,
      body,
      targetDeviceId: null,
      targetAdminUid: null,
      status: "skipped",
      error: "No active authorized admin device registered.",
      idempotencyKey: idempotencyKey || undefined,
      timestamp: now
    });
    return {
      success: false,
      code: "NO_ACTIVE_ADMIN_DEVICE",
      errors: ["No active authorized admin device is registered for push alerts. Open Admin Console on your device and click Enable Push Alerts."]
    };
  }

  if (!isFcmMessagingConfigured()) {
    await appendLog({
      id: logId,
      eventType: resolvedType,
      title,
      body,
      targetDeviceId: activeDevice.deviceId,
      targetAdminUid: activeDevice.adminUid,
      status: "failed",
      error: "Firebase Admin credentials missing on server (FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY).",
      idempotencyKey: idempotencyKey || undefined,
      timestamp: now
    });
    return {
      success: false,
      code: "FCM_CREDENTIALS_MISSING",
      errors: ["Firebase Admin SDK credentials not configured on server. Set FIREBASE_SERVICE_ACCOUNT_JSON (or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY) in server environment."]
    };
  }

  const baseUrl = process.env.APP_URL || "https://www.tbaonline.online";
  const absoluteDeepLink = deepLink.startsWith("http") ? deepLink : `${baseUrl}${deepLink}`;

  try {
    const messageId = await getMessaging(getAdminApp()).send({
      token: activeDevice.token,
      notification: {
        title,
        body
      },
      data: {
        eventType: resolvedType,
        title,
        body,
        clientName: String(eventData.clientName || "Client"),
        clientEmail: String(eventData.clientEmail || eventData.email || ""),
        inquiryId: String(eventData.inquiryId || eventData.bookingId || eventData.appointmentId || eventData.quoteId || eventData.enquiryId || ""),
        referenceId: String(referenceId),
        idempotencyKey: String(idempotencyKey),
        deepLink,
        timestamp: eventData.timestamp || now
      },
      webpush: {
        headers: {
          Urgency: "high"
        },
        notification: {
          title,
          body,
          icon: `${baseUrl}/tab_logo.png`,
          badge: `${baseUrl}/favicon.png`,
          tag: idempotencyKey || `tba-${resolvedType}`,
          requireInteraction: true
        },
        fcmOptions: {
          link: absoluteDeepLink
        }
      }
    });

    await appendLog({
      id: logId,
      eventType: resolvedType,
      title,
      body,
      targetDeviceId: activeDevice.deviceId,
      targetAdminUid: activeDevice.adminUid,
      status: "sent",
      messageId,
      idempotencyKey: idempotencyKey || undefined,
      timestamp: now
    });

    return {
      success: true,
      id: messageId,
      recipients: 1
    };
  } catch (sendErr: any) {
    const errCode = String(sendErr?.code || "");
    const errMsg = String(sendErr?.message || sendErr || "FCM send failed");

    // Automatic invalid/expired token cleanup
    if (
      errCode === "messaging/registration-token-not-registered" ||
      errCode === "messaging/invalid-registration-token" ||
      errCode === "messaging/mismatched-credential"
    ) {
      const updated = devices.map((d) =>
        d.deviceId === activeDevice!.deviceId
          ? { ...d, active: false, revokedAt: now, revokedReason: errCode }
          : d
      );
      await saveDevices(updated);
      await syncDeviceToFirestoreBestEffort({
        ...activeDevice,
        active: false,
        revokedAt: now,
        revokedReason: errCode
      });
    }

    await appendLog({
      id: logId,
      eventType: resolvedType,
      title,
      body,
      targetDeviceId: activeDevice.deviceId,
      targetAdminUid: activeDevice.adminUid,
      status: "failed",
      error: `${errCode}: ${errMsg}`,
      idempotencyKey: idempotencyKey || undefined,
      timestamp: now
    });

    return {
      success: false,
      code: errCode || "FCM_SEND_FAILED",
      errors: [errMsg]
    };
  }
}
