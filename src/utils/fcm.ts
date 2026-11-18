import { getToken, deleteToken, onMessage, type MessagePayload } from 'firebase/messaging';
import {
  auth,
  db,
  doc,
  setDoc,
  googleProvider,
  signInWithPopup,
  getFirebaseMessaging
} from '../lib/firebase';

const ADMIN_ALLOWED_EMAILS = [
  'techbaseaxis@gmail.com',
  'techbaseaixe@gmail.com',
  'bgho40185@gmail.com'
];

const DEVICE_ID_STORAGE_KEY = 'tba_fcm_admin_device_id';
const DEVICE_AUTHORIZED_FLAG = 'tba_fcm_admin_device_authorized';

function isAllowedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ADMIN_ALLOWED_EMAILS.includes(normalized);
}

export function getOrCreateAdminDeviceId(): string {
  if (typeof window === 'undefined') return 'server_fallback';
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,128}$/.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
        : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const generated = `dev_${randomPart}`.slice(0, 64);
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev_${Date.now()}`;
  }
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Admin Browser';
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Mac OS X/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Device';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${browser} on ${os}${isMobile ? ' (Mobile)' : ' (Desktop)'}`;
}

export async function getCurrentAdminIdToken(interactiveAuthIfNeeded = false): Promise<{
  idToken: string;
  uid: string;
  email: string;
}> {
  let currentUser = auth.currentUser;

  if (!currentUser && interactiveAuthIfNeeded) {
    const cred = await signInWithPopup(auth, googleProvider);
    currentUser = cred.user;
  }

  if (!currentUser) {
    const err: any = new Error('Firebase Admin session not active. Sign in with your verified Admin Google/Firebase account to authorize push alerts on this device.');
    err.code = 'ADMIN_FIREBASE_AUTH_REQUIRED';
    throw err;
  }

  const email = String(currentUser.email || '').trim().toLowerCase();
  if (!isAllowedAdminEmail(email)) {
    const err: any = new Error('Forbidden: Only verified Admin accounts can register push notification devices.');
    err.code = 'NOT_ADMIN_ACCOUNT';
    throw err;
  }

  const idToken = await currentUser.getIdToken(true);
  return { idToken, uid: currentUser.uid, email };
}

async function getFcmServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return undefined;
  }
  const existing = await navigator.serviceWorker.getRegistration('/firebase-cloud-messaging-push-scope');
  if (existing) return existing;
  return navigator.serviceWorker.register('/firebase-messaging-sw.js', {
    scope: '/firebase-cloud-messaging-push-scope'
  });
}

async function obtainBrowserFcmToken(requestPermissionIfDefault: boolean): Promise<string> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    const err: any = new Error('Web Notifications API is not supported in this browser.');
    err.code = 'NOTIFICATIONS_UNSUPPORTED';
    throw err;
  }

  const vapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();
  if (!vapidKey) {
    const err: any = new Error('VITE_FIREBASE_VAPID_KEY is missing. Add your Firebase Web Push VAPID key in environment variables.');
    err.code = 'MISSING_VAPID_KEY';
    throw err;
  }

  let permission = Notification.permission;
  if (permission === 'default' && requestPermissionIfDefault) {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    const err: any = new Error(
      permission === 'denied'
        ? 'Notification permission is blocked in browser settings.'
        : 'Notification permission was not granted.'
    );
    err.code = 'PERMISSION_NOT_GRANTED';
    throw err;
  }

  const messaging = await getFirebaseMessaging();
  if (!messaging) {
    const err: any = new Error('Firebase Cloud Messaging is not supported on this browser/context (requires HTTPS or localhost).');
    err.code = 'FCM_UNSUPPORTED';
    throw err;
  }

  const swReg = await getFcmServiceWorkerRegistration();
  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: swReg
  });

  if (!token) {
    const err: any = new Error('Failed to obtain FCM registration token from Firebase Messaging.');
    err.code = 'FCM_TOKEN_EMPTY';
    throw err;
  }

  return token;
}

export interface FcmDeviceStatusResult {
  fcmBackendReady: boolean;
  thisDeviceActive: boolean;
  anotherDeviceActive: boolean;
  activeDevice: {
    deviceId: string;
    adminUid: string;
    adminEmail: string;
    deviceLabel: string;
    active: boolean;
    authorizedAt: string;
    lastRefreshedAt: string;
  } | null;
  totalDevicesCount: number;
}

