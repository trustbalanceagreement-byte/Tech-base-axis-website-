// Client-side helper for authenticated Admin Session, CSRF headers,
// and isolated Admin-Only Web Push subscription (/admin-push-sw.js).

const DEVICE_ID_STORAGE_KEY = 'tba_admin_device_id_v1';
const CSRF_STORAGE_KEY = 'tba_admin_csrf_v1';
const BEARER_STORAGE_KEY = 'tba_admin_bearer_v1';

let inMemoryCsrfToken = '';
let inMemoryBearerToken = '';

function readSessionValue(key: string): string {
  try {
    return typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(key) || '') : '';
  } catch {
    return '';
  }
}

function writeSessionValue(key: string, val: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (val) sessionStorage.setItem(key, val);
      else sessionStorage.removeItem(key);
    }
  } catch {}
}

export function getOrCreateAdminDeviceId(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && existing.length >= 8) return existing;
      const generated = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
      return generated;
    }
  } catch {}
  return `dev-${Date.now().toString(36)}`;
}

export function setAdminSessionTokens(csrfToken?: string, sessionToken?: string): void {
  if (csrfToken !== undefined) {
    inMemoryCsrfToken = csrfToken;
    writeSessionValue(CSRF_STORAGE_KEY, csrfToken);
  }
  if (sessionToken !== undefined) {
    inMemoryBearerToken = sessionToken;
    writeSessionValue(BEARER_STORAGE_KEY, sessionToken);
  }
}

export function clearAdminSessionTokens(): void {
  inMemoryCsrfToken = '';
  inMemoryBearerToken = '';
  writeSessionValue(CSRF_STORAGE_KEY, '');
  writeSessionValue(BEARER_STORAGE_KEY, '');
}

export function hasAdminSessionTokens(): boolean {
  return Boolean(
    inMemoryCsrfToken ||
    readSessionValue(CSRF_STORAGE_KEY) ||
    inMemoryBearerToken ||
    readSessionValue(BEARER_STORAGE_KEY)
  );
}

export function getAdminAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const csrf = inMemoryCsrfToken || readSessionValue(CSRF_STORAGE_KEY);
  const bearer = inMemoryBearerToken || readSessionValue(BEARER_STORAGE_KEY);
  if (csrf) headers['X-CSRF-Token'] = csrf;
  if (bearer) headers['Authorization'] = `Bearer ${bearer}`;
  return headers;
}

export async function establishAdminSession(params: {
  email?: string;
  password?: string;
  firebaseIdToken?: string;
}): Promise<{ ok: boolean; email?: string; csrfToken?: string; error?: string }> {
  try {
    const deviceId = getOrCreateAdminDeviceId();
    const res = await fetch('/api/admin/session', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...params,
        deviceId
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.authenticated) {
      setAdminSessionTokens(data.csrfToken || '', data.sessionToken || '');
      return { ok: true, email: data.email, csrfToken: data.csrfToken };
    }
    return { ok: false, error: data?.error || `HTTP ${res.status}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Network error establishing admin session' };
  }
}

export async function ensureAdminSessionFromServer(): Promise<boolean> {
  try {
    const res = await fetch('/api/admin/session', {
      method: 'GET',
      credentials: 'include',
      headers: getAdminAuthHeaders(),
      cache: 'no-store'
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));
    if (data?.authenticated && data?.csrfToken) {
      setAdminSessionTokens(data.csrfToken, undefined);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getAdminPushRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register('/admin-push-sw.js', {
      scope: '/admin-push/'
    });

    if (reg.active) return reg;

    const worker = reg.installing || reg.waiting;
    if (worker) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 4000);
        const onChange = () => {
          if (worker.state === 'activated' || reg.active) {
            clearTimeout(timer);
            worker.removeEventListener('statechange', onChange);
            resolve();
          }
        };
        worker.addEventListener('statechange', onChange);
      });
    }
    return reg;
  } catch {
    return null;
  }
}

export async function subscribeAdminDevicePush(options?: {
  requestPermission?: boolean;
}): Promise<{ ok: boolean; permission: NotificationPermission | 'unsupported'; reason?: string }> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return { ok: false, permission: 'unsupported', reason: 'Web Push not supported in this browser.' };
  }

  let permission: NotificationPermission = Notification.permission;
  if (options?.requestPermission && permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission !== 'granted') {
    return { ok: false, permission, reason: 'Browser notification permission not granted.' };
  }

  const hasSession = await ensureAdminSessionFromServer();
  if (!hasSession) {
    return { ok: false, permission, reason: 'Authenticated admin session required.' };
  }

  try {
    const vapidRes = await fetch('/api/admin/vapid-public-key', {
      method: 'GET',
      credentials: 'include',
      headers: getAdminAuthHeaders(),
      cache: 'no-store'
    });
    const vapidData = await vapidRes.json().catch(() => ({}));
    if (!vapidRes.ok || !vapidData?.publicKey) {
      return { ok: false, permission, reason: 'Could not retrieve server VAPID public key.' };
    }

    const reg = await getAdminPushRegistration();
    if (!reg || !reg.pushManager) {
      return { ok: false, permission, reason: 'Admin push service worker registration unavailable.' };
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(vapidData.publicKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer
      });
    }

    const deviceId = getOrCreateAdminDeviceId();
    const onesignalSubId = window.OneSignal?.User?.PushSubscription?.id || null;

    const regRes = await fetch('/api/register-admin-device', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders()
      },
      body: JSON.stringify({
        deviceId,
        pushSubscription: sub.toJSON(),
        subscriptionId: onesignalSubId
      })
    });

    if (!regRes.ok) {
      const errData = await regRes.json().catch(() => ({}));
      return { ok: false, permission, reason: errData?.error || `HTTP ${regRes.status}` };
    }

    return { ok: true, permission };
  } catch (err: any) {
    return { ok: false, permission, reason: err?.message || 'Push subscription failed.' };
  }
}

export async function registerOneSignalIdWithAdminSession(onesignalSubscriptionId?: string | null): Promise<void> {
  if (!onesignalSubscriptionId || onesignalSubscriptionId.length <= 10) return;
  if (!hasAdminSessionTokens()) return;
  try {
    await fetch('/api/register-admin-device', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders()
      },
      body: JSON.stringify({
        deviceId: getOrCreateAdminDeviceId(),
        subscriptionId: onesignalSubscriptionId
      })
    });
  } catch {}
}

export async function logoutAdminSession(): Promise<void> {
  const deviceId = getOrCreateAdminDeviceId();
  let endpoint: string | undefined;
  let onesignalSubscriptionId: string | undefined;

  try {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        if (reg.scope.includes('/admin-push/')) {
          const sub = await reg.pushManager?.getSubscription();
          if (sub) {
            endpoint = sub.endpoint;
            await sub.unsubscribe().catch(() => {});
          }
        }
      }
    }
  } catch {}

  try {
    if (typeof window !== 'undefined') {
      onesignalSubscriptionId = window.OneSignal?.User?.PushSubscription?.id || undefined;
    }
  } catch {}

  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders()
      },
      body: JSON.stringify({
        deviceId,
        endpoint,
        onesignalSubscriptionId
      })
    });
  } catch {}

  clearAdminSessionTokens();
}
