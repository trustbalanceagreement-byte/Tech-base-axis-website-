import "dotenv/config";
import type webpushTypes from 'web-push';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { getAdminDataFromSupabase, syncAdminDataToSupabase } from './supabaseHelper.js';
import { isAuthorizedAdminEmail, isSessionRevoked, type AdminSessionPayload } from './adminSecurity.js';

function loadWebPush(): typeof webpushTypes {
  const rootPkgUrl = pathToFileURL(path.join(process.cwd(), 'package.json')).href;
  return createRequire(rootPkgUrl)('web-push');
}
const webpush = loadWebPush();

const dataDir = process.env.VERCEL
  ? path.join('/tmp', 'tba_data')
  : path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
  } catch (_) {}
}

const vapidKeysFilePath = path.join(dataDir, 'vapid_keys.json');
const devicesFilePath = path.join(dataDir, 'authorized_admin_devices.json');

export interface WebPushSubscriptionJSON {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface AuthorizedAdminDevice {
  deviceId: string;
  adminEmail: string;
  sessionId: string;
  approved: boolean;
  active: boolean;
  pushSubscription?: WebPushSubscriptionJSON;
  onesignalSubscriptionId?: string;
  userAgent?: string;
  registeredAt: string;
  lastSeenAt: string;
  revokedAt?: string;
}

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let cachedVapidKeys: VapidKeys | null = null;
let vapidConfigured = false;

function loadOrGenerateVapidKeys(): VapidKeys {
  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (envPub && envPriv) {
    cachedVapidKeys = { publicKey: envPub, privateKey: envPriv };
    return cachedVapidKeys;
  }

  if (cachedVapidKeys) return cachedVapidKeys;

  try {
    if (fs.existsSync(vapidKeysFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(vapidKeysFilePath, 'utf8'));
      if (parsed?.publicKey && parsed?.privateKey) {
        cachedVapidKeys = { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
        return cachedVapidKeys;
      }
    }
  } catch (_) {}

  const generated = webpush.generateVAPIDKeys();
  cachedVapidKeys = { publicKey: generated.publicKey, privateKey: generated.privateKey };
  try {
    fs.writeFileSync(vapidKeysFilePath, JSON.stringify(cachedVapidKeys, null, 2), { mode: 0o600, encoding: 'utf8' });
  } catch (_) {}
  syncAdminDataToSupabase('admin/vapid_keys.json', cachedVapidKeys).catch(() => {});
  return cachedVapidKeys;
}

function ensureVapidConfigured(): VapidKeys {
  const keys = loadOrGenerateVapidKeys();
  if (!vapidConfigured) {
    const subject = (process.env.VAPID_SUBJECT || 'mailto:techbaseaxis@gmail.com').trim();
    webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
    vapidConfigured = true;
  }
  return keys;
}

export function getVapidPublicKey(): string {
  const keys = ensureVapidConfigured();
  return keys.publicKey;
}

export function isWebPushConfigured(): boolean {
  try {
    const keys = ensureVapidConfigured();
    return Boolean(keys.publicKey && keys.privateKey);
  } catch {
    return false;
  }
}

// Authorized devices store (deviceId -> AuthorizedAdminDevice)
const deviceStore = new Map<string, AuthorizedAdminDevice>();

function loadDevicesFromDisk(): void {
  try {
    if (fs.existsSync(devicesFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(devicesFilePath, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const d of parsed) {
          if (d && d.deviceId) {
            deviceStore.set(String(d.deviceId), d);
          }
        }
      }
    }
  } catch (_) {}
}
loadDevicesFromDisk();

const webPushHydrationPromise = (async () => {
  try {
    if (!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)) {
      const cloudVapid = await getAdminDataFromSupabase<VapidKeys>('admin/vapid_keys.json');
      if (cloudVapid?.publicKey && cloudVapid?.privateKey) {
        cachedVapidKeys = cloudVapid;
        vapidConfigured = false;
        try {
          fs.writeFileSync(vapidKeysFilePath, JSON.stringify(cloudVapid, null, 2), { mode: 0o600, encoding: 'utf8' });
        } catch (_) {}
      }
    }

    const cloudDevices = await getAdminDataFromSupabase<AuthorizedAdminDevice[]>('admin/authorized_devices.json');
    if (Array.isArray(cloudDevices)) {
      for (const d of cloudDevices) {
        if (d?.deviceId && !deviceStore.has(d.deviceId)) {
          deviceStore.set(d.deviceId, d);
        }
      }
      persistDevices();
    }
  } catch (_) {}
})();

export async function ensureWebPushHydrated(): Promise<void> {
  await Promise.race([webPushHydrationPromise, new Promise((r) => setTimeout(r, 2000))]);
}

function persistDevices(): void {
  const arr = Array.from(deviceStore.values());
  try {
    fs.writeFileSync(devicesFilePath, JSON.stringify(arr, null, 2), 'utf8');
  } catch (_) {}
  syncAdminDataToSupabase('admin/authorized_devices.json', arr).catch(() => {});
}

export function registerAuthorizedAdminDevice(
  session: AdminSessionPayload,
  params: {
    deviceId?: string;
    pushSubscription?: WebPushSubscriptionJSON | null;
    onesignalSubscriptionId?: string | null;
    userAgent?: string;
  }
): AuthorizedAdminDevice {
  const deviceId = (params.deviceId || session.deviceId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (!deviceId) {
    throw new Error('Missing deviceId');
  }

  const now = new Date().toISOString();
  const existing = deviceStore.get(deviceId);

  // If the same push endpoint was previously registered under a different deviceId, deactivate the stale one
  const newEndpoint = params.pushSubscription?.endpoint;
  if (newEndpoint) {
    for (const [k, dev] of deviceStore.entries()) {
      if (k !== deviceId && dev.pushSubscription?.endpoint === newEndpoint) {
        dev.active = false;
        dev.approved = false;
        dev.revokedAt = now;
        deviceStore.set(k, dev);
      }
    }
  }

  const validPushSub =
    params.pushSubscription &&
    typeof params.pushSubscription.endpoint === 'string' &&
    params.pushSubscription.endpoint.startsWith('https://') &&
    params.pushSubscription.keys?.p256dh &&
    params.pushSubscription.keys?.auth
      ? {
          endpoint: params.pushSubscription.endpoint,
          expirationTime: params.pushSubscription.expirationTime ?? null,
          keys: {
            p256dh: String(params.pushSubscription.keys.p256dh),
            auth: String(params.pushSubscription.keys.auth)
          }
        }
      : existing?.pushSubscription;

  const cleanOneSignalId =
    params.onesignalSubscriptionId && String(params.onesignalSubscriptionId).trim().length > 10
      ? String(params.onesignalSubscriptionId).trim()
      : existing?.onesignalSubscriptionId;

  const record: AuthorizedAdminDevice = {
    deviceId,
    adminEmail: session.email,
    sessionId: session.sid,
    approved: true,
    active: true,
    pushSubscription: validPushSub,
    onesignalSubscriptionId: cleanOneSignalId,
    userAgent: params.userAgent ? String(params.userAgent).slice(0, 180) : existing?.userAgent,
    registeredAt: existing?.registeredAt || now,
    lastSeenAt: now,
    revokedAt: undefined
  };

  deviceStore.set(deviceId, record);
  persistDevices();
  return record;
}

export function revokeAdminDevice(params: {
  sessionId?: string;
  deviceId?: string;
  endpoint?: string;
  onesignalSubscriptionId?: string;
}): number {
  const now = new Date().toISOString();
  let revokedCount = 0;

  for (const [id, dev] of deviceStore.entries()) {
    const matches =
      (params.deviceId && dev.deviceId === params.deviceId) ||
      (params.sessionId && dev.sessionId === params.sessionId) ||
      (params.endpoint && dev.pushSubscription?.endpoint === params.endpoint) ||
      (params.onesignalSubscriptionId && dev.onesignalSubscriptionId === params.onesignalSubscriptionId);

    if (matches && (dev.active || dev.approved)) {
      dev.active = false;
      dev.approved = false;
      dev.revokedAt = now;
      deviceStore.set(id, dev);
      revokedCount += 1;
    }
  }

  if (revokedCount > 0) {
    persistDevices();
  }
  return revokedCount;
}

export function getActiveApprovedAdminDevices(): AuthorizedAdminDevice[] {
  const active: AuthorizedAdminDevice[] = [];
  for (const dev of deviceStore.values()) {
    if (
      dev.approved &&
      dev.active &&
      isAuthorizedAdminEmail(dev.adminEmail) &&
      !isSessionRevoked(dev.sessionId)
    ) {
      active.push(dev);
    }
  }
  return active;
}

export function getApprovedAdminOneSignalIds(): string[] {
  const ids = new Set<string>();
  for (const dev of getActiveApprovedAdminDevices()) {
    if (dev.onesignalSubscriptionId && dev.onesignalSubscriptionId.length > 10) {
      ids.add(dev.onesignalSubscriptionId);
    }
  }
  return Array.from(ids);
}

export function listAdminDevicesSanitized(): Array<{
  deviceId: string;
  adminEmail: string;
  approved: boolean;
  active: boolean;
  hasWebPush: boolean;
  hasOneSignal: boolean;
  userAgent?: string;
  registeredAt: string;
  lastSeenAt: string;
  revokedAt?: string;
}> {
  return Array.from(deviceStore.values()).map((d) => ({
    deviceId: d.deviceId,
    adminEmail: d.adminEmail,
    approved: d.approved,
    active: d.active && !isSessionRevoked(d.sessionId),
    hasWebPush: Boolean(d.pushSubscription?.endpoint),
    hasOneSignal: Boolean(d.onesignalSubscriptionId),
    userAgent: d.userAgent,
    registeredAt: d.registeredAt,
    lastSeenAt: d.lastSeenAt,
    revokedAt: d.revokedAt
  }));
}

export interface WebPushDispatchResult {
  success: boolean;
  attempted: number;
  delivered: number;
  failed: number;
  error?: string;
}

export async function sendWebPushToAuthorizedAdmins(payload: {
  title: string;
  body: string;
  deepLink: string;
  eventId: string;
  eventType: string;
}): Promise<WebPushDispatchResult> {
  const targets = getActiveApprovedAdminDevices().filter((d) => Boolean(d.pushSubscription?.endpoint));

  if (targets.length === 0) {
    return {
      success: false,
      attempted: 0,
      delivered: 0,
      failed: 0,
      error: 'No active approved admin browser push subscriptions registered.'
    };
  }

  ensureVapidConfigured();

  const message = JSON.stringify({
    title: payload.title,
    body: payload.body,
    deepLink: payload.deepLink,
    eventId: payload.eventId,
    eventType: payload.eventType,
    timestamp: new Date().toISOString()
  });

  let delivered = 0;
  let failed = 0;
  let changed = false;

  await Promise.all(
    targets.map(async (dev) => {
      if (!dev.pushSubscription) return;
      try {
        await webpush.sendNotification(dev.pushSubscription, message, {
          TTL: 86400,
          urgency: 'high'
        });
        delivered += 1;
      } catch (err: any) {
        failed += 1;
        const statusCode = err?.statusCode;
        // 404 or 410 means browser subscription expired/revoked
        if (statusCode === 404 || statusCode === 410) {
          dev.active = false;
          dev.approved = false;
          dev.revokedAt = new Date().toISOString();
          deviceStore.set(dev.deviceId, dev);
          changed = true;
        }
      }
    })
  );

  if (changed) {
    persistDevices();
  }

  return {
    success: delivered > 0,
    attempted: targets.length,
    delivered,
    failed,
    ...(delivered === 0 && failed > 0 ? { error: 'Push delivery failed for active admin subscriptions.' } : {})
  };
}
