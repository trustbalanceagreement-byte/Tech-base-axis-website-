import { db, doc, getDoc, setDoc, onSnapshot } from '../lib/firebase';
import { ensureAdminSessionFromServer, getAdminAuthHeaders } from '../utils/adminPush';

const LEGACY_DEFAULT_PROJECT_CATEGORIES: string[] = [
  'Full-Stack SaaS',
  'AI & Intelligence',
  'Cloud & Infra',
  'Fintech & Web3'
];

export const DEFAULT_PROJECT_CATEGORIES: string[] = [];

export const PROJECT_CATEGORIES_STORAGE_KEY = 'tech_base_axis_project_categories_v1';
const PROJECT_CATEGORIES_ENV_KEY = 'tech_base_axis_project_categories_env_v1';
export const PROJECT_CATEGORIES_EVENT = 'tba_project_categories_updated';
export const SUPABASE_PROJECT_CATEGORIES_URL =
  'https://httjpsskqtgjtmjgrjgs.supabase.co/storage/v1/object/public/Tech%20Base%20Axis%20Storege/projects/categories.json';

// Uses the already-deployed public-read Firestore collection (same pattern as addOnData.ts)
// so real-time sync works immediately across every device, phone, incognito tab, and Vercel deployment.
const FIRESTORE_COLLECTION = 'packages_v2';
const FIRESTORE_DOC = 'project_categories';

interface CategoriesEnvelope {
  v: 1;
  rev: number;
  categories: string[];
}

export function sanitizeCategories(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const name = item.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) continue;
    const key = name.toLowerCase();
    if (key === 'all' || seen.has(key)) continue;
    seen.add(key);
    cleaned.push(name);
    if (cleaned.length >= 50) break;
  }
  return cleaned;
}

export function isDefaultCategoriesList(categories: string[]): boolean {
  if (categories.length === 0) return true;
  if (categories.length !== LEGACY_DEFAULT_PROJECT_CATEGORIES.length) return false;
  return categories.every(
    (c, idx) => c.toLowerCase() === LEGACY_DEFAULT_PROJECT_CATEGORIES[idx].toLowerCase()
  );
}

export function mergeCategoriesWithProjects(
  configured: string[],
  projects?: Array<{ category?: string | null }>
): string[] {
  const merged = sanitizeCategories(configured);
  const seen = new Set(merged.map((c) => c.toLowerCase()));
  if (Array.isArray(projects)) {
    for (const proj of projects) {
      if (!proj || typeof proj.category !== 'string') continue;
      const clean = proj.category.replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (key === 'all' || seen.has(key)) continue;
      seen.add(key);
      merged.push(clean);
      if (merged.length >= 60) break;
    }
  }
  return merged;
}

function readLocalEnvelope(): CategoriesEnvelope | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawEnv = localStorage.getItem(PROJECT_CATEGORIES_ENV_KEY);
    if (rawEnv) {
      const parsed = JSON.parse(rawEnv);
      const categories = sanitizeCategories(parsed?.categories);
      if (categories.length > 0 && typeof parsed?.rev === 'number') {
        return { v: 1, rev: parsed.rev, categories };
      }
    }
  } catch (_) {}

  try {
    const raw = localStorage.getItem(PROJECT_CATEGORIES_STORAGE_KEY);
    if (raw) {
      const cleaned = sanitizeCategories(JSON.parse(raw));
      if (cleaned.length > 0) {
        return {
          v: 1,
          rev: isDefaultCategoriesList(cleaned) ? 0 : 1,
          categories: cleaned
        };
      }
    }
  } catch (_) {}

  return null;
}

export function loadSavedProjectCategories(): string[] {
  const env = readLocalEnvelope();
  return env ? env.categories : [...DEFAULT_PROJECT_CATEGORIES];
}

