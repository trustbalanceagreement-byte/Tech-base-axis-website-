import { db, doc, getDoc, setDoc, onSnapshot } from '../lib/firebase';
import { ensureAdminSessionFromServer, getAdminAuthHeaders } from '../utils/adminPush';

const LEGACY_DEFAULT_PROJECT_CATEGORIES: string[] = [
  'Full-Stack SaaS',
  'AI & Intelligence',
  'Cloud & Infra',
  'Fintech & Web3'
];

const LEGACY_DEFAULT_KEYS = new Set(LEGACY_DEFAULT_PROJECT_CATEGORIES.map((c) => c.toLowerCase()));

export const DEFAULT_PROJECT_CATEGORIES: string[] = [];

export const PROJECT_CATEGORIES_STORAGE_KEY = 'tech_base_axis_project_categories_v1';
const PROJECT_CATEGORIES_ENV_KEY = 'tech_base_axis_project_categories_env_v2';
const PROJECT_CATEGORIES_DELETED_KEY = 'tech_base_axis_project_categories_deleted_v1';
export const PROJECT_CATEGORIES_EVENT = 'tba_project_categories_updated';
export const SUPABASE_PROJECT_CATEGORIES_URL =
  'https://httjpsskqtgjtmjgrjgs.supabase.co/storage/v1/object/public/Tech%20Base%20Axis%20Storege/projects/categories.json';

// Uses the deployed public-read/write Firestore collection so real-time sync works
// immediately across every device, phone, incognito tab, and Vercel deployment.
const FIRESTORE_COLLECTION = 'packages_v2';
const FIRESTORE_DOC = 'project_categories';

interface CategoriesEnvelope {
  v: 2;
  rev: number;
  categories: string[];
  deletedCategories: string[];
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

function sanitizeDeletedKeys(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const key = item.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
    if (result.length >= 200) break;
  }
  return result;
}

export function isDefaultCategoriesList(categories: string[]): boolean {
  if (categories.length === 0) return false;
  if (categories.length !== LEGACY_DEFAULT_PROJECT_CATEGORIES.length) return false;
  return categories.every(
    (c, idx) => c.toLowerCase() === LEGACY_DEFAULT_PROJECT_CATEGORIES[idx].toLowerCase()
  );
}

function filterCategories(list: string[], deletedKeys: string[]): string[] {
  const deletedSet = new Set(deletedKeys);
  return sanitizeCategories(list).filter((c) => !deletedSet.has(c.toLowerCase()));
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

function readLocalDeletedKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PROJECT_CATEGORIES_DELETED_KEY);
    if (raw) return sanitizeDeletedKeys(JSON.parse(raw));
  } catch (_) {}
  return [];
}

function readLocalEnvelope(): CategoriesEnvelope | null {
  if (typeof window === 'undefined') return null;
  const localDeleted = readLocalDeletedKeys();

  try {
    const rawEnv = localStorage.getItem(PROJECT_CATEGORIES_ENV_KEY);
    if (rawEnv) {
      const parsed = JSON.parse(rawEnv);
      if (parsed && typeof parsed.rev === 'number' && Array.isArray(parsed.categories)) {
        const deletedCategories = sanitizeDeletedKeys([
          ...localDeleted,
          ...(Array.isArray(parsed.deletedCategories) ? parsed.deletedCategories : [])
        ]);
        return {
          v: 2,
          rev: parsed.rev,
          categories: filterCategories(parsed.categories, deletedCategories),
          deletedCategories
        };
      }
    }
  } catch (_) {}

  try {
    const raw = localStorage.getItem(PROJECT_CATEGORIES_STORAGE_KEY);
    if (raw) {
      const cleaned = sanitizeCategories(JSON.parse(raw));
      const withoutLegacy = cleaned.filter((c) => !LEGACY_DEFAULT_KEYS.has(c.toLowerCase()));
      return {
        v: 2,
        rev: 0,
        categories: filterCategories(withoutLegacy, localDeleted),
        deletedCategories: sanitizeDeletedKeys([...localDeleted, ...LEGACY_DEFAULT_PROJECT_CATEGORIES])
      };
    }
  } catch (_) {}

  return null;
}

