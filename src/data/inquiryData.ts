import { db, collection, deleteDoc, doc, onSnapshot, setDoc } from '../lib/firebase';
import { ClientInquiry } from '../types';
import { getAdminAuthHeaders } from '../utils/adminPush';

// ---------------------------------------------------------------------------
// Client inquiries (appointments, quotes, enquiries, package bookings) are
// saved strictly through the bot-protected backend API (/api/inquiries) so
// bots cannot spam Firestore directly or bypass human verification.
// ---------------------------------------------------------------------------
const COLLECTION = 'inquiries';
const DELETED_INQUIRIES_KEY = 'tech_base_axis_deleted_inquiries_v2';
const DUMMY_IDS = new Set([
  'inq-101',
  'inq-102',
  'inq-103',
  'appt-test-777',
  'appt-live-999',
  'inq-1793961042347-vw6a',
  'inq-1793961042344-vgyz'
]);
const DUMMY_DOMAINS = new Set([
  'sterlingventures.io',
  'vanguardhealth.ai',
  'velocitylabs.co',
  'example.com',
  'example.org',
  'example.net'
]);

export function isClientSideDummyInquiry(inq: any): boolean {
  if (!inq || typeof inq !== 'object') return false;
  const id = String(inq.id || '').trim().toLowerCase();
  if (id && DUMMY_IDS.has(id)) return true;
  const email = String(inq.email || inq.clientEmail || '').trim().toLowerCase();
  if (email === 'test@techbaseaxis.com') return true;
  if (email.includes('@')) {
    const domain = email.split('@')[1]?.trim();
    if (domain && DUMMY_DOMAINS.has(domain)) return true;
  }
  const name = String(inq.clientName || '').trim().toLowerCase();
  if (name === 'bikram test client') return true;
  return false;
}

/** Firestore and JSON endpoints reject `undefined` values, so drop them before sending. */
function clean<T extends Record<string, any>>(obj: T): Record<string, any> {
  return JSON.parse(JSON.stringify(obj));
}

/** Retrieve all IDs of inquiries explicitly deleted by the admin */
export function getDeletedInquiryIds(): Set<string> {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(DELETED_INQUIRIES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return new Set(parsed.map(String));
        }
      }
    }
  } catch (_) {}
  return new Set<string>();
}

/** Permanently record an inquiry ID as deleted so it can NEVER be resurrected */
export function recordDeletedInquiryId(id: string): void {
  try {
    const cleanId = String(id || '').trim();
    if (!cleanId || typeof window === 'undefined') return;
    const current = getDeletedInquiryIds();
    current.add(cleanId);
    localStorage.setItem(DELETED_INQUIRIES_KEY, JSON.stringify(Array.from(current)));
  } catch (_) {}
}

async function api(method: string, url: string, body?: any): Promise<any | null> {
  try {
    const headers: Record<string, string> = {
      ...getAdminAuthHeaders(),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    };
    const r = await fetch(url, {
      method,
      credentials: 'include',
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
    const text = await r.text();
    if (!text || text.trim().startsWith('<')) return null;
    const data = JSON.parse(text);
    if (!r.ok) return { __error: data?.error || `Request failed (${r.status})`, __status: r.status };
    return data;
  } catch (_) {
    return null;
  }
}

const FALLBACK_BACKEND_ORIGIN = 'https://ais-pre-msgxrh5i2ex3ckban2mi3o-596832212.asia-southeast1.run.app';

export interface SaveInquiryResult {
  ok: boolean;
  error?: string;
  notifyProof?: string;
}

/** Verified submission through /api/inquiries (honeypot + fill time + human math check + spam filter). */
export async function submitVerifiedInquiryToCloud(
  inquiry: ClientInquiry,
  verification?: Record<string, any>
): Promise<SaveInquiryResult> {
  const payload = clean({
    ...inquiry,
    ...(verification || {}),
    cloudSavedAt: new Date().toISOString()
  });

  const primary = await api('POST', '/api/inquiries', payload);
  if (primary?.success) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tba_new_inquiry_saved', { detail: clean(inquiry) }));
    }
    return { ok: true, notifyProof: primary._notifyProof };
  }
  if (primary?.__error && primary.__status && primary.__status >= 400 && primary.__status < 500) {
    return { ok: false, error: primary.__error };
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (origin !== FALLBACK_BACKEND_ORIGIN) {
    const fallback = await api('POST', `${FALLBACK_BACKEND_ORIGIN}/api/inquiries`, payload);
    if (fallback?.success) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tba_new_inquiry_saved', { detail: clean(inquiry) }));
      }
      return { ok: true, notifyProof: fallback._notifyProof };
    }
    if (fallback?.__error) {
      return { ok: false, error: fallback.__error };
    }
  }

  return { ok: false, error: primary?.__error || 'Unable to verify and submit right now. Please try again.' };
}

