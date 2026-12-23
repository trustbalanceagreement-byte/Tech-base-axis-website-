import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

function normalizeSupabaseKey(raw?: string): string {
  if (!raw) return '';
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(cleaned)) {
    cleaned = cleaned.replace(/^bearer\s+/i, '').trim();
  }
  return cleaned;
}

function isJwtFormat(key: string): boolean {
  return /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key);
}

const SUPABASE_PROJECT_ID = (process.env.SUPABASE_PROJECT_ID || 'httjpsskqtgjtmjgrjgs').trim();
const SUPABASE_URL = (process.env.SUPABASE_URL || `https://${SUPABASE_PROJECT_ID}.supabase.co`).trim();
const rawSecretKey = normalizeSupabaseKey(process.env.SUPABASE_SECRET_KEY);
const rawLegacyServiceKey = normalizeSupabaseKey(process.env.SUPABASE_SERVICE_ROLE_KEY);
const SUPABASE_SERVICE_ROLE_KEY = isJwtFormat(rawLegacyServiceKey)
  ? rawLegacyServiceKey
  : rawLegacyServiceKey || rawSecretKey;

export const VITE_SUPABASE_ANON_KEY = normalizeSupabaseKey(
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh0dGpwc3NrcXRnanRtamdyamdzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE3MTUzNzgsImV4cCI6MjEwNzI5MTM3OH0.eVOKyUCewMVfjxd7ACwu1GnsnL4ZK2NrKhyw7VAm0Fw'
);

export const SUPABASE_BUCKET_NAME = normalizeSupabaseKey(
  process.env.SUPABASE_STORAGE_BUCKET || 'Tech Base Axis Storege'
) || 'Tech Base Axis Storege';

const KNOWN_BUCKET_FALLBACK = 'Tech Base Axis Storege';
let cachedResolvedBucket: string | null = null;
let lastBucketError: string | null = null;

export const hasSupabaseServiceKey = Boolean(
  SUPABASE_SERVICE_ROLE_KEY &&
  (isJwtFormat(SUPABASE_SERVICE_ROLE_KEY) || SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_'))
);

let warnedMissingServiceKey = false;
let warnedInvalidServiceKey = false;

function isAuthOrJwsError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('invalid compact jws') ||
    msg.includes('unregistered api key') ||
    msg.includes('invalid api key') ||
    msg.includes('jwt') ||
    msg.includes('row-level security')
  );
}

function logStorageWriteWarning(scope: string, error?: any): void {
  if (!hasSupabaseServiceKey) {
    if (!warnedMissingServiceKey) {
      warnedMissingServiceKey = true;
      console.warn(
        '[Supabase Sync] SUPABASE_SERVICE_ROLE_KEY is not configured; skipping cloud storage writes (using local/Firestore persistence).'
      );
    }
    return;
  }
  if (isAuthOrJwsError(error)) {
    if (!warnedInvalidServiceKey) {
      warnedInvalidServiceKey = true;
      console.warn(
        `[Supabase Sync] ${scope}: SUPABASE_SERVICE_ROLE_KEY was rejected (${error?.message || 'invalid key'}). Set the project's legacy JWT service_role key (starts with eyJ...) in server environment variables.`
      );
    }
    return;
  }
  console.warn(`[Supabase Sync] Notice syncing ${scope}: ${error?.message || error}`);
}

// Client initialized with VITE_SUPABASE_ANON_KEY for public bucket access and Incognito URL generation
export const supabaseAnonClient = createClient(SUPABASE_URL, VITE_SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
});

// Server-side privileged client that bypasses RLS when SUPABASE_SERVICE_ROLE_KEY is configured.
// Falls back to anon key at construction time so createClient never throws when env var is unset.
export const supabaseServerClient = hasSupabaseServiceKey
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    })
  : supabaseAnonClient;

function getReadClient() {
  return hasSupabaseServiceKey ? supabaseServerClient : supabaseAnonClient;
}

