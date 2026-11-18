import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onCall, HttpsError, type CallableRequest } from "firebase-functions/v2/https";

initializeApp();

const db = getFirestore();
const messaging = getMessaging();

const ADMIN_EMAILS = new Set([
  "techbaseaxis@gmail.com",
  "techbaseaixe@gmail.com",
  "bgho40185@gmail.com"
]);

const BASE_URL = "https://www.tbaonline.online";

function assertVerifiedAdmin(request: CallableRequest<any>): { uid: string; email: string } {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Authentication is required.");
  }
  const email = String(request.auth.token?.email || "").trim().toLowerCase();
  if (!email || !ADMIN_EMAILS.has(email)) {
    throw new HttpsError("permission-denied", "Only authorized Admin accounts are permitted.");
  }
  const provider = request.auth.token?.firebase?.sign_in_provider;
  if (!request.auth.token?.email_verified && provider !== "password") {
    throw new HttpsError("permission-denied", "Admin email must be verified.");
  }
  return { uid: request.auth.uid, email };
}

async function acquireDistributedIdempotencyLock(key: string): Promise<boolean> {
  if (!key) return true;
  const safeKey = key.replace(/[^a-zA-Z0-9_:-]/g, "_").slice(0, 120);
  const ttlMs = 15 * 60 * 1000;
  try {
    await db.collection("notification_idempotency").doc(safeKey).create({
      key,
      createdAt: new Date().toISOString(),
      expiresAt: Date.now() + ttlMs
    });
    return true;
  } catch (err: any) {
    if (err?.code === 6 || String(err?.message || "").includes("ALREADY_EXISTS")) {
      return false;
    }
    return true;
  }
}