export async function saveInquiryToCloud(
  inquiry: ClientInquiry,
  verification?: Record<string, any>
): Promise<boolean> {
  const res = await submitVerifiedInquiryToCloud(inquiry, verification);
  return res.ok;
}

export async function updateInquiryInCloud(id: string, patch: Partial<ClientInquiry>): Promise<boolean> {
  const cleanedPatch = clean(patch);

  const viaServer = api('PUT', '/api/inquiries', { id, patch: cleanedPatch })
    .then((j) => Boolean(j?.success))
    .catch(() => false);

  const viaFirestore = setDoc(doc(db, COLLECTION, id), cleanedPatch, { merge: true })
    .then(() => true)
    .catch(() => false);

  return (await Promise.all([viaServer, viaFirestore])).some(Boolean);
}

export async function deleteInquiryFromCloud(id: string): Promise<boolean> {
  recordDeletedInquiryId(id);

  const viaServer = api('DELETE', `/api/inquiries?id=${encodeURIComponent(id)}`)
    .then((j) => Boolean(j?.success))
    .catch(() => false);

  const viaFirestore = deleteDoc(doc(db, COLLECTION, id))
    .then(() => true)
    .catch(() => false);

  return (await Promise.all([viaServer, viaFirestore])).some(Boolean);
}

export async function purgeDummyInquiriesFromCloud(): Promise<{ ok: boolean; removedCount: number; error?: string }> {
  const res = await api('POST', '/api/inquiries/purge-dummy', {});
  if (res?.success) {
    if (Array.isArray(res.removedIds)) {
      res.removedIds.forEach((id: string) => recordDeletedInquiryId(id));
    }
    return { ok: true, removedCount: Number(res.removedCount || 0) };
  }
  return { ok: false, removedCount: 0, error: res?.__error || 'Could not clean dummy records.' };
}

/** Direct fetch from server store with deleted & dummy inquiries filtered out */
export async function fetchServerInquiries(): Promise<ClientInquiry[]> {
  const deleted = getDeletedInquiryIds();
  try {
    const j = await api('GET', '/api/inquiries');
    if (j && Array.isArray(j.inquiries)) {
      return (j.inquiries as ClientInquiry[]).filter(
        (i) => i && i.id && !deleted.has(i.id) && !isClientSideDummyInquiry(i)
      );
    }
  } catch (_) {}
  return [];
}

/** Live list of every inquiry: server store (polled every 2s) merged with Firestore live stream. */
export function subscribeToCloudInquiries(
  onData: (list: ClientInquiry[]) => void,
  onError: (message: string) => void
): () => void {
  let fire: ClientInquiry[] = [];
  let server: ClientInquiry[] = [];
  let fireOk = false;
  let serverOk = false;
  let fireErr = '';
  let alive = true;

  const emit = () => {
    if (!alive) return;
    if (!fireOk && !serverOk) {
      onError(fireErr || 'cloud-unavailable');
      return;
    }
    const deleted = getDeletedInquiryIds();
    const byId = new Map<string, ClientInquiry>();
    for (const i of [...server, ...fire]) {
      if (i && i.id && !deleted.has(i.id) && !isClientSideDummyInquiry(i)) {
        byId.set(i.id, { ...byId.get(i.id), ...i });
      }
    }
    const list = [...byId.values()].sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
    onData(list);
  };

  const pollServer = async () => {
    const j = await api('GET', '/api/inquiries');
    if (j && Array.isArray(j.inquiries)) {
      serverOk = true;
      server = j.inquiries as ClientInquiry[];
      emit();
    }
  };

  pollServer();
  const timer = setInterval(pollServer, 2000);

  const handleInstantInquiry = (e: any) => {
    if (e?.detail && !isClientSideDummyInquiry(e.detail)) {
      server = [e.detail, ...server.filter((x) => x.id !== e.detail.id)];
      emit();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('tba_new_inquiry_saved', handleInstantInquiry);
  }

  let unsub: () => void = () => {};
  try {
    unsub = onSnapshot(
      collection(db, COLLECTION),
      (snap: any) => {
        const list: ClientInquiry[] = [];
        snap.forEach((d: any) => list.push({ ...(d.data() as ClientInquiry), id: d.id }));
        fire = list;
        fireOk = true;
        emit();
      },
      (err: any) => {
        fireOk = false;
        fireErr = err?.code || err?.message || 'permission-denied';
        emit();
      }
    );
  } catch (err: any) {
    fireErr = err?.message || 'error';
    emit();
  }

  return () => {
    alive = false;
    clearInterval(timer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('tba_new_inquiry_saved', handleInstantInquiry);
    }
    unsub();
  };
}
