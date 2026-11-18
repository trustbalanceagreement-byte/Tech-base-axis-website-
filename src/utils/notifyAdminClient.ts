// Resilient client-side dispatcher for /api/notify-admin.
// Works seamlessly on Google AI Studio, Cloud Run, Vercel custom domain (www.tbaonline.online),
// and static hosts by falling back to the primary backend only if same-origin /api fails
// or does not yet have TELEGRAM_BOT_TOKEN configured.

const FALLBACK_API_ORIGIN = 'https://ais-pre-msgxrh5i2ex3ckban2mi3o-596832212.asia-southeast1.run.app';

async function postNotify(url: string, payload: Record<string, any>): Promise<any | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    if (!text || text.trim().startsWith('<')) return null;
    const data = JSON.parse(text);
    return { ok: res.ok, status: res.status, data };
  } catch {
    return null;
  }
}

export async function dispatchNotifyAdmin(payload: Record<string, any>): Promise<any | null> {
  const localAttempt = await postNotify('/api/notify-admin', payload);

  const localDeliveredTelegram =
    localAttempt?.ok &&
    (localAttempt.data?.telegram?.status === 'sent' || localAttempt.data?.cached === true);

  if (localDeliveredTelegram) {
    return localAttempt.data;
  }

  // If same-origin /api/notify-admin succeeded with WebPush/OneSignal ONLY (telegram skipped because
  // TELEGRAM_BOT_TOKEN isn't set on that host) OR failed (404/HTML on static custom domain),
  // try the primary Cloud Run backend if we are not already on it.
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const shouldTryFallback =
    (!localAttempt || !localAttempt.ok || localAttempt.data?.telegram?.status === 'skipped') &&
    currentOrigin !== FALLBACK_API_ORIGIN;

  if (shouldTryFallback) {
    const fallbackAttempt = await postNotify(`${FALLBACK_API_ORIGIN}/api/notify-admin`, {
      ...payload,
      // Use distinct idempotency suffix only if local host already recorded 'skipped' in shared cloud ledger
      ...(localAttempt?.data?.telegram?.status === 'skipped' && payload.idempotencyKey
        ? { idempotencyKey: `${payload.idempotencyKey}:tg-fallback` }
        : {})
    });
    if (fallbackAttempt?.ok) {
      return fallbackAttempt.data;
    }
  }

  return localAttempt?.data || null;
}

export async function verifyPaymentWithFallback(payload: Record<string, any>): Promise<Response | null> {
  try {
    const res = await fetch('/api/verify-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      return res;
    }
  } catch {}

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  if (currentOrigin !== FALLBACK_API_ORIGIN) {
    try {
      return await fetch(`${FALLBACK_API_ORIGIN}/api/verify-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {}
  }

  return null;
}
