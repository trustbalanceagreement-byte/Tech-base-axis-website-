import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { recordAuditLog } from './adminSecurity.js';
import { getAdminDataFromSupabase, syncAdminDataToSupabase } from './supabaseHelper.js';

export type CredoAckStatus = 'received' | 'acknowledged' | 'in_development' | 'completed';

export interface CredoTechnologyConfirmation {
  confirmationCode: string;
  event: 'technology.booking.confirmed';
  partner: string;
  sourcePlatform: string;
  dispatchId: string;
  leadId: string;
  confirmedAt: string;
  receivedAt: string;
  ackCallbackUrl?: string;
  client: {
    name: string;
    email: string;
    phone: string;
    companyOrRole?: string;
    location?: string;
  };
  package: {
    domain: 'Technology';
    service: string;
    packageName: string;
    budget: string;
    estimatedValueInr?: number;
    notes?: string;
  };
  status: CredoAckStatus;
  acknowledgedAt?: string;
  inDevelopmentAt?: string;
  completedAt?: string;
  lastSyncedToCredoAt?: string;
  lastAckError?: string;
  internalNotes?: string;
  sourceMethod: 'webhook' | 'pull';
}

const DEFAULT_CREDO_BASE_URL = 'https://ais-pre-hsukjgil3igudzcflotkzw-948184258135.asia-east1.run.app';
const SUPABASE_STORAGE_PATH = 'credo/confirmations.json';

const dataDir = process.env.VERCEL
  ? path.join('/tmp', 'tba_data')
  : path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
  } catch (_) {}
}

const confirmationsFilePath = path.join(dataDir, 'credo_confirmations.json');
const confirmationsMap = new Map<string, CredoTechnologyConfirmation>();

function loadLocalConfirmations(): void {
  try {
    if (fs.existsSync(confirmationsFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(confirmationsFilePath, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item?.confirmationCode && item?.package?.domain === 'Technology') {
            confirmationsMap.set(String(item.confirmationCode), item);
          }
        }
      }
    }
  } catch (_) {}
}
loadLocalConfirmations();

const hydrationPromise = (async () => {
  try {
    const cloud = await getAdminDataFromSupabase<CredoTechnologyConfirmation[]>(SUPABASE_STORAGE_PATH);
    if (Array.isArray(cloud)) {
      let changed = false;
      for (const item of cloud) {
        if (item?.confirmationCode && item?.package?.domain === 'Technology') {
          const code = String(item.confirmationCode);
          if (!confirmationsMap.has(code)) {
            confirmationsMap.set(code, item);
            changed = true;
          }
        }
      }
      if (changed) {
        persistLocalOnly();
      }
    }
  } catch (_) {}
})();

export async function ensureCredoHydrated(): Promise<void> {
  await Promise.race([hydrationPromise, new Promise((r) => setTimeout(r, 2500))]);
}

function persistLocalOnly(): void {
  const arr = getCredoConfirmationsList();
  try {
    fs.writeFileSync(confirmationsFilePath, JSON.stringify(arr, null, 2), 'utf8');
  } catch (_) {}
}

async function persistConfirmations(): Promise<void> {
  const arr = getCredoConfirmationsList();
  try {
    fs.writeFileSync(confirmationsFilePath, JSON.stringify(arr, null, 2), 'utf8');
  } catch (_) {}
  await syncAdminDataToSupabase(SUPABASE_STORAGE_PATH, arr).catch(() => false);
}

export function getCredoWebhookSecret(): string {
  return (process.env.TBA_WEBHOOK_SECRET || '').trim();
}

export function getCredoPartnerApiKey(): string {
  return (process.env.TBA_PARTNER_API_KEY || '').trim();
}

export function getCredoBaseUrl(): string {
  const raw = (process.env.CREDO_BASE_URL || DEFAULT_CREDO_BASE_URL).trim().replace(/\/+$/, '');
  return raw || DEFAULT_CREDO_BASE_URL;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local')) {
    return true;
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const oct = Number(m172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  return false;
}

export function validateCredoOutboundUrl(rawUrl?: string | null): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (isPrivateOrLoopbackHost(parsed.hostname)) return null;

  let configuredOrigin = '';
  try {
    configuredOrigin = new URL(getCredoBaseUrl()).origin;
  } catch {
    return null;
  }

  const allowedHosts = new Set(['credotech.in', 'www.credotech.in']);
  if (parsed.origin === configuredOrigin || allowedHosts.has(parsed.hostname.toLowerCase())) {
    return parsed;
  }
  return null;
}