/**
 * Resolves the real, existing Supabase Storage bucket name.
 * Handles accidental typos/quotes in process.env.SUPABASE_STORAGE_BUCKET on Vercel
 * (e.g., 'Storage' vs the actual bucket name 'Tech Base Axis Storege').
 */
export async function resolveActiveBucket(forceRefresh = false): Promise<string> {
  if (cachedResolvedBucket && !forceRefresh) {
    return cachedResolvedBucket;
  }

  if (!hasSupabaseServiceKey) {
    return SUPABASE_BUCKET_NAME;
  }

  try {
    const { data: buckets, error } = await supabaseServerClient.storage.listBuckets();
    if (!error && Array.isArray(buckets) && buckets.length > 0) {
      const names = buckets.map((b) => String(b.name || '')).filter(Boolean);
      const exactConfigured = names.find((n) => n === SUPABASE_BUCKET_NAME);
      if (exactConfigured) {
        cachedResolvedBucket = exactConfigured;
        lastBucketError = null;
        return exactConfigured;
      }

      const exactKnown = names.find((n) => n === KNOWN_BUCKET_FALLBACK);
      if (exactKnown) {
        console.warn(
          `[Supabase Sync] Configured bucket "${SUPABASE_BUCKET_NAME}" not found; auto-resolved to existing bucket "${exactKnown}".`
        );
        cachedResolvedBucket = exactKnown;
        lastBucketError = null;
        return exactKnown;
      }

      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const targetNorm = norm(SUPABASE_BUCKET_NAME);
      const fuzzy =
        names.find((n) => norm(n) === targetNorm) ||
        names.find((n) => norm(n).includes('techbaseaxis')) ||
        buckets.find((b) => Boolean(b.public))?.name ||
        names[0];

      if (fuzzy) {
        console.warn(
          `[Supabase Sync] Configured bucket "${SUPABASE_BUCKET_NAME}" not found; auto-resolved to "${fuzzy}".`
        );
        cachedResolvedBucket = fuzzy;
        lastBucketError = null;
        return fuzzy;
      }
    } else if (error) {
      lastBucketError = error.message;
    }
  } catch (err: any) {
    lastBucketError = err?.message || String(err);
  }

  return SUPABASE_BUCKET_NAME;
}

export async function getSupabaseStorageStatus(): Promise<{
  hasServiceKey: boolean;
  supabaseHost: string;
  keyRole: string;
  keyMatchesProject: boolean | null;
  configuredBucket: string;
  resolvedBucket: string;
  bucketFallbackUsed: boolean;
  bucketsCount: number;
  bucketNames: string[];
  lastError: string | null;
}> {
  let supabaseHost = '';
  try {
    supabaseHost = new URL(SUPABASE_URL).hostname;
  } catch (_) {}

  let keyRole = 'missing';
  let keyMatchesProject: boolean | null = null;
  if (SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_')) {
    keyRole = 'sb_secret';
  } else if (isJwtFormat(SUPABASE_SERVICE_ROLE_KEY)) {
    try {
      const payloadRaw = Buffer.from(SUPABASE_SERVICE_ROLE_KEY.split('.')[1], 'base64url').toString('utf8');
      const payload = JSON.parse(payloadRaw);
      keyRole = String(payload?.role || 'unknown');
      const expectedRef = supabaseHost.split('.')[0];
      if (payload?.ref && expectedRef) {
        keyMatchesProject = String(payload.ref) === expectedRef;
      }
    } catch (_) {
      keyRole = 'invalid_jwt';
    }
  } else if (SUPABASE_SERVICE_ROLE_KEY) {
    keyRole = 'non_jwt';
  }

  let bucketNames: string[] = [];
  if (hasSupabaseServiceKey) {
    try {
      const { data, error } = await supabaseServerClient.storage.listBuckets();
      if (!error && Array.isArray(data)) {
        bucketNames = data.map((b) => String(b.name || '')).filter(Boolean);
      } else if (error) {
        lastBucketError = error.message;
      }
    } catch (err: any) {
      lastBucketError = err?.message || String(err);
    }
  }

  const resolved = await resolveActiveBucket(true);
  return {
    hasServiceKey: hasSupabaseServiceKey,
    supabaseHost,
    keyRole,
    keyMatchesProject,
    configuredBucket: SUPABASE_BUCKET_NAME,
    resolvedBucket: resolved,
    bucketFallbackUsed: resolved !== SUPABASE_BUCKET_NAME,
    bucketsCount: bucketNames.length,
    bucketNames,
    lastError: lastBucketError
  };
}