function cacheAndNotify(categories: string[], rev?: number): void {
  const effectiveRev =
    typeof rev === 'number'
      ? rev
      : Math.max(Date.now(), (readLocalEnvelope()?.rev ?? 0) + 1);
  const env: CategoriesEnvelope = { v: 1, rev: effectiveRev, categories };
  try {
    localStorage.setItem(PROJECT_CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
    localStorage.setItem(PROJECT_CATEGORIES_ENV_KEY, JSON.stringify(env));
  } catch (_) {}
  try {
    window.dispatchEvent(new CustomEvent(PROJECT_CATEGORIES_EVENT, { detail: categories }));
  } catch (_) {}
}

function parseRemoteEnvelope(data: any): CategoriesEnvelope | null {
  if (!data) return null;
  let categories: string[] = [];
  if (Array.isArray(data?.categories)) {
    categories = sanitizeCategories(data.categories);
  } else if (typeof data?.json === 'string') {
    try {
      categories = sanitizeCategories(JSON.parse(data.json));
    } catch (_) {}
  } else if (Array.isArray(data)) {
    categories = sanitizeCategories(data);
  }
  if (categories.length === 0) return null;
  const rev =
    typeof data?.rev === 'number'
      ? data.rev
      : isDefaultCategoriesList(categories)
      ? 0
      : 1;
  return { v: 1, rev, categories };
}

function applyIfNewer(candidate: CategoriesEnvelope): boolean {
  const local = readLocalEnvelope();
  if (!local || candidate.rev > local.rev) {
    cacheAndNotify(candidate.categories, candidate.rev);
    return true;
  }
  // If both are untouched rev=0 defaults, keep local
  if (local.rev === 0 && candidate.rev === 0 && !isDefaultCategoriesList(candidate.categories)) {
    cacheAndNotify(candidate.categories, 1);
    return true;
  }
  return false;
}

export async function fetchProjectCategories(): Promise<string[]> {
  const local = readLocalEnvelope();
  let best: CategoriesEnvelope | null = local;

  // 1. Firebase Cloud Firestore (authoritative real-time cloud store across all devices & Vercel)
  try {
    const snap = await getDoc(doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC));
    if (snap.exists()) {
      const remote = parseRemoteEnvelope(snap.data());
      if (remote && (!best || remote.rev > best.rev)) {
        best = remote;
        cacheAndNotify(remote.categories, remote.rev);
      }
    }
  } catch (_) {}

  // 2. Server API (fallback; never overwrites a saved custom list with untouched defaults)
  try {
    const res = await fetch('/api/project-categories', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = await res.json();
      const cats = sanitizeCategories(Array.isArray(data) ? data : data?.categories);
      if (cats.length > 0) {
        const isDefault = isDefaultCategoriesList(cats);
        const hasCustomBest = best && best.rev > 0;
        if (!isDefault && !hasCustomBest) {
          const env: CategoriesEnvelope = { v: 1, rev: 1, categories: cats };
          best = env;
          cacheAndNotify(env.categories, env.rev);
        } else if (!best) {
          const env: CategoriesEnvelope = { v: 1, rev: 0, categories: cats };
          best = env;
          cacheAndNotify(env.categories, env.rev);
        }
      }
    }
  } catch (_) {}

  // 3. Public Supabase Storage CDN fallback (only if we still don't have a newer saved revision)
  if (!best || best.rev === 0) {
    try {
      const supaRes = await fetch(`${SUPABASE_PROJECT_CATEGORIES_URL}?t=${Date.now()}`, {
        cache: 'no-cache'
      });
      if (supaRes.ok) {
        const parsed = await supaRes.json();
        const cats = sanitizeCategories(parsed);
        if (cats.length > 0 && !isDefaultCategoriesList(cats)) {
          const env: CategoriesEnvelope = { v: 1, rev: 1, categories: cats };
          best = env;
          cacheAndNotify(env.categories, env.rev);
        }
      }
    } catch (_) {}
  }

  return best ? best.categories : [...DEFAULT_PROJECT_CATEGORIES];
}

export function subscribeProjectCategories(
  onUpdate: (categories: string[]) => void
): () => void {
  let active = true;

  // Immediate fetch across Firestore -> API -> CDN -> local cache
  fetchProjectCategories()
    .then((list) => {
      if (active && list.length > 0) onUpdate(list);
    })
    .catch(() => {});

  // Real-time Firestore listener (instant sync across phones, browsers & tabs)
  let unsubscribeFirestore: (() => void) | null = null;
  try {
    unsubscribeFirestore = onSnapshot(
      doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC),
      (snap) => {
        if (!active || !snap.exists()) return;
        const remote = parseRemoteEnvelope(snap.data());
        if (remote) {
          applyIfNewer(remote);
          const current = loadSavedProjectCategories();
          onUpdate(current);
        }
      },
      () => {}
    );
  } catch (_) {}

  // Same-tab custom event listener
  const handleEvent = (evt: Event) => {
    if (!active) return;
    const detail = (evt as CustomEvent<string[]>).detail;
    if (Array.isArray(detail) && detail.length > 0) {
      onUpdate(detail);
    } else {
      onUpdate(loadSavedProjectCategories());
    }
  };
  window.addEventListener(PROJECT_CATEGORIES_EVENT, handleEvent);

  return () => {
    active = false;
    if (unsubscribeFirestore) unsubscribeFirestore();
    window.removeEventListener(PROJECT_CATEGORIES_EVENT, handleEvent);
  };
}

export async function saveProjectCategories(
  categories: string[]
): Promise<{ ok: boolean; categories: string[]; cloudSynced?: boolean; error?: string }> {
  const cleaned = sanitizeCategories(categories);
  if (cleaned.length === 0) {
    return {
      ok: false,
      categories: loadSavedProjectCategories(),
      error: 'At least one category is required.'
    };
  }

  const rev = Math.max(Date.now(), (readLocalEnvelope()?.rev ?? 0) + 1);

  // 0. Update immediately in local state & same-browser tabs
  cacheAndNotify(cleaned, rev);

  // 1. Write to Firebase Cloud Firestore (primary global cross-device store)
  let firestoreOk = false;
  try {
    await setDoc(doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC), {
      v: 1,
      rev,
      categories: cleaned,
      json: JSON.stringify(cleaned),
      updatedAt: new Date(rev).toISOString()
    });
    firestoreOk = true;
  } catch (_) {}

  // 2. Write to server API (persists to local JSON + Supabase Storage when configured)
  let apiOk = false;
  let apiCloudSynced = false;
  let apiError: string | undefined;
  let finalList = cleaned;

  try {
    await ensureAdminSessionFromServer();
    const res = await fetch('/api/project-categories', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders()
      },
      body: JSON.stringify({ categories: cleaned })
    });
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        apiOk = true;
        apiCloudSynced = Boolean(data?.cloudSynced);
        const syncedList = sanitizeCategories(data?.categories);
        if (syncedList.length > 0) finalList = syncedList;
      } else {
        apiError = data?.error || 'Could not sync categories to server.';
      }
    }
  } catch (err: any) {
    apiError = err?.message || 'Network error syncing categories.';
  }

  if (firestoreOk || apiOk) {
    cacheAndNotify(finalList, rev);
    return {
      ok: true,
      categories: finalList,
      cloudSynced: firestoreOk || apiCloudSynced
    };
  }

  return {
    ok: false,
    categories: cleaned,
    cloudSynced: false,
    error: apiError || 'Could not sync categories to cloud.'
  };
}