function cleanStr(val: unknown, maxLen = 500): string {
  if (val === null || val === undefined) return '';
  return String(val).trim().slice(0, maxLen);
}

export function isValidConfirmationCode(code: string): boolean {
  return /^[A-Za-z0-9_-]{3,80}$/.test(code);
}

export function verifyCredoWebhookSignature(
  rawBody: string,
  signatureHeader?: string | string[]
): { ok: boolean; error?: string } {
  const secret = getCredoWebhookSecret();
  if (!secret) {
    return { ok: false, error: 'TBA_WEBHOOK_SECRET is not configured on the server.' };
  }

  const rawSig = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  const sig = typeof rawSig === 'string' ? rawSig.trim() : '';
  if (!sig || !sig.toLowerCase().startsWith('sha256=')) {
    return { ok: false, error: 'Missing or malformed X-Credo-Signature-256 header.' };
  }

  const normalizedSig = 'sha256=' + sig.slice(7).trim().toLowerCase();
  const expected =
    'sha256=' +
    crypto
      .createHmac('sha256', secret)
      .update(rawBody, 'utf8')
      .digest('hex')
      .toLowerCase();

  const sigBuf = Buffer.from(normalizedSig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, error: 'Invalid webhook signature.' };
  }

  return { ok: true };
}

function normalizePayloadToConfirmation(
  payload: any,
  sourceMethod: 'webhook' | 'pull',
  requireEventField: boolean
): { ok: true; record: CredoTechnologyConfirmation } | { ok: false; status: number; error: string } {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, status: 400, error: 'Invalid JSON payload.' };
  }

  const eventName = cleanStr(payload.event, 100);
  if (requireEventField) {
    if (eventName !== 'technology.booking.confirmed') {
      return {
        ok: false,
        status: 400,
        error: `Rejected event "${eventName || 'missing'}": only "technology.booking.confirmed" is accepted.`
      };
    }
  } else if (eventName && eventName !== 'technology.booking.confirmed') {
    return {
      ok: false,
      status: 400,
      error: `Rejected event "${eventName}": only "technology.booking.confirmed" is accepted.`
    };
  }

  const pkg = payload.package && typeof payload.package === 'object' ? payload.package : null;
  const domain = cleanStr(pkg?.domain, 60);
  if (domain !== 'Technology') {
    return {
      ok: false,
      status: 400,
      error: `Rejected domain "${domain || 'missing'}": only package.domain === "Technology" is accepted.`
    };
  }

  const confirmationCode = cleanStr(payload.confirmationCode, 80);
  if (!isValidConfirmationCode(confirmationCode)) {
    return { ok: false, status: 400, error: 'Invalid or missing confirmationCode.' };
  }

  const client = payload.client && typeof payload.client === 'object' ? payload.client : {};
  const clientName = cleanStr(client.name, 160);
  if (!clientName) {
    return { ok: false, status: 400, error: 'Missing required client.name.' };
  }

  const existing = confirmationsMap.get(confirmationCode);
  const validatedAckUrl = validateCredoOutboundUrl(cleanStr(payload.ackCallbackUrl, 500));

  const incomingStatusRaw = cleanStr(payload.status, 40).toLowerCase();
  const validStatuses: CredoAckStatus[] = ['received', 'acknowledged', 'in_development', 'completed'];
  const incomingStatus = validStatuses.includes(incomingStatusRaw as CredoAckStatus)
    ? (incomingStatusRaw as CredoAckStatus)
    : undefined;

  const estValNum =
    pkg?.estimatedValueInr !== undefined && pkg?.estimatedValueInr !== null && !isNaN(Number(pkg.estimatedValueInr))
      ? Number(pkg.estimatedValueInr)
      : existing?.package?.estimatedValueInr;

  const record: CredoTechnologyConfirmation = {
    confirmationCode,
    event: 'technology.booking.confirmed',
    partner: cleanStr(payload.partner, 120) || existing?.partner || 'Tech Base Axis',
    sourcePlatform: cleanStr(payload.sourcePlatform, 160) || existing?.sourcePlatform || 'Credo Tech (credotech.in)',
    dispatchId: cleanStr(payload.dispatchId, 120) || existing?.dispatchId || '',
    leadId: cleanStr(payload.leadId, 120) || existing?.leadId || '',
    confirmedAt: cleanStr(payload.confirmedAt, 80) || existing?.confirmedAt || new Date().toISOString(),
    receivedAt: existing?.receivedAt || new Date().toISOString(),
    ackCallbackUrl: validatedAckUrl ? validatedAckUrl.toString() : existing?.ackCallbackUrl,
    client: {
      name: clientName,
      email: cleanStr(client.email, 200).toLowerCase() || existing?.client?.email || '',
      phone: cleanStr(client.phone, 60) || existing?.client?.phone || '',
      companyOrRole: cleanStr(client.companyOrRole, 180) || existing?.client?.companyOrRole || undefined,
      location: cleanStr(client.location, 180) || existing?.client?.location || undefined
    },
    package: {
      domain: 'Technology',
      service: cleanStr(pkg?.service, 240) || existing?.package?.service || 'Custom Software & Technology',
      packageName: cleanStr(pkg?.packageName, 240) || existing?.package?.packageName || 'Technology Package',
      budget: cleanStr(pkg?.budget, 120) || existing?.package?.budget || 'Custom Quote',
      estimatedValueInr: estValNum,
      notes: cleanStr(pkg?.notes, 2000) || existing?.package?.notes || undefined
    },
    status: existing?.status || incomingStatus || 'received',
    acknowledgedAt: existing?.acknowledgedAt,
    inDevelopmentAt: existing?.inDevelopmentAt,
    completedAt: existing?.completedAt,
    lastSyncedToCredoAt: existing?.lastSyncedToCredoAt,
    lastAckError: existing?.lastAckError,
    internalNotes: existing?.internalNotes,
    sourceMethod: existing?.sourceMethod || sourceMethod
  };

  return { ok: true, record };
}