async function dispatchToSingleActiveAdminDevice(params: {
  eventType: string;
  title: string;
  body: string;
  deepLink: string;
  clientName: string;
  referenceId: string;
  idempotencyKey: string;
}) {
  const { eventType, title, body, deepLink, clientName, referenceId, idempotencyKey } = params;
  const now = new Date().toISOString();
  const logId = `cf_log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const acquired = await acquireDistributedIdempotencyLock(idempotencyKey);
  if (!acquired) {
    return { success: true, cached: true, recipients: 1 };
  }

  const snap = await db
    .collection("admin_devices")
    .where("active", "==", true)
    .where("role", "==", "admin")
    .limit(1)
    .get();

  if (snap.empty) {
    await db.collection("admin_notification_logs").doc(logId).set({
      id: logId,
      eventType,
      title,
      body,
      targetDeviceId: null,
      targetAdminUid: null,
      status: "skipped",
      error: "No active authorized admin device registered.",
      idempotencyKey,
      timestamp: now
    });
    return { success: false, code: "NO_ACTIVE_ADMIN_DEVICE" };
  }

  const deviceDoc = snap.docs[0];
  const device = deviceDoc.data() as {
    deviceId: string;
    adminUid: string;
    adminEmail: string;
    token: string;
    active: boolean;
  };

  if (!device.token || device.token.length < 20) {
    return { success: false, code: "INVALID_STORED_TOKEN" };
  }

  const absoluteDeepLink = deepLink.startsWith("http") ? deepLink : `${BASE_URL}${deepLink}`;

  try {
    const messageId = await messaging.send({
      token: device.token,
      notification: { title, body },
      data: {
        eventType,
        title,
        body,
        clientName,
        referenceId,
        idempotencyKey,
        deepLink,
        timestamp: now
      },
      webpush: {
        headers: { Urgency: "high" },
        notification: {
          title,
          body,
          icon: `${BASE_URL}/tab_logo.png`,
          badge: `${BASE_URL}/favicon.png`,
          tag: idempotencyKey || `tba-${eventType}`,
          requireInteraction: true
        },
        fcmOptions: { link: absoluteDeepLink }
      }
    });

    await db.collection("admin_notification_logs").doc(logId).set({
      id: logId,
      eventType,
      title,
      body,
      targetDeviceId: device.deviceId,
      targetAdminUid: device.adminUid,
      status: "sent",
      messageId,
      idempotencyKey,
      timestamp: now
    });

    return { success: true, id: messageId, recipients: 1 };
  } catch (err: any) {
    const errCode = String(err?.code || "");
    if (
      errCode === "messaging/registration-token-not-registered" ||
      errCode === "messaging/invalid-registration-token" ||
      errCode === "messaging/mismatched-credential"
    ) {
      await deviceDoc.ref.set(
        {
          active: false,
          revokedAt: now,
          revokedReason: errCode
        },
        { merge: true }
      );
    }

    await db.collection("admin_notification_logs").doc(logId).set({
      id: logId,
      eventType,
      title,
      body,
      targetDeviceId: device.deviceId,
      targetAdminUid: device.adminUid,
      status: "failed",
      error: `${errCode}: ${err?.message || "Send failed"}`,
      idempotencyKey,
      timestamp: now
    });

    return { success: false, code: errCode || "FCM_SEND_FAILED" };
  }
}

/**
 * Automatic Firestore Trigger A/D/E: Appointments, Package Bookings, Maintenance Requests, Quotes & Enquiries
 */
export const onInquiryCreated = onDocumentCreated("inquiries/{inquiryId}", async (event) => {
  const data = event.data?.data();
  if (!data) return;

  const inquiryId = event.params.inquiryId;
  const clientName = String(data.clientName || "Client").trim();
  const rawType = String(data.eventType || "contact_enquiry");
  const pkgName = String(data.selectedPackage || data.projectType || "").trim();
  const isMaintenance =
    data.planCategory === "maintenance" ||
    rawType === "maintenance_booking" ||
    pkgName.toLowerCase().includes("maintenance") ||
    String(data.details || "").toLowerCase().includes("maintenance");

  let resolvedType = rawType;
  let title = "New Client Enquiry";
  let body = `${clientName} sent a new enquiry. Please check your Admin Panel.`;
  let deepLink = `/admin?tab=inquiries&id=${encodeURIComponent(inquiryId)}`;

  if (rawType === "appointment") {
    resolvedType = "appointment";
    const when = data.appointmentDate
      ? ` for ${data.appointmentDate}${data.appointmentTime ? ` at ${data.appointmentTime}` : ""}`
      : "";
    title = "New Appointment Booking";
    body = `A new client (${clientName}) has booked an appointment${when}. Please check your Admin Panel.`;
  } else if (
    isMaintenance &&
    (rawType === "package_booking" || rawType === "payment_success" || rawType === "maintenance_booking")
  ) {
    resolvedType = "maintenance_booking";
    title = "New Maintenance Request";
    body = `A customer (${clientName}) has submitted a new maintenance service request (${pkgName || "Maintenance Plan"}).`;
    deepLink = "/admin?tab=plans";
  } else if (rawType === "package_booking" || rawType === "payment_success") {
    resolvedType = rawType;
    title = "New Package Booking";
    body = `A customer (${clientName}) has submitted a new package booking request${pkgName ? ` for ${pkgName}` : ""}.`;
    deepLink = "/admin?tab=plans";
  } else if (rawType === "quote_request") {
    resolvedType = "quote_request";
    title = "New Quote Request";
    body = `${clientName} requested a project quote. Please check your Admin Panel.`;
  } else if (rawType === "review_submitted") {
    resolvedType = "review_submitted";
    title = "New Client Review";
    body = `A new client review has been submitted by ${clientName}. Please review it.`;
  }

  const refId = String(data.orderId || data.bookingId || inquiryId);
  const idempotencyKey = `${resolvedType}:${refId}`;

  await dispatchToSingleActiveAdminDevice({
    eventType: resolvedType,
    title,
    body,
    deepLink,
    clientName,
    referenceId: refId,
    idempotencyKey
  });
});

/**
 * Automatic Firestore Trigger C: New Customer Account Registration
 */
export const onActivityEventCreated = onDocumentCreated("activity_events/{eventId}", async (event) => {
  const data = event.data?.data();
  if (!data || data.type !== "signup") return;

  const email = String(data.email || "").trim().toLowerCase();
  if (email && ADMIN_EMAILS.has(email)) return;

  const clientName = String(data.name || email.split("@")[0] || "Customer").trim();
  const refId = String(data.userId || email || event.params.eventId);

  await dispatchToSingleActiveAdminDevice({
    eventType: "account_created",
    title: "New Customer Registration",
    body: `A new customer (${clientName}) has successfully registered on your website.`,
    deepLink: "/admin?tab=activity",
    clientName,
    referenceId: refId,
    idempotencyKey: `account_created:${refId}`
  });
});

/**
 * Callable: Register / Authorize single active Admin Notification Device
 */
export const registerAdminNotificationDevice = onCall(async (request) => {
  const admin = assertVerifiedAdmin(request);
  const { deviceId, token, deviceLabel, explicitAuthorize } = request.data || {};

  if (typeof deviceId !== "string" || !/^[a-zA-Z0-9_-]{4,128}$/.test(deviceId)) {
    throw new HttpsError("invalid-argument", "Invalid deviceId format.");
  }
  if (typeof token !== "string" || token.trim().length < 20) {
    throw new HttpsError("invalid-argument", "Invalid FCM registration token.");
  }

  const activeSnap = await db.collection("admin_devices").where("active", "==", true).get();
  const activeOthers = activeSnap.docs.filter((d) => d.id !== deviceId);

  if (activeOthers.length > 0 && !explicitAuthorize) {
    throw new HttpsError(
      "failed-precondition",
      "Another admin device is already active. Explicit authorization is required to switch devices."
    );
  }

  const now = new Date().toISOString();
  const batch = db.batch();

  for (const docSnap of activeOthers) {
    batch.set(
      docSnap.ref,
      {
        active: false,
        revokedAt: now,
        revokedReason: "replaced_by_explicit_admin_authorization"
      },
      { merge: true }
    );
  }

  batch.set(
    db.collection("admin_devices").doc(deviceId),
    {
      deviceId,
      adminUid: admin.uid,
      adminEmail: admin.email,
      role: "admin",
      token: token.trim(),
      deviceLabel: String(deviceLabel || "Admin Browser").slice(0, 200),
      active: true,
      authorizedAt: now,
      lastRefreshedAt: now,
      revokedAt: null,
      revokedReason: null
    },
    { merge: true }
  );

  await batch.commit();
  return { success: true, deviceId, revokedCount: activeOthers.length };
});

/**
 * Callable: Revoke Admin Notification Device (on logout or manual revoke)
 */
export const revokeAdminNotificationDevice = onCall(async (request) => {
  const admin = assertVerifiedAdmin(request);
  const { deviceId, revokeAll } = request.data || {};
  const now = new Date().toISOString();

  const activeSnap = await db.collection("admin_devices").where("active", "==", true).get();
  const batch = db.batch();
  let revokedCount = 0;

  for (const docSnap of activeSnap.docs) {
    const data = docSnap.data();
    const isOwner = data.adminUid === admin.uid || data.adminEmail === admin.email;
    const isTarget = Boolean(revokeAll) || docSnap.id === deviceId;
    if (isOwner && isTarget) {
      revokedCount++;
      batch.set(
        docSnap.ref,
        {
          active: false,
          revokedAt: now,
          revokedReason: revokeAll ? "admin_revoked_all" : "admin_logout_or_revoke"
        },
        { merge: true }
      );
    }
  }

  if (revokedCount > 0) {
    await batch.commit();
  }
  return { success: true, revokedCount };
});

/**
 * Callable: Send Admin Test Push to the single authorized device
 */
export const sendAdminTestPush = onCall(async (request) => {
  assertVerifiedAdmin(request);
  return dispatchToSingleActiveAdminDevice({
    eventType: "contact_enquiry",
    title: "Tech Base Axis Test Alert",
    body: "Firebase Cloud Messaging is verified and active on this Admin device.",
    deepLink: "/admin?tab=inquiries",
    clientName: "TEST ALERT",
    referenceId: `test_${Date.now()}`,
    idempotencyKey: `test:${Date.now()}`
  });
});