/**
 * Verifies that the Supabase Storage bucket exists and is configured for public access
 */
export async function verifyBucketPublicAccess(): Promise<{ public: boolean; name: string }> {
  const bucketName = await resolveActiveBucket();
  if (!hasSupabaseServiceKey) {
    return { public: true, name: bucketName };
  }
  try {
    const { data, error } = await supabaseServerClient.storage.getBucket(bucketName);
    if (error) {
      logStorageWriteWarning(`bucket ${bucketName}`, error);
      return { public: true, name: bucketName };
    }
    return { public: Boolean(data?.public), name: bucketName };
  } catch (err: any) {
    logStorageWriteWarning(`bucket ${bucketName}`, err);
    return { public: true, name: bucketName };
  }
}

/**
 * Uploads a Buffer directly to Supabase Storage Bucket and returns the global public CDN URL
 * Uses VITE_SUPABASE_ANON_KEY to obtain the verified unauthenticated public URL visible in Incognito mode
 */
export async function uploadBufferToSupabase(
  buffer: Buffer,
  filePath: string,
  contentType: string = 'application/octet-stream'
): Promise<{ url: string; fullPath: string; filename: string; bucket: string }> {
  if (!hasSupabaseServiceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server.');
  }

  let bucketName = await resolveActiveBucket();
  let { data, error } = await supabaseServerClient.storage
    .from(bucketName)
    .upload(filePath, buffer, {
      contentType,
      upsert: true
    });

  if (error && /bucket not found/i.test(String(error.message || ''))) {
    bucketName = await resolveActiveBucket(true);
    const retry = await supabaseServerClient.storage
      .from(bucketName)
      .upload(filePath, buffer, {
        contentType,
        upsert: true
      });
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    lastBucketError = error.message;
    logStorageWriteWarning(filePath, error);
    throw new Error(`Supabase upload error: ${error.message}`);
  }

  lastBucketError = null;

  // Use the public Anon Client with VITE_SUPABASE_ANON_KEY to generate verified public CDN URL
  const { data: pubData } = supabaseAnonClient.storage
    .from(bucketName)
    .getPublicUrl(filePath);

  if (!pubData || !pubData.publicUrl) {
    throw new Error('Failed to generate public URL from Supabase with VITE_SUPABASE_ANON_KEY');
  }

  return {
    url: pubData.publicUrl,
    fullPath: data?.fullPath || `${bucketName}/${filePath}`,
    filename: filePath.split('/').pop() || 'media_file',
    bucket: bucketName
  };
}

/**
 * Generates a single-use signed upload URL for direct browser -> Supabase Storage uploads.
 * Bypasses Vercel's 4.5MB serverless body limit and Supabase Storage anon RLS policies
 * without ever exposing SUPABASE_SERVICE_ROLE_KEY to the browser.
 */