export function getCredoConfirmationsList(): CredoTechnologyConfirmation[] {
  return Array.from(confirmationsMap.values()).sort((a, b) =>
    String(b.confirmedAt || b.receivedAt || '').localeCompare(String(a.confirmedAt || a.receivedAt || ''))
  );
}

export function getSafeCredoIntegrationConfig() {
  const baseUrl = getCredoBaseUrl();
  let credoHost = baseUrl;
  try {
    credoHost = new URL(baseUrl).origin;
  } catch (_) {}
  return {
    webhookUrl: 'https://tbaonline.online/api/credo-webhook',
    webhookSecretConfigured: Boolean(getCredoWebhookSecret()),
    partnerApiKeyConfigured: Boolean(getCredoPartnerApiKey()),
    credoBaseUrl: credoHost,
    acceptedEvent: 'technology.booking.confirmed',
    acceptedDomain: 'Technology',
    mode: 'one-way-inbound'
  };
}

export async function processCredoWebhook(options: {
  rawBody: string;
  parsedBody?: any;
  signatureHeader?: string | string[];
  onNewConfirmation?: (confirmation: CredoTechnologyConfirmation) => Promise<void>;
}): Promise<{
  status: number;
  body: Record<string, any>;
}> {
  await ensureCredoHydrated();

  const rawBody = typeof options.rawBody === 'string' ? options.rawBody : '';
  const sigCheck = verifyCredoWebhookSignature(rawBody, options.signatureHeader);
  if (!sigCheck.ok) {
    recordAuditLog({
      action: 'credo_webhook_rejected',
      status: 'denied',
      detail: sigCheck.error
    });
    return {
      status: 401,
      body: { ok: false, error: sigCheck.error || 'Unauthorized' }
    };
  }

  let payload: any = options.parsedBody;
  if (!payload || typeof payload !== 'object' || Object.keys(payload).length === 0) {
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return { status: 400, body: { ok: false, error: 'Malformed JSON body.' } };
    }
  }

  const normalized = normalizePayloadToConfirmation(payload, 'webhook', true);
  if (!normalized.ok) {
    const errRes = normalized as { ok: false; status: number; error: string };
    recordAuditLog({
      action: 'credo_webhook_isolated_reject',
      status: 'denied',
      detail: errRes.error
    });
    return {
      status: errRes.status,
      body: { ok: false, error: errRes.error }
    };
  }

  const record = normalized.record;
  const isNew = !confirmationsMap.has(record.confirmationCode);
  confirmationsMap.set(record.confirmationCode, record);
  await persistConfirmations();

  recordAuditLog({
    action: 'credo_webhook_confirmed',
    eventId: record.confirmationCode,
    status: 'success',
    detail: `domain=Technology, package=${record.package.packageName}, duplicate=${!isNew}`
  });

  if (isNew && options.onNewConfirmation) {
    try {
      await options.onNewConfirmation(record);
    } catch (_) {}
  }

  return {
    status: 200,
    body: {
      ok: true,
      received: true,
      duplicate: !isNew,
      confirmationCode: record.confirmationCode,
      status: record.status
    }
  };
}