export function loadSavedProjectCategories(): string[] {
  const env = readLocalEnvelope();
  return env ? env.categories : [];
}

function cacheAndNotify(categories: string[], rev?: number, deletedCategories?: string[]): void {
  const local = readLocalEnvelope();
  const effectiveDeleted = sanitizeDeletedKeys(deletedCategories ?? local?.deletedCategories ?? readLocalDeletedKeys());
  const effectiveCategories = filterCategories(categories, effectiveDeleted);
  const effectiveRev =
    typeof rev === 'number'
      ? rev
      : Math.max(Date.now(), (local?.rev ?? 0) + 1);
  const env: CategoriesEnvelope = {
    v: 2,
    rev: effectiveRev,
    categories: effectiveCategories,
    deletedCategories: effectiveDeleted
  };
  try {
    localStorage.setItem(PROJECT_CATEGORIES_STORAGE_KEY, JSON.stringify(effectiveCategories));
    localStorage.setItem(PROJECT_CATEGORIES_ENV_KEY, JSON.stringify(env));
    localStorage.setItem(PROJECT_CATEGORIES_DELETED_KEY, JSON.stringify(effectiveDeleted));
  } catch (_) {}
  try {
    window.dispatchEvent(new CustomEvent(PROJECT_CATEGORIES_EVENT, { detail: effectiveCategories }));
  } catch (_) {}
}

function parseRemoteEnvelope(data: any): CategoriesEnvelope | null {
  if (!data || typeof data !== 'object') return null;
  let categories: string[] | null = null;
  if (Array.isArray(data.categories)) {
    categories = sanitizeCategories(data.categories);
  } else if (typeof data.json === 'string') {
    try {
      const parsed = JSON.parse(data.json);
      if (Array.isArray(parsed)) categories = sanitizeCategories(parsed);
    } catch (_) {}
  }
  if (categories === null) return null;

  const isV2 = data.v === 2;
  const rawDeleted = Array.isArray(data.deletedCategories) ? sanitizeDeletedKeys(data.deletedCategories) : [];
  // For older v1 docs that never explicitly opted out of legacy defaults, strip the 4 removed defaults
  // while keeping every custom category the admin created.
  const effectiveDeleted = isV2
    ? rawDeleted
    : sanitizeDeletedKeys([...rawDeleted, ...LEGACY_DEFAULT_PROJECT_CATEGORIES]);
  const effectiveCategories = filterCategories(categories, effectiveDeleted);
  const rev = typeof data.rev === 'number' ? data.rev : 0;

  return {
    v: 2,
    rev,
    categories: effectiveCategories,
    deletedCategories: effectiveDeleted
  };
}

function applyIfNewer(candidate: CategoriesEnvelope): boolean {
  const local = readLocalEnvelope();
  if (!local || candidate.rev > local.rev) {
    const mergedDeleted = candidate.rev > (local?.rev ?? -1)
      ? candidate.deletedCategories
      : sanitizeDeletedKeys([...(local?.deletedCategories || []), ...candidate.deletedCategories]);
    cacheAndNotify(candidate.categories, candidate.rev, mergedDeleted);
    return true;
  }
  return false;
}