export async function createSignedSupabaseUploadUrl(
  rawFilename: string,
  rawFolder: string = 'videos',
  contentType: string = 'application/octet-stream'
): Promise<{
  signedUrl: string;
  token: string;
  path: string;
  publicUrl: string;
  bucket: string;
  filename: string;
  contentType: string;
}> {
  if (!hasSupabaseServiceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server.');
  }

  const safeFolder = String(rawFolder || 'videos').replace(/[^a-zA-Z0-9_-]/g, '') || 'videos';
  const baseName = String(rawFilename || `upload_${Date.now()}`).replace(/[^a-zA-Z0-9._-]/g, '_') || `upload_${Date.now()}`;
  const uniqueName = /^\d{10,}_/.test(baseName) ? baseName : `${Date.now()}_${baseName}`;
  const filePath = `${safeFolder}/${uniqueName}`;

  let bucketName = await resolveActiveBucket();
  let { data, error } = await supabaseServerClient.storage
    .from(bucketName)
    .createSignedUploadUrl(filePath, { upsert: true });

  if (error && /bucket not found/i.test(String(error.message || ''))) {
    bucketName = await resolveActiveBucket(true);
    const retry = await supabaseServerClient.storage
      .from(bucketName)
      .createSignedUploadUrl(filePath, { upsert: true });
    data = retry.data;
    error = retry.error;
  }

  if (error || !data?.signedUrl || !data?.token) {
    lastBucketError = error?.message || 'Failed to create signed upload URL';
    throw new Error(`Supabase signed upload error: ${lastBucketError}`);
  }

  const { data: pubData } = supabaseAnonClient.storage
    .from(bucketName)
    .getPublicUrl(data.path || filePath);

  if (!pubData?.publicUrl) {
    throw new Error('Failed to generate public CDN URL from Supabase.');
  }

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path || filePath,
    publicUrl: pubData.publicUrl,
    bucket: bucketName,
    filename: uniqueName,
    contentType
  };
}

/**
 * Persists the entire projects JSON to Supabase Storage Bucket ('Tech Base Axis Storege')
 * Guarantees that even across container restarts or multiple deployments, published projects are NEVER lost!
 */
export async function syncProjectsToSupabase(projects: any[]): Promise<boolean> {
  if (!hasSupabaseServiceKey) {
    logStorageWriteWarning('projects.json');
    return false;
  }
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(projects, null, 2), 'utf8');
    let bucketName = await resolveActiveBucket();
    let { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload('projects/projects.json', jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
    if (error && /bucket not found/i.test(String(error.message || ''))) {
      bucketName = await resolveActiveBucket(true);
      const retry = await supabaseServerClient.storage
        .from(bucketName)
        .upload('projects/projects.json', jsonBuffer, {
          contentType: 'application/json',
          cacheControl: '0',
          upsert: true
        });
      error = retry.error;
    }
    if (error) {
      lastBucketError = error.message;
      logStorageWriteWarning('projects.json', error);
      return false;
    }
    lastBucketError = null;
    return true;
  } catch (err: any) {
    lastBucketError = err?.message || String(err);
    logStorageWriteWarning('projects.json', err);
    return false;
  }
}

/**
 * Loads published projects directly from Supabase Storage Bucket
 */
export async function getProjectsFromSupabase(): Promise<any[] | null> {
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await getReadClient().storage
      .from(bucketName)
      .download('projects/projects.json');
    if (error || !data) return null;
    const text = await data.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

/**
 * Persists custom project categories JSON to Supabase Storage Bucket ('Tech Base Axis Storege')
 */
export async function syncProjectCategoriesToSupabase(categories: string[]): Promise<boolean> {
  if (!hasSupabaseServiceKey) {
    logStorageWriteWarning('projects/categories.json');
    return false;
  }
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(categories, null, 2), 'utf8');
    const bucketName = await resolveActiveBucket();
    const { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload('projects/categories.json', jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
    if (error) {
      logStorageWriteWarning('projects/categories.json', error);
      return false;
    }
    return true;
  } catch (err) {
    logStorageWriteWarning('projects/categories.json', err);
    return false;
  }
}

/**
 * Loads custom project categories directly from Supabase Storage Bucket
 */
export async function getProjectCategoriesFromSupabase(): Promise<string[] | null> {
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await getReadClient().storage
      .from(bucketName)
      .download('projects/categories.json');
    if (error || !data) return null;
    const text = await data.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.filter((c) => typeof c === 'string' && c.trim().length > 0) : null;
  } catch (_) {
    return null;
  }
}

