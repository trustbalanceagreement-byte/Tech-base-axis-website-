import "dotenv/config";
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAdminDataFromSupabase, syncAdminDataToSupabase } from './supabaseHelper.js';

const dataDir = process.env.VERCEL
  ? path.join('/tmp', 'tba_data')
  : path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
  } catch (_) {}
}

const secretFilePath = path.join(dataDir, '.admin_session_secret');
const revokedFilePath = path.join(dataDir, 'revoked_sessions.json');
const auditLogFilePath = path.join(dataDir, 'audit_log.json');

export function getAdminEmails(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (fromEnv.length > 0) return fromEnv;
  return ['techbaseaxis@gmail.com', 'techbaseaixe@gmail.com', 'bgho40185@gmail.com'];
}

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const norm = String(email).trim().toLowerCase();
  return getAdminEmails().includes(norm);
}

let cachedSecret: string | null = null;
function getSessionSecret(): string {
  if (process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16) {
    return process.env.ADMIN_SESSION_SECRET;
  }
  if (cachedSecret) return cachedSecret;

  try {
    if (fs.existsSync(secretFilePath)) {
      const existing = fs.readFileSync(secretFilePath, 'utf8').trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        return cachedSecret;
      }
    }
  } catch (_) {}

  const envSeed =
    process.env.TELEGRAM_BOT_TOKEN ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.RAZORPAY_KEY_SECRET ||
    process.env.FIREBASE_API_KEY;
  if (envSeed) {
    cachedSecret = crypto
      .createHmac('sha256', 'tba_admin_session_derivation_v1')
      .update(envSeed)
      .digest('hex');
    return cachedSecret;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  cachedSecret = generated;
  try {
    fs.writeFileSync(secretFilePath, generated, { mode: 0o600, encoding: 'utf8' });
  } catch (_) {}
  return generated;
}

// Revoked session IDs (sid -> expiresAtMs)
const revokedSessions = new Map<string, number>();

function loadRevokedSessions(): void {
  try {
    if (fs.existsSync(revokedFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(revokedFilePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        const now = Date.now();
        for (const [sid, exp] of Object.entries(parsed)) {
          const expNum = Number(exp) || 0;
          if (expNum > now) {
            revokedSessions.set(sid, expNum);
          }
        }
      }
    }
  } catch (_) {}
}
loadRevokedSessions();

const securityHydrationPromise = (async () => {
  try {
    const cloudRevoked = await getAdminDataFromSupabase<Record<string, number>>('admin/revoked_sessions.json');
    if (cloudRevoked && typeof cloudRevoked === 'object') {
      const now = Date.now();
      for (const [sid, exp] of Object.entries(cloudRevoked)) {
        if (Number(exp) > now) revokedSessions.set(sid, Number(exp));
      }
      persistRevokedSessions();
    }
  } catch (_) {}
})();

export async function ensureSecurityHydrated(): Promise<void> {
  await Promise.race([securityHydrationPromise, new Promise((r) => setTimeout(r, 2000))]);
}

function persistRevokedSessions(): void {
  const now = Date.now();
  const obj: Record<string, number> = {};
  for (const [sid, exp] of revokedSessions.entries()) {
    if (exp > now) obj[sid] = exp;
    else revokedSessions.delete(sid);
  }
  try {
    fs.writeFileSync(revokedFilePath, JSON.stringify(obj, null, 2), 'utf8');
  } catch (_) {}
  syncAdminDataToSupabase('admin/revoked_sessions.json', obj).catch(() => {});
}

export function isSessionRevoked(sid: string): boolean {
  if (!sid) return true;
  const exp = revokedSessions.get(sid);
  if (!exp) return false;
  if (exp <= Date.now()) {
    revokedSessions.delete(sid);
    return false;
  }
  return true;
}

export function revokeSessionId(sid: string, expMs?: number): void {
  if (!sid) return;
  revokedSessions.set(sid, expMs || Date.now() + 24 * 60 * 60 * 1000);
  persistRevokedSessions();
}

export interface AdminSessionPayload {
  sid: string;
  email: string;
  role: 'admin';
  deviceId: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signData(data: string): string {
  return base64UrlEncode(crypto.createHmac('sha256', getSessionSecret()).update(data).digest());
}

export function computeCsrfToken(sid: string): string {
  return base64UrlEncode(crypto.createHmac('sha256', getSessionSecret()).update(`csrf:${sid}`).digest());
}

export function createAdminSession(email: string, deviceId?: string): {
  token: string;
  csrfToken: string;
  session: AdminSessionPayload;
} {
  const now = Date.now();
  const sid = crypto.randomUUID();
  const cleanDeviceId = (deviceId || `dev-${crypto.randomBytes(6).toString('hex')}`)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);

  const session: AdminSessionPayload = {
    sid,
    email: email.trim().toLowerCase(),
    role: 'admin',
    deviceId: cleanDeviceId,
    iat: now,
    exp: now + 24 * 60 * 60 * 1000 // 24 hours
  };

  const encodedPayload = base64UrlEncode(JSON.stringify(session));
  const signature = signData(encodedPayload);
  const token = `${encodedPayload}.${signature}`;
  const csrfToken = computeCsrfToken(sid);

  return { token, csrfToken, session };
}

export function verifySessionToken(token?: string | null): AdminSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = signData(encodedPayload);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(encodedPayload)) as AdminSessionPayload;
    if (!decoded || decoded.role !== 'admin' || !decoded.sid || !decoded.email) return null;
    if (!isAuthorizedAdminEmail(decoded.email)) return null;
    if (Date.now() > Number(decoded.exp || 0)) return null;
    if (isSessionRevoked(decoded.sid)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function signScopedToken(purpose: string, payload: Record<string, any>, ttlMs: number): string {
  const now = Date.now();
  const envelope = {
    p: purpose,
    iat: now,
    exp: now + ttlMs,
    d: payload
  };
  const encoded = base64UrlEncode(JSON.stringify(envelope));
  const sig = signData(`${purpose}:${encoded}`);
  return `${encoded}.${sig}`;
}

export function verifyScopedToken<T = Record<string, any>>(purpose: string, token?: string | null): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = signData(`${purpose}:${encoded}`);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(encoded));
    if (!decoded || decoded.p !== purpose) return null;
    if (Date.now() > Number(decoded.exp || 0)) return null;
    return decoded.d as T;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader?: string | string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const raw = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function extractAdminTokenFromRequest(req: any): string | null {
  const authHeader = req?.headers?.authorization || req?.headers?.Authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req?.headers?.cookie);
  if (cookies.tba_admin_session) return cookies.tba_admin_session;
  return null;
}