export async function fetchProjectCategories(): Promise<string[]> {
  const local = readLocalEnvelope();
  let best: CategoriesEnvelope | null = local;

  // 1. PRIMARY: Firebase Cloud Firestore authoritative envelope across all devices & Vercel
  try {
    const snap = await getDoc(doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC));
    if (snap.exists()) {
      const remote = parseRemoteEnvelope(snap.data());
      if (remote && (!best || remote.rev >= best.rev)) {
        best = remote;
        cacheAndNotify(remote.categories, remote.rev, remote.deletedCategories);
      }
    }
  } catch (_) {}

  // Once a confirmed revision exists (rev > 0), NEVER allow stale server/Supabase defaults to resurrect deleted categories!
  if (best && best.rev > 0) {
    return best.categories;
  }

  const deletedKeys = best?.deletedCategories ?? sanitizeDeletedKeys([
    ...readLocalDeletedKeys(),
    ...LEGACY_DEFAULT_PROJECT_CATEGORIES
  ]);

  // 2. Fallback: Server API (filtered strictly against deletedKeys + removed legacy defaults)
  try {
    const res = await fetch('/api/project-categories', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = await res.json();
      const rawCats = Array.isArray(data) ? data : data?.categories;
      if (Array.isArray(rawCats)) {
        const cats = filterCategories(rawCats, deletedKeys);
        const env: CategoriesEnvelope = { v: 2, rev: 0, categories: cats, deletedCategories: deletedKeys };
        best = env;
        cacheAndNotify(env.categories, env.rev, env.deletedCategories);
        return env.categories;
      }
    }
  } catch (_) {}

  // 3. Fallback: Public Supabase Storage CDN (strictly filtered)
  try {
    const supaRes = await fetch(`${SUPABASE_PROJECT_CATEGORIES_URL}?t=${Date.now()}`, {
      cache: 'no-cache'
    });
    if (supaRes.ok) {
      const parsed = await supaRes.json();
      if (Array.isArray(parsed)) {
        const cats = filterCategories(parsed, deletedKeys);
        const env: CategoriesEnvelope = { v: 2, rev: 0, categories: cats, deletedCategories: deletedKeys };
        best = env;
        cacheAndNotify(env.categories, env.rev, env.deletedCategories);
        return env.categories;
      }
    }
  } catch (_) {}

  return best ? best.categories : [];
}

export function subscribeProjectCategories(
  onUpdate: (categories: string[]) => void
): () => void {
  let active = true;

  // Immediate fetch
  fetchProjectCategories()
    .then((list) => {
      if (active) onUpdate(list);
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
          onUpdate(loadSavedProjectCategories());
        }
      },
      () => {}
    );
  } catch (_) {}

  // Same-tab custom event listener
  const handleEvent = (evt: Event) => {
    if (!active) return;
    const detail = (evt as CustomEvent<string[]>).detail;
    if (Array.isArray(detail)) {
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
  categories: string[],
  newlyDeleted: string[] = []
): Promise<{ ok: boolean; categories: string[]; cloudSynced?: boolean; error?: string }> {
  const cleaned = sanitizeCategories(categories);
  const local = readLocalEnvelope();
  const activeKeys = new Set(cleaned.map((c) => c.toLowerCase()));

  // Maintain deletedCategories tombstones (un-delete if admin explicitly re-added it)
  const deletedSet = new Set<string>(local?.deletedCategories ?? readLocalDeletedKeys());
  for (const key of activeKeys) {
    deletedSet.delete(key);
  }
  for (const prev of local?.categories || []) {
    const k = prev.toLowerCase();
    if (!activeKeys.has(k)) deletedSet.add(k);
  }
  for (const del of newlyDeleted) {
    const k = del.replace(/\s+/g, ' ').trim().toLowerCase();
    if (k && !activeKeys.has(k)) deletedSet.add(k);
  }
  const deletedCategories = Array.from(deletedSet).slice(-200);
  const rev = Math.max(Date.now(), (local?.rev ?? 0) + 1);

  // 0. Update immediately in local state & same-browser tabs
  cacheAndNotify(cleaned, rev, deletedCategories);

  // 1. Write to Firebase Cloud Firestore (primary global cross-device store — allows [] cleanly!)
  let firestoreOk = false;
  try {
    await setDoc(doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC), {
      v: 2,
      rev,
      categories: cleaned,
      deletedCategories,
      json: JSON.stringify(cleaned),
      updatedAt: new Date(rev).toISOString()
    });
    firestoreOk = true;
  } catch (_) {}

  // 2. Write to server API (best effort; NEVER let server response revert our newly saved list)
  let apiOk = false;
  let apiCloudSynced = false;
  let apiError: string | undefined;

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
      } else {
        apiError = data?.error || 'Could not sync categories to server.';
      }
    }
  } catch (err: any) {
    apiError = err?.message || 'Network error syncing categories.';
  }

  cacheAndNotify(cleaned, rev, deletedCategories);

  if (firestoreOk || apiOk) {
    return {
      ok: true,
      categories: cleaned,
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