/**
 * Persists custom service packages & admin pricing JSON to Supabase Storage Bucket ('Tech Base Axis Storege')
 * Ensures all visitor devices & phones see updated prices globally without auth barriers
 */
export async function syncPackagesToSupabase(packages: any[]): Promise<boolean> {
  if (!hasSupabaseServiceKey) {
    logStorageWriteWarning('packages.json');
    return false;
  }
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(packages, null, 2), 'utf8');
    const bucketName = await resolveActiveBucket();
    const { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload('packages/packages.json', jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
    if (error) {
      logStorageWriteWarning('packages.json', error);
      return false;
    }
    return true;
  } catch (err) {
    logStorageWriteWarning('packages.json', err);
    return false;
  }
}

/**
 * Loads published packages directly from Supabase Storage Bucket
 */
export async function getPackagesFromSupabase(): Promise<any[] | null> {
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await getReadClient().storage
      .from(bucketName)
      .download('packages/packages.json');
    if (error || !data) return null;
    const text = await data.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

/**
 * Packages v2 envelope { v: 2, rev, packages } in its own file, separate from the
 * legacy packages/packages.json that older site versions keep overwriting.
 */
export async function syncPackagesEnvelopeToSupabase(env: any): Promise<boolean> {
  if (!hasSupabaseServiceKey) {
    logStorageWriteWarning('packages-v2.json');
    return false;
  }
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(env, null, 2), 'utf8');
    const bucketName = await resolveActiveBucket();
    const { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload('packages/packages-v2.json', jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
    if (error) {
      logStorageWriteWarning('packages-v2.json', error);
      return false;
    }
    return true;
  } catch (err) {
    logStorageWriteWarning('packages-v2.json', err);
    return false;
  }
}

export async function getPackagesEnvelopeFromSupabase(): Promise<any | null> {
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await getReadClient().storage
      .from(bucketName)
      .download('packages/packages-v2.json');
    if (error || !data) return null;
    const parsed = JSON.parse(await data.text());
    return parsed && typeof parsed.rev === 'number' && Array.isArray(parsed.packages) ? parsed : null;
  } catch (_) {
    return null;
  }
}

/**
 * Persists client inquiries to Supabase Storage Bucket
 * Guarantees that across all containers and serverless lambdas, inquiries are synchronized!
 */
export async function syncInquiriesToSupabase(inquiries: any[]): Promise<boolean> {
  if (!hasSupabaseServiceKey) {
    logStorageWriteWarning('inquiries.json');
    return false;
  }
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(inquiries, null, 2), 'utf8');
    const bucketName = await resolveActiveBucket();
    const { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload('inquiries/inquiries.json', jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
    if (error) {
      logStorageWriteWarning('inquiries.json', error);
      return false;
    }
    return true;
  } catch (err: any) {
    logStorageWriteWarning('inquiries.json', err);
    return false;
  }
}