export async function getFcmDeviceStatus(): Promise<FcmDeviceStatusResult | null> {
  try {
    const { idToken } = await getCurrentAdminIdToken(false);
    const deviceId = getOrCreateAdminDeviceId();
    const res = await fetch(`/api/fcm/device-status?deviceId=${encodeURIComponent(deviceId)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store'
    });
    if (!res.ok) return null;
    return (await res.json()) as FcmDeviceStatusResult;
  } catch {
    return null;
  }
}

export async function registerAuthorizedAdminFcmDevice(options?: {
  explicitAuthorize?: boolean;
  interactiveAuth?: boolean;
}): Promise<{
  success: boolean;
  code?: string;
  error?: string;
  revokedCount?: number;
}> {
  const explicitAuthorize = options?.explicitAuthorize ?? true;
  const interactiveAuth = options?.interactiveAuth ?? explicitAuthorize;

  try {
    const { idToken, uid, email } = await getCurrentAdminIdToken(interactiveAuth);
    const token = await obtainBrowserFcmToken(explicitAuthorize);
    const deviceId = getOrCreateAdminDeviceId();
    const deviceLabel = getDeviceLabel();

    const res = await fetch('/api/fcm/register-device', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify({
        deviceId,
        token,
        deviceLabel,
        explicitAuthorize
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      return {
        success: false,
        code: data?.code || `HTTP_${res.status}`,
        error: data?.error || 'Failed to register admin FCM device.'
      };
    }

    try {
      localStorage.setItem(DEVICE_AUTHORIZED_FLAG, 'true');
    } catch (_) {}

    // Best-effort sync to Firestore admin_devices (strictly UID-matched in firestore.rules)
    try {
      const now = new Date().toISOString();
      await setDoc(
        doc(db, 'admin_devices', deviceId),
        {
          deviceId,
          adminUid: uid,
          adminEmail: email,
          role: 'admin',
          token,
          deviceLabel,
          active: true,
          authorizedAt: data?.device?.authorizedAt || now,
          lastRefreshedAt: now,
          revokedAt: null
        },
        { merge: true }
      );
    } catch (_) {}

    return {
      success: true,
      revokedCount: data?.revokedCount || 0
    };
  } catch (err: any) {
    return {
      success: false,
      code: err?.code || 'FCM_REGISTER_ERROR',
      error: err?.message || 'Unable to enable Firebase Push Notifications on this device.'
    };
  }
}

/**
 * Passive token refresh on verified Admin sessions.
 * Strictly NEVER auto-registers a new/unauthorized device; only refreshes if THIS device
 * is already the active authorized admin device bound to the same Admin UID.
 */
export async function syncAuthorizedAdminTokenIfActive(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    const status = await getFcmDeviceStatus();
    if (!status || !status.thisDeviceActive) {
      return false;
    }

    const { idToken, uid } = await getCurrentAdminIdToken(false);
    const token = await obtainBrowserFcmToken(false);
    const deviceId = getOrCreateAdminDeviceId();

    const res = await fetch('/api/fcm/refresh-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify({ deviceId, token })
    });

    if (!res.ok) return false;

    try {
      await setDoc(
        doc(db, 'admin_devices', deviceId),
        {
          deviceId,
          adminUid: uid,
          token,
          lastRefreshedAt: new Date().toISOString()
        },
        { merge: true }
      );
    } catch (_) {}

    return true;
  } catch {
    return false;
  }
}

/**
 * Revokes this Admin device (e.g. on Admin logout) and deletes its local FCM token.
 */
export async function revokeAdminFcmDevice(revokeAll = false): Promise<void> {
  const deviceId = getOrCreateAdminDeviceId();

  try {
    localStorage.removeItem(DEVICE_AUTHORIZED_FLAG);
  } catch (_) {}

  try {
    if (auth.currentUser && isAllowedAdminEmail(auth.currentUser.email)) {
      const idToken = await auth.currentUser.getIdToken();
      await fetch('/api/fcm/revoke-device', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({ deviceId, revokeAll })
      }).catch(() => {});

      try {
        await setDoc(
          doc(db, 'admin_devices', deviceId),
          {
            active: false,
            revokedAt: new Date().toISOString(),
            revokedReason: revokeAll ? 'admin_revoked_all' : 'admin_logout'
          },
          { merge: true }
        );
      } catch (_) {}
    }
  } catch (_) {}

  try {
    const messaging = await getFirebaseMessaging();
    if (messaging) {
      await deleteToken(messaging).catch(() => {});
    }
  } catch (_) {}
}

export async function sendAdminFcmTestAlert(): Promise<{
  success: boolean;
  code?: string;
  errors?: string[];
  id?: string;
}> {
  try {
    const { idToken, email } = await getCurrentAdminIdToken(false);
    const res = await fetch('/api/fcm/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify({ email })
    });
    const data = await res.json().catch(() => ({}));
    return data;
  } catch (err: any) {
    return {
      success: false,
      code: err?.code || 'TEST_FAILED',
      errors: [err?.message || 'Unable to send test FCM notification.']
    };
  }
}

export async function getAdminFcmDeliveryLogs(): Promise<any[]> {
  try {
    const { idToken } = await getCurrentAdminIdToken(false);
    const res = await fetch('/api/fcm/logs', {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store'
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.logs) ? data.logs : [];
  } catch {
    return [];
  }
}

export function subscribeForegroundAdminMessages(
  callback: (payload: MessagePayload) => void
): () => void {
  let active = true;
  let unsubscribeFn: (() => void) | null = null;

  getFirebaseMessaging()
    .then((messaging) => {
      if (!active || !messaging) return;
      unsubscribeFn = onMessage(messaging, (payload) => {
        callback(payload);
      });
    })
    .catch(() => {});

  return () => {
    active = false;
    if (unsubscribeFn) {
      try {
        unsubscribeFn();
      } catch (_) {}
    }
  };
}