export async function pullMissedCredoConfirmations(actorEmail?: string): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  fetched?: number;
  added?: number;
  updated?: number;
  ignoredNonTech?: number;
  confirmations?: CredoTechnologyConfirmation[];
}> {
  await ensureCredoHydrated();

  const apiKey = getCredoPartnerApiKey();
  if (!apiKey) {
    return {
      ok: false,
      status: 400,
      error: 'TBA_PARTNER_API_KEY is not configured in backend environment variables.'
    };
  }

  const baseUrl = validateCredoOutboundUrl(getCredoBaseUrl());
  if (!baseUrl) {
    return {
      ok: false,
      status: 400,
      error: 'CREDO_BASE_URL must be a valid HTTPS Credo Tech URL.'
    };
  }

  const targetUrl = `${baseUrl.origin}/api/partner/tba/confirmations`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(targetUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'X-TBA-API-Key': apiKey
      }
    });
    clearTimeout(timeout);

    const json: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg = cleanStr(json?.error || json?.message, 250) || `Credo Tech API returned HTTP ${response.status}`;
      recordAuditLog({
        action: 'credo_pull_confirmations',
        actorEmail,
        status: 'failed',
        detail: msg
      });
      return { ok: false, status: response.status >= 400 ? response.status : 502, error: msg };
    }

    const rawItems: any[] = Array.isArray(json)
      ? json
      : Array.isArray(json?.confirmations)
      ? json.confirmations
      : Array.isArray(json?.items)
      ? json.items
      : Array.isArray(json?.data)
      ? json.data
      : [];

    let added = 0;
    let updated = 0;
    let ignoredNonTech = 0;

    for (const raw of rawItems) {
      const res = normalizePayloadToConfirmation(raw, 'pull', false);
      if (!res.ok) {
        ignoredNonTech += 1;
        continue;
      }
      const code = res.record.confirmationCode;
      if (confirmationsMap.has(code)) {
        updated += 1;
      } else {
        added += 1;
      }
      confirmationsMap.set(code, res.record);
    }

    if (added > 0 || updated > 0) {
      await persistConfirmations();
    }

    recordAuditLog({
      action: 'credo_pull_confirmations',
      actorEmail,
      status: 'success',
      detail: `fetched=${rawItems.length}, added=${added}, updated=${updated}, ignoredNonTech=${ignoredNonTech}`
    });

    return {
      ok: true,
      status: 200,
      fetched: rawItems.length,
      added,
      updated,
      ignoredNonTech,
      confirmations: getCredoConfirmationsList()
    };
  } catch (err: any) {
    clearTimeout(timeout);
    const msg = err?.name === 'AbortError' ? 'Credo Tech API request timed out.' : cleanStr(err?.message, 220) || 'Network error reaching Credo Tech.';
    return { ok: false, status: 502, error: msg };
  }
}