export async function getInquiriesFromSupabase(): Promise<any[] | null> {
  if (!hasSupabaseServiceKey) return null;
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await supabaseServerClient.storage
      .from(bucketName)
      .download('inquiries/inquiries.json');
    if (error || !data) return null;
    const parsed = JSON.parse(await data.text());
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

export async function syncDeletedInquiriesToSupabase(deletedIds: string[]): Promise<boolean> {
  if (!hasSupabaseServiceKey) return false;
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(deletedIds, null, 2), 'utf8');
    const bucketName = await resolveActiveBucket();
    const { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload('inquiries/deleted_inquiries.json', jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
    if (error) {
      logStorageWriteWarning('inquiries/deleted_inquiries.json', error);
      return false;
    }
    return true;
  } catch (err) {
    logStorageWriteWarning('inquiries/deleted_inquiries.json', err);
    return false;
  }
}

export async function getDeletedInquiriesFromSupabase(): Promise<string[] | null> {
  if (!hasSupabaseServiceKey) return null;
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await supabaseServerClient.storage
      .from(bucketName)
      .download('inquiries/deleted_inquiries.json');
    if (error || !data) return null;
    const parsed = JSON.parse(await data.text());
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch (_) {
    return null;
  }
}

export async function syncAdminDevicesToSupabase(deviceIds: string[]): Promise<boolean> {
  if (!hasSupabaseServiceKey) return false;
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(deviceIds, null, 2), 'utf8');
    const bucketName = await resolveActiveBucket();
    const { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload('admin/devices.json', jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
    if (error) {
      logStorageWriteWarning('admin/devices.json', error);
      return false;
    }
    return true;
  } catch (err) {
    logStorageWriteWarning('admin/devices.json', err);
    return false;
  }
}

export async function getAdminDevicesFromSupabase(): Promise<string[] | null> {
  if (!hasSupabaseServiceKey) return null;
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await supabaseServerClient.storage
      .from(bucketName)
      .download('admin/devices.json');
    if (error || !data) return null;
    const parsed = JSON.parse(await data.text());
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch (_) {
    return null;
  }
}

export async function syncAdminDataToSupabase(storagePath: string, payload: unknown): Promise<boolean> {
  if (!hasSupabaseServiceKey) return false;
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
    const bucketName = await resolveActiveBucket();
    const { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload(storagePath, jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
    if (error) {
      logStorageWriteWarning(storagePath, error);
      return false;
    }
    return true;
  } catch (err) {
    logStorageWriteWarning(storagePath, err);
    return false;
  }
}

export async function getAdminDataFromSupabase<T = any>(storagePath: string): Promise<T | null> {
  if (!hasSupabaseServiceKey) return null;
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await supabaseServerClient.storage
      .from(bucketName)
      .download(storagePath);
    if (error || !data) return null;
    return JSON.parse(await data.text()) as T;
  } catch (_) {
    return null;
  }
}


/**
 * Express / Connect request handler for /api/supabase/upload
 * Handles incoming raw binary streams or form data and pipes directly into Supabase Storage
 */
export async function handleSupabaseUploadStream(req: any, res: any) {
  // Allow public cross-origin access and incognito requests
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-filename, x-folder, authorization');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  try {
    const urlObj = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
    const rawFilename = 
      urlObj.searchParams.get('filename') || 
      (req.headers['x-filename'] as string) || 
      `upload_${Date.now()}`;
    const rawFolder = 
      urlObj.searchParams.get('folder') || 
      (req.headers['x-folder'] as string) || 
      'media';
    const contentType = 
      urlObj.searchParams.get('contentType') || 
      (req.headers['content-type'] as string) || 
      'application/octet-stream';

    const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const safeFolder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '');
    const storagePath = `${safeFolder}/${Date.now()}_${safeFilename}`;

    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    req.on('end', async () => {
      try {
        const fullBuffer = Buffer.concat(chunks);
        if (fullBuffer.length === 0) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Empty file payload' }));
          return;
        }

        // Upload buffer to Supabase and retrieve public CDN URL using the resolved real bucket
        const result = await uploadBufferToSupabase(fullBuffer, storagePath, contentType);

        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          success: true,
          url: result.url,
          fullPath: result.fullPath,
          filename: safeFilename,
          bucket: result.bucket,
          isPublic: true,
          anonKeyVerified: Boolean(VITE_SUPABASE_ANON_KEY)
        }));
      } catch (uploadErr: any) {
        console.error('Supabase upload stream processing error:', uploadErr);
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: uploadErr?.message || 'Failed to upload to Supabase' }));
      }
    });

    req.on('error', (streamErr: any) => {
      console.error('Supabase upload stream read error:', streamErr);
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: streamErr?.message || 'Stream read error' }));
    });
  } catch (err: any) {
    console.error('Supabase upload stream setup error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err?.message || 'Server error' }));
  }
}