export function buildAdminCookieHeader(token: string, req: any, clear = false): string {
  const proto = req?.headers?.['x-forwarded-proto'] || (req?.secure ? 'https' : 'http');
  const isHttps = String(proto).includes('https');
  const attrs = [
    `tba_admin_session=${clear ? '' : encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    clear ? 'Max-Age=0' : 'Max-Age=86400'
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export interface AdminVerifyResult {
  ok: boolean;
  session?: AdminSessionPayload;
  status?: number;
  error?: string;
}

export function verifyAdminRequest(
  req: any,
  options: { requireCsrf?: boolean } = {}
): AdminVerifyResult {
  const token = extractAdminTokenFromRequest(req);
  const session = verifySessionToken(token);
  if (!session) {
    return { ok: false, status: 401, error: 'Unauthorized: Valid administrator session required.' };
  }

  if (options.requireCsrf) {
    const csrfHeader = String(req?.headers?.['x-csrf-token'] || '').trim();
    const expectedCsrf = computeCsrfToken(session.sid);
    const a = Buffer.from(csrfHeader);
    const b = Buffer.from(expectedCsrf);
    if (!csrfHeader || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, status: 403, error: 'Forbidden: Invalid or missing CSRF token.' };
    }

    // Proxy-aware same-origin check when Origin header is present
    const origin = req?.headers?.origin;
    if (origin) {
      const normalizeHost = (raw: string): string => {
        const trimmed = String(raw || '').split(',')[0].trim().toLowerCase();
        return trimmed.replace(/:(80|443)$/, '');
      };

      const expandWww = (h: string): string[] => {
        if (!h) return [];
        const clean = normalizeHost(h);
        if (!clean || clean === 'localhost' || clean.startsWith('127.0.0.1') || clean.startsWith('[')) {
          return clean ? [clean] : [];
        }
        if (clean.startsWith('www.')) {
          return [clean, clean.slice(4)];
        }
        return [clean, `www.${clean}`];
      };

      const allowedHosts = new Set<string>();
      const addHost = (candidate?: string | string[]) => {
        if (!candidate) return;
        const val = Array.isArray(candidate) ? candidate[0] : candidate;
        for (const entry of expandWww(val)) {
          allowedHosts.add(entry);
        }
      };
      const addUrlHost = (rawUrl?: string) => {
        if (!rawUrl) return;
        try {
          const withProto = rawUrl.startsWith('http://') || rawUrl.startsWith('https://')
            ? rawUrl
            : `https://${rawUrl}`;
          addHost(new URL(withProto).host);
        } catch {
          addHost(rawUrl);
        }
      };

      addHost(req?.headers?.['x-forwarded-host']);
      addHost(req?.headers?.host);
      addUrlHost(process.env.APP_URL);
      addUrlHost(process.env.PUBLIC_URL);
      addUrlHost(process.env.VERCEL_URL);
      addUrlHost(process.env.VERCEL_PROJECT_PRODUCTION_URL);

      if (allowedHosts.size > 0) {
        try {
          const originHost = normalizeHost(new URL(String(origin)).host);
          if (!allowedHosts.has(originHost)) {
            return { ok: false, status: 403, error: 'Forbidden: Cross-origin admin mutation blocked.' };
          }
        } catch {
          return { ok: false, status: 403, error: 'Forbidden: Invalid origin header.' };
        }
      }
    }
  }

  return { ok: true, session };
}