export async function acknowledgeCredoConfirmation(options: {
  confirmationCode: string;
  status: 'acknowledged' | 'in_development' | 'completed';
  note?: string;
  actorEmail?: string;
}): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  syncedToCredo?: boolean;
  confirmation?: CredoTechnologyConfirmation;
}> {
  await ensureCredoHydrated();

  const code = cleanStr(options.confirmationCode, 80);
  if (!isValidConfirmationCode(code)) {
    return { ok: false, status: 400, error: 'Invalid confirmationCode.' };
  }

  const allowedStatuses = new Set(['acknowledged', 'in_development', 'completed']);
  if (!allowedStatuses.has(options.status)) {
    return { ok: false, status: 400, error: 'Invalid status. Expected acknowledged, in_development, or completed.' };
  }

  const existing = confirmationsMap.get(code);
  if (!existing) {
    return { ok: false, status: 404, error: `Credo confirmation ${code} not found.` };
  }

  const nowIso = new Date().toISOString();
  const updated: CredoTechnologyConfirmation = {
    ...existing,
    status: options.status,
    ...(options.status === 'acknowledged' ? { acknowledgedAt: existing.acknowledgedAt || nowIso } : {}),
    ...(options.status === 'in_development'
      ? { acknowledgedAt: existing.acknowledgedAt || nowIso, inDevelopmentAt: existing.inDevelopmentAt || nowIso }
      : {}),
    ...(options.status === 'completed'
      ? {
          acknowledgedAt: existing.acknowledgedAt || nowIso,
          inDevelopmentAt: existing.inDevelopmentAt || nowIso,
          completedAt: nowIso
        }
      : {})
  };

  let syncedToCredo = false;
  let syncError: string | undefined;

  const apiKey = getCredoPartnerApiKey();
  const callbackFromRecord = validateCredoOutboundUrl(existing.ackCallbackUrl);
  const configuredBase = validateCredoOutboundUrl(getCredoBaseUrl());
  const targetUrl =
    callbackFromRecord?.toString() ||
    (configuredBase ? `${configuredBase.origin}/api/partner/tba/confirmations/${encodeURIComponent(code)}/acknowledge` : '');

  if (!apiKey) {
    syncError = 'Updated locally; TBA_PARTNER_API_KEY is not configured yet to notify Credo Tech.';
  } else if (!targetUrl) {
    syncError = 'Updated locally; CREDO_BASE_URL is not a valid HTTPS URL.';
  } else {
    const bodyPayload = JSON.stringify({
      confirmationCode: code,
      status: options.status,
      note: cleanStr(options.note, 500) || undefined,
      updatedAt: nowIso
    });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      let resp = await fetch(targetUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-TBA-API-Key': apiKey
        },
        body: bodyPayload
      });

      if (resp.status === 405) {
        resp = await fetch(targetUrl, {
          method: 'PATCH',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-TBA-API-Key': apiKey
          },
          body: bodyPayload
        });
      }

      clearTimeout(timeout);
      if (resp.ok) {
        syncedToCredo = true;
        updated.lastSyncedToCredoAt = nowIso;
        updated.lastAckError = undefined;
      } else {
        const errJson: any = await resp.json().catch(() => ({}));
        syncError = cleanStr(errJson?.error || errJson?.message, 220) || `Credo Tech callback returned HTTP ${resp.status}`;
        updated.lastAckError = syncError;
      }
    } catch (err: any) {
      clearTimeout(timeout);
      syncError = err?.name === 'AbortError' ? 'Credo Tech callback timed out.' : cleanStr(err?.message, 200) || 'Network error calling Credo Tech.';
      updated.lastAckError = syncError;
    }
  }

  confirmationsMap.set(code, updated);
  await persistConfirmations();

  recordAuditLog({
    action: 'credo_status_acknowledge',
    actorEmail: options.actorEmail,
    eventId: code,
    status: syncedToCredo ? 'success' : 'failed',
    detail: `status=${options.status}, syncedToCredo=${syncedToCredo}${syncError ? `, note=${syncError}` : ''}`
  });

  return {
    ok: true,
    status: 200,
    syncedToCredo,
    error: syncError,
    confirmation: updated
  };
}

export async function updateCredoInternalNotes(
  confirmationCode: string,
  internalNotes: string,
  actorEmail?: string
): Promise<{ ok: boolean; confirmation?: CredoTechnologyConfirmation; error?: string }> {
  await ensureCredoHydrated();
  const code = cleanStr(confirmationCode, 80);
  if (!isValidConfirmationCode(code)) {
    return { ok: false, error: 'Invalid confirmationCode.' };
  }
  const existing = confirmationsMap.get(code);
  if (!existing) {
    return { ok: false, error: `Credo confirmation ${code} not found.` };
  }
  const updated: CredoTechnologyConfirmation = {
    ...existing,
    internalNotes: cleanStr(internalNotes, 2000) || undefined
  };
  confirmationsMap.set(code, updated);
  await persistConfirmations();
  recordAuditLog({
    action: 'credo_notes_updated',
    actorEmail,
    eventId: code,
    status: 'success'
  });
  return { ok: true, confirmation: updated };
}

export async function deleteCredoConfirmation(
  confirmationCode: string,
  actorEmail?: string
): Promise<{ ok: boolean; error?: string }> {
  await ensureCredoHydrated();
  const code = cleanStr(confirmationCode, 80);
  if (!isValidConfirmationCode(code)) {
    return { ok: false, error: 'Invalid confirmationCode.' };
  }
  const existed = confirmationsMap.delete(code);
  if (existed) {
    await persistConfirmations();
    recordAuditLog({
      action: 'credo_confirmation_deleted',
      actorEmail,
      eventId: code,
      status: 'success'
    });
  }
  return { ok: existed };
}