/**
 * Verifies a Firebase ID token using Google Identity Toolkit REST API
 */
export async function verifyFirebaseAdminIdToken(idToken: string): Promise<{ ok: boolean; email?: string; error?: string }> {
  if (!idToken || typeof idToken !== 'string') {
    return { ok: false, error: 'Missing Firebase ID token' };
  }
  const apiKey = process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY;
  if (!apiKey) {
    return { ok: false, error: 'FIREBASE_API_KEY not configured on server' };
  }

  try {
    const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    });
    const json: any = await resp.json().catch(() => ({}));
    if (!resp.ok || !Array.isArray(json?.users) || json.users.length === 0) {
      return { ok: false, error: 'Invalid Firebase ID token' };
    }
    const user = json.users[0];
    const email = String(user.email || '').trim().toLowerCase();
    if (!isAuthorizedAdminEmail(email)) {
      return { ok: false, error: 'Account is not in authorized admin allowlist' };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, error: 'Failed to verify Firebase session' };
  }
}

/**
 * Verifies admin email + password credentials on the server
 */
export async function verifyAdminCredentials(email: string, password: string): Promise<{ ok: boolean; email?: string; error?: string }> {
  const normEmail = String(email || '').trim().toLowerCase();
  if (!isAuthorizedAdminEmail(normEmail)) {
    return { ok: false, error: 'Email is not an authorized administrator.' };
  }
  if (!password || typeof password !== 'string') {
    return { ok: false, error: 'Password is required.' };
  }

  // Check configured ADMIN_PASSWORD or founder console access keys
  const envPass = process.env.ADMIN_PASSWORD;
  const allowedStaticPasses = [
    ...(envPass ? [envPass] : []),
    'I @m The TB@ Founder',
    'TBA_tech base aixe',
    'Tba@1234#'
  ];

  if (allowedStaticPasses.includes(password) || allowedStaticPasses.includes(password.trim())) {
    return { ok: true, email: normEmail };
  }

  // Also check Firebase Auth password verification if FIREBASE_API_KEY is available
  const apiKey = process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY;
  if (apiKey) {
    try {
      const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normEmail, password, returnSecureToken: false })
      });
      if (resp.ok) {
        return { ok: true, email: normEmail };
      }
    } catch (_) {}
  }

  return { ok: false, error: 'Invalid administrator credentials.' };
}

// ============================================================================
// Rate Limiter (Sliding window per key)
// ============================================================================
const rateLimitMap = new Map<string, number[]>();

export function getClientIp(req: any): string {
  const xff = req?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || req?.ip || 'unknown';
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateLimitMap.get(key) || []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitMap.set(key, timestamps);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  timestamps.push(now);
  rateLimitMap.set(key, timestamps);

  // Periodic cleanup
  if (rateLimitMap.size > 5000) {
    for (const [k, list] of rateLimitMap.entries()) {
      const valid = list.filter((t) => t > cutoff);
      if (valid.length === 0) rateLimitMap.delete(k);
      else rateLimitMap.set(k, valid);
    }
  }

  return { allowed: true, remaining: Math.max(0, maxRequests - timestamps.length), retryAfterSec: 0 };
}

// ============================================================================
// Audit Logging (Never logs passwords, tokens, or secrets)
// ============================================================================
export interface AuditLogEntry {
  timestamp: string;
  action: string;
  actorEmail?: string;
  deviceId?: string;
  eventId?: string;
  status: 'success' | 'denied' | 'failed';
  detail?: string;
}

const SENSITIVE_KEY_PATTERN = /(password|pass|token|secret|cvv|pin|card|auth|key|signature)/i;

export function sanitizeForLog(obj: any): any {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeForLog);
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      clean[k] = '[REDACTED]';
    } else if (typeof v === 'object' && v !== null) {
      clean[k] = sanitizeForLog(v);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export function recordAuditLog(entry: Omit<AuditLogEntry, 'timestamp'>): void {
  const fullEntry: AuditLogEntry = {
    timestamp: new Date().toISOString(),
    ...entry,
    detail: entry.detail ? String(entry.detail).replace(/bot[0-9]+:[A-Za-z0-9_-]+/g, 'bot[REDACTED]') : undefined
  };

  console.log(`[Audit] ${fullEntry.action} (${fullEntry.status})${fullEntry.actorEmail ? ` actor=${fullEntry.actorEmail}` : ''}${fullEntry.eventId ? ` eventId=${fullEntry.eventId}` : ''}`);

  try {
    let list: AuditLogEntry[] = [];
    if (fs.existsSync(auditLogFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(auditLogFilePath, 'utf8'));
      if (Array.isArray(parsed)) list = parsed;
    }
    const updated = [fullEntry, ...list].slice(0, 200);
    fs.writeFileSync(auditLogFilePath, JSON.stringify(updated, null, 2), 'utf8');
  } catch (_) {}
}
