// Unified Vercel Serverless API Router (/api/router.ts)
// Handles all /api/* routes within 1 Vercel Serverless Function and supports custom-domain CORS.
import {
  buildAdminCookieHeader,
  checkRateLimit,
  computeCsrfToken,
  createAdminSession,
  getClientIp,
  recordAuditLog,
  revokeSessionId,
  verifyAdminCredentials,
  verifyAdminRequest,
  verifyFirebaseAdminIdToken
} from '../server/adminSecurity.js';
import {
  dispatchAdminNotification,
  ensureOrchestratorHydrated,
  getNotificationDeliveryStatusList,
  getSafeNotificationHealth
} from '../server/notificationOrchestrator.js';
import {
  getRecentNotifications,
  registerAdminSubscription,
  unregisterAdminSubscription
} from '../server/onesignalService.js';
import {
  getVapidPublicKey,
  listAdminDevicesSanitized,
  registerAuthorizedAdminDevice,
  revokeAdminDevice
} from '../server/webPushService.js';
import {
  handleCreateRazorpayOrder,
  handleVerifyRazorpaySignature
} from '../server/razorpayHelper.js';
import { processVerifyPayment } from '../server/verifyPayment.js';
import {
  deleteInquiry,
  getInquiriesList,
  purgeDummyInquiries,
  saveInquiry,
  updateInquiry
} from '../server/inquiryHelper.js';
import {
  isKnownDummyOrTestInquiry,
  issueHumanChallenge,
  issueNotifyProofToken,
  stripBotGuardFields,
  validateHumanSubmission,
  verifyNotifyProofToken
} from '../server/botGuard.js';
import { resolveInstagramMedia } from '../server/instagramMediaHelper.js';
import {
  createSignedSupabaseUploadUrl,
  getPackagesEnvelopeFromSupabase,
  getPackagesFromSupabase,
  getProjectCategoriesFromSupabase,
  getProjectsFromSupabase,
  getSupabaseStorageStatus,
  handleSupabaseUploadStream,
  resolveActiveBucket,
  supabaseServerClient,
  syncPackagesEnvelopeToSupabase,
  syncPackagesToSupabase,
  syncProjectCategoriesToSupabase,
  syncProjectsToSupabase
} from '../server/supabaseHelper.js';
import {
  deleteActivityUser,
  getActivityDashboard,
  getPackagesEnvelope,
  getPackagesList,
  getProjectCategoriesList,
  getProjectsList,
  recordActivityEvent,
  sanitizeProjectCategories,
  savePackagesEnvelope,
  savePackagesList,
  saveProjectCategoriesList,
  saveProjectsList
} from '../server/activityHelper.js';
import {
  acknowledgeCredoConfirmation,
  deleteCredoConfirmation,
  ensureCredoHydrated,
  getCredoConfirmationsList,
  getSafeCredoIntegrationConfig,
  processCredoWebhook,
  pullMissedCredoConfirmations,
  updateCredoInternalNotes
} from '../server/credoPartnerService.js';

export const config = {
  api: {
    bodyParser: false
  }
};

function applyCorsHeaders(req: any, res: any): void {
  const origin = String(req?.headers?.origin || '').trim();
  const isAllowedOrigin =
    !origin ||
    origin === 'https://www.tbaonline.online' ||
    origin === 'https://tbaonline.online' ||
    origin.endsWith('.run.app') ||
    origin.endsWith('.vercel.app') ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:');

  if (origin && isAllowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token, X-Credo-Signature-256');
}

async function readAndParseRequestBody(req: any): Promise<void> {
  if (typeof req?.rawBody === 'string' && req?.body !== undefined) return;
  if (typeof req?.body === 'string') {
    req.rawBody = req.body;
    try {
      req.body = req.body ? JSON.parse(req.body) : {};
    } catch {
      req.body = {};
    }
    return;
  }
  if (Buffer.isBuffer(req?.body)) {
    req.rawBody = req.body.toString('utf8');
    try {
      req.body = req.rawBody ? JSON.parse(req.rawBody) : {};
    } catch {
      req.body = {};
    }
    return;
  }
  if (req?.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    req.rawBody = JSON.stringify(req.body);
    return;
  }
  const method = String(req?.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    req.rawBody = '';
    return;
  }
  if (typeof req?.on !== 'function') {
    req.rawBody = '';
    return;
  }
  await new Promise<void>((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const MAX_BYTES = 10 * 1024 * 1024;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      req.rawBody = raw;
      try {
        req.body = raw ? JSON.parse(raw) : {};
      } catch {
        req.body = raw;
      }
      resolve();
    };
    req.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      totalBytes += buf.length;
      if (totalBytes <= MAX_BYTES) {
        chunks.push(buf);
      }
    });
    req.on('end', finish);
    req.on('error', finish);
    if (req.readableEnded) finish();
  });
}

function parseBody(req: any): any {
  const b = req?.body;
  if (!b) return {};
  if (typeof b === 'string') {
    try {
      return JSON.parse(b);
    } catch {
      return {};
    }
  }
  return b;
}

function getQueryParam(req: any, key: string): string {
  const fromQuery = req?.query?.[key];
  if (fromQuery !== undefined && fromQuery !== null) {
    return Array.isArray(fromQuery) ? String(fromQuery[0] || '') : String(fromQuery);
  }
  try {
    const u = new URL(String(req?.url || '/'), 'http://localhost');
    return u.searchParams.get(key) || '';
  } catch {
    return '';
  }
}

function resolveApiSubpath(req: any): string {
  const qPath = req?.query?.__path;
  if (qPath !== undefined && qPath !== null && String(qPath).trim() !== '') {
    const raw = Array.isArray(qPath) ? qPath.join('/') : String(qPath);
    const cleaned = '/' + raw.replace(/^\/+/, '').replace(/\/+$/, '');
    return cleaned === '/' ? '/' : cleaned;
  }
  const rawUrl = String(req?.url || '/');
  const pathname = rawUrl.split('?')[0] || '/';
  const stripped = pathname.replace(/^\/api(?=\/|$)/, '').replace(/\/+$/, '');
  return stripped || '/';
}

const INQUIRY_FOLDER = 'inquiries';
const safeId = (id: unknown) => String(id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
const inquiryPathFor = (id: string) => `${INQUIRY_FOLDER}/${id}.json`;

async function readInquiryOneFromSupabase(id: string): Promise<any | null> {
  try {
    const bucketName = await resolveActiveBucket();
    const { data, error } = await supabaseServerClient.storage.from(bucketName).download(inquiryPathFor(id));
    if (error || !data) return null;
    return JSON.parse(await data.text());
  } catch {
    return null;
  }
}

async function writeInquiryOneToSupabase(id: string, value: any): Promise<boolean> {
  try {
    const bucketName = await resolveActiveBucket();
    const body = new Blob([JSON.stringify(value)], { type: 'application/json' });
    const { error } = await supabaseServerClient.storage
      .from(bucketName)
      .upload(inquiryPathFor(id), body, { contentType: 'application/json', cacheControl: '0', upsert: true });
    return !error;
  } catch {
    return false;
  }
}

export default async function handler(req: any, res: any) {
  applyCorsHeaders(req, res);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const subpath = resolveApiSubpath(req);

  // Raw binary stream upload route must run BEFORE readAndParseRequestBody consumes req stream
  if (subpath === '/supabase/upload') {
    return handleSupabaseUploadStream(req, res);
  }

  try {
    await readAndParseRequestBody(req);
  } catch (_) {}

  try {
    await ensureOrchestratorHydrated();
  } catch (_) {}

  try {
    // 1. Health & safe notification status
    if (subpath === '/health') {
      return res.status(200).json({
        status: 'ok',
        ...getSafeNotificationHealth(),
        host: 'vercel'
      });
    }

    if (subpath === '/notification-status') {
      return res.status(200).json({
        ...getSafeNotificationHealth(),
        host: 'vercel'
      });
    }

    // 1b. Stateless human verification challenge for booking, appointment & inquiry forms
    if (subpath === '/human-challenge') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      const ip = getClientIp(req);
      const limit = checkRateLimit(`challenge:${ip}`, 40, 60 * 1000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      }
      return res.status(200).json({ success: true, ...issueHumanChallenge() });
    }

    // 2. Notification dispatch endpoints (rate-limited, validated, bot-protected, idempotent)
    if (subpath === '/notify-admin') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const ip = getClientIp(req);
      const limit = checkRateLimit(`notify:${ip}`, 15, 60 * 1000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        return res.status(429).json({ error: 'Too many notification requests. Please wait.' });
      }
      try {
        const eventData = parseBody(req);
        if (!eventData || typeof eventData !== 'object' || Array.isArray(eventData)) {
          return res.status(400).json({ error: 'Missing notification payload' });
        }
        if (isKnownDummyOrTestInquiry(eventData)) {
          return res.status(400).json({ error: 'Test or demo notifications are blocked.' });
        }
        const evType = String(eventData.eventType || '').trim();
        const isSignupEvent = evType === 'account_created' || evType === 'user_signup';
        const isBookingEvent = !isSignupEvent && evType !== 'credo_technology_booking';

        if (isSignupEvent) {
          const signupCheck = validateHumanSubmission(eventData, req, {
            requireChallenge: false,
            requireEmail: true,
            maxPerIpPer10Min: 5,
            maxPerEmailPerHour: 2
          });
          if (!signupCheck.ok) {
            return res.status(signupCheck.status).json({ error: signupCheck.error });
          }
        } else if (isBookingEvent) {
          const proofRef = eventData.bookingId || eventData.appointmentId || eventData.quoteId || eventData.enquiryId || eventData.inquiryId || eventData.clientId || eventData.eventId;
          const hasValidProof = verifyNotifyProofToken(eventData._notifyProof, proofRef ? String(proofRef) : undefined);
          if (!hasValidProof) {
            const humanCheck = validateHumanSubmission(eventData, req, {
              requireChallenge: true,
              requireEmail: true
            });
            if (!humanCheck.ok) {
              return res.status(humanCheck.status).json({ error: humanCheck.error, code: humanCheck.code });
            }
          }
        }

        const result = await dispatchAdminNotification(stripBotGuardFields(eventData));
        return res.status(200).json(result);
      } catch (error: any) {
        const isValidation = /Unsupported|requires|must be/i.test(error?.message || '');
        return res.status(isValidation ? 400 : 500).json({ error: error?.message || 'Internal server error' });
      }
    }

    if (subpath === '/notify-booking') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const ip = getClientIp(req);
      const limit = checkRateLimit(`notify:${ip}`, 10, 60 * 1000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        return res.status(429).json({ error: 'Too many requests' });
      }
      const payload = parseBody(req);
      const proofRef = payload?.bookingId || payload?.appointmentId || payload?.inquiryId || payload?.clientId;
      const hasValidProof = verifyNotifyProofToken(payload?._notifyProof, proofRef ? String(proofRef) : undefined);
      if (!hasValidProof) {
        const humanCheck = validateHumanSubmission(payload, req, {
          requireChallenge: true,
          requireEmail: true
        });
        if (!humanCheck.ok) {
          return res.status(humanCheck.status).json({ error: humanCheck.error, code: humanCheck.code });
        }
      }
      const result = await dispatchAdminNotification({
        ...stripBotGuardFields(payload),
        eventType: payload.eventType || 'inquiry_message'
      });
      return res.status(200).json(result);
    }

    // 3. Payment order & verification
    if (subpath === '/create-order') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const result = await handleCreateRazorpayOrder(parseBody(req));
      if (!result.success) return res.status(result.statusCode).json({ error: result.error });
      return res.status(result.statusCode).json(result.data);
    }

    if (subpath === '/verify-payment') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const result = await processVerifyPayment(parseBody(req), {
        sendAdminOneSignalNotification: dispatchAdminNotification,
        handleVerifyRazorpaySignature
      });
      return res.status(result.status).json(result.body);
    }

    // 4. Inquiries (Bot-protected persistence across inquiryHelper + Supabase Storage)
    if (subpath === '/inquiries/purge-dummy') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: false });
      if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
      const localResult = purgeDummyInquiries();
      const cloudRemoved: string[] = [];
      try {
        const bucketName = await resolveActiveBucket();
        const { data: files } = await supabaseServerClient.storage
          .from(bucketName)
          .list(INQUIRY_FOLDER, { limit: 300 });
        if (Array.isArray(files)) {
          const toDelete: string[] = [];
          for (const f of files) {
            if (!f?.name?.endsWith('.json')) continue;
            const fid = f.name.replace(/\.json$/, '');
            const item = await readInquiryOneFromSupabase(fid);
            if (!item || isKnownDummyOrTestInquiry({ ...item, id: item.id || fid })) {
              toDelete.push(inquiryPathFor(fid));
              cloudRemoved.push(fid);
            }
          }
          if (toDelete.length > 0) {
            await supabaseServerClient.storage.from(bucketName).remove(toDelete);
          }
        }
      } catch (_) {}
      const uniqueRemoved = Array.from(new Set([...localResult.removedIds, ...cloudRemoved]));
      return res.status(200).json({
        success: true,
        removedCount: uniqueRemoved.length,
        removedIds: uniqueRemoved,
        remaining: localResult.remaining
      });
    }

    if (subpath === '/inquiries') {
      if (req.method === 'POST') {
        const inq = parseBody(req);
        const id = safeId(inq?.id);
        if (!id || typeof inq?.clientName !== 'string') {
          return res.status(400).json({ error: 'Invalid inquiry' });
        }
        const humanCheck = validateHumanSubmission(inq, req, {
          requireChallenge: true,
          requireEmail: true
        });
        if (!humanCheck.ok) {
          return res.status(humanCheck.status).json({ error: humanCheck.error, code: humanCheck.code });
        }
        const cleanInq = stripBotGuardFields(inq);
        const record = { ...cleanInq, id: cleanInq.id, cloudSavedAt: new Date().toISOString() };
        const serverSaved = saveInquiry(record);
        const cloudSaved = await writeInquiryOneToSupabase(id, record);
        const notifyProof = issueNotifyProofToken(String(cleanInq.id || id), String(cleanInq.eventType || 'contact_enquiry'));
        return res.status(200).json({
          success: Boolean(serverSaved?.success || cloudSaved),
          id,
          cloudSaved,
          _notifyProof: notifyProof
        });
      }

      if (req.method === 'PUT') {
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
        const body = parseBody(req);
        const id = safeId(body.id);
        if (!id) return res.status(400).json({ error: 'Missing id' });
        updateInquiry(body.id, body.patch || {});
        try {
          const existing = (await readInquiryOneFromSupabase(id)) || { id: body.id };
          await writeInquiryOneToSupabase(id, { ...existing, ...(body.patch || {}), id: body.id });
        } catch (_) {}
        return res.status(200).json({ success: true });
      }

      if (req.method === 'DELETE') {
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
        const rawId = getQueryParam(req, 'id');
        const id = safeId(rawId);
        if (!id) return res.status(400).json({ error: 'Missing id' });
        deleteInquiry(rawId || id);
        try {
          const bucketName = await resolveActiveBucket();
          await supabaseServerClient.storage.from(bucketName).remove([inquiryPathFor(id)]);
        } catch (_) {}
        return res.status(200).json({ success: true });
      }

      if (req.method === 'GET') {
        const planEmail = getQueryParam(req, 'plans').trim().toLowerCase();
        if (!planEmail) {
          const auth = verifyAdminRequest(req, { requireCsrf: false });
          if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error, inquiries: [] });
        }

        const merged = new Map<string, any>();
        for (const localItem of getInquiriesList()) {
          if (localItem?.id) merged.set(String(localItem.id), localItem);
        }

        try {
          const bucketName = await resolveActiveBucket();
          const { data: files, error } = await supabaseServerClient.storage
            .from(bucketName)
            .list(INQUIRY_FOLDER, { limit: 300, sortBy: { column: 'created_at', order: 'desc' } });
          if (!error && Array.isArray(files)) {
            const names = files.filter((f: any) => f.name.endsWith('.json')).slice(0, 300);
            const items = await Promise.all(names.map((f: any) => readInquiryOneFromSupabase(f.name.replace(/\.json$/, ''))));
            for (const item of items) {
              if (item?.id && !isKnownDummyOrTestInquiry(item)) {
                merged.set(String(item.id), { ...merged.get(String(item.id)), ...item });
              }
            }
          }
        } catch (_) {}

        const all = Array.from(merged.values())
          .filter((item) => item && !isKnownDummyOrTestInquiry(item))
          .sort((a, b) =>
            String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''))
          );

        if (planEmail) {
          const mine = all
            .filter((i: any) => i.planCategory && String(i.email || '').trim().toLowerCase() === planEmail)
            .map((i: any) => ({
              id: i.id,
              clientName: i.clientName,
              email: i.email,
              phone: i.phone,
              totalPrice: i.totalPrice,
              status: i.status,
              selectedPackage: i.selectedPackage,
              projectType: i.projectType,
              planCategory: i.planCategory,
              planTerm: i.planTerm,
              planDecision: i.planDecision,
              planStartAt: i.planStartAt,
              planEndAt: i.planEndAt
            }));
          return res.status(200).json({ success: true, plans: mine });
        }
        return res.status(200).json({ success: true, inquiries: all });
      }

      return res.status(405).json({ error: 'Method not allowed' });
    }

    // 5. Admin Authentication & Session Management
    if (subpath === '/admin/session') {
      if (req.method === 'GET') {
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        if (!auth.ok || !auth.session) {
          return res.status(auth.status || 401).json({ authenticated: false, error: auth.error });
        }
        return res.status(200).json({
          authenticated: true,
          email: auth.session.email,
          deviceId: auth.session.deviceId,
          csrfToken: computeCsrfToken(auth.session.sid),
          expiresAt: auth.session.exp
        });
      }

      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      const ip = getClientIp(req);
      const limit = checkRateLimit(`admin_login:${ip}`, 15, 15 * 60 * 1000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        return res.status(429).json({ error: 'Too many authentication attempts. Try again later.' });
      }

      const body = parseBody(req);
      const { email, password, firebaseIdToken, deviceId } = body;

      let verifiedEmail: string | undefined;
      if (firebaseIdToken) {
        const fb = await verifyFirebaseAdminIdToken(firebaseIdToken);
        if (fb.ok && fb.email) verifiedEmail = fb.email;
      }

      if (!verifiedEmail && email && password) {
        const cred = await verifyAdminCredentials(email, password);
        if (cred.ok && cred.email) {
          verifiedEmail = cred.email;
        } else {
          recordAuditLog({
            action: 'admin_login',
            actorEmail: String(email || '').toLowerCase(),
            status: 'denied',
            detail: cred.error
          });
          return res.status(401).json({ error: cred.error || 'Invalid administrator credentials.' });
        }
      }

      if (!verifiedEmail) {
        return res.status(401).json({ error: 'Valid administrator credentials or Firebase token required.' });
      }

      const { token, csrfToken, session } = createAdminSession(verifiedEmail, deviceId);
      res.setHeader('Set-Cookie', buildAdminCookieHeader(token, req, false));
      recordAuditLog({
        action: 'admin_login',
        actorEmail: session.email,
        deviceId: session.deviceId,
        status: 'success'
      });

      return res.status(200).json({
        authenticated: true,
        email: session.email,
        deviceId: session.deviceId,
        csrfToken,
        sessionToken: token,
        expiresAt: session.exp
      });
    }

    if (subpath === '/admin/logout') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: false });
      const body = parseBody(req);
      if (auth.ok && auth.session) {
        revokeSessionId(auth.session.sid, auth.session.exp);
        revokeAdminDevice({
          sessionId: auth.session.sid,
          deviceId: body?.deviceId || auth.session.deviceId,
          endpoint: body?.endpoint,
          onesignalSubscriptionId: body?.onesignalSubscriptionId
        });
        if (body?.onesignalSubscriptionId) {
          unregisterAdminSubscription(body.onesignalSubscriptionId);
        }
        recordAuditLog({
          action: 'admin_logout',
          actorEmail: auth.session.email,
          deviceId: body?.deviceId || auth.session.deviceId,
          status: 'success'
        });
      }
      res.setHeader('Set-Cookie', buildAdminCookieHeader('', req, true));
      return res.status(200).json({ success: true, loggedOut: true });
    }

    if (subpath === '/admin/vapid-public-key') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: false });
      if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
      return res.status(200).json({ publicKey: getVapidPublicKey() });
    }

    if (subpath === '/admin/devices') {
      if (req.method === 'GET') {
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
        return res.status(200).json({ success: true, devices: listAdminDevicesSanitized() });
      }
      if (req.method === 'DELETE') {
        const auth = verifyAdminRequest(req, { requireCsrf: true });
        if (!auth.ok || !auth.session) return res.status(auth.status || 401).json({ error: auth.error });
        const body = parseBody(req);
        const deviceId = (getQueryParam(req, 'deviceId') || String(body?.deviceId || '')).trim();
        if (!deviceId) return res.status(400).json({ error: 'Missing deviceId' });
        const revoked = revokeAdminDevice({ deviceId });
        recordAuditLog({
          action: 'admin_device_removed',
          actorEmail: auth.session.email,
          deviceId,
          status: 'success'
        });
        return res.status(200).json({ success: true, revoked });
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }

    if (subpath === '/admin/test-notification') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: true });
      if (!auth.ok || !auth.session) return res.status(auth.status || 401).json({ error: auth.error });
      const body = parseBody(req);
      const result = await dispatchAdminNotification({
        eventType: body?.eventType || 'contact_enquiry',
        clientName: body?.clientName || 'TEST ALERT',
        email: body?.email || auth.session.email,
        subject: body?.subject || 'Test notification from Admin panel',
        message: body?.message || 'Verified secure admin notification test across Telegram and authorized admin devices.',
        idempotencyKey: `test:${Date.now()}`,
        timestamp: new Date().toISOString()
      });
      return res.status(200).json(result);
    }

    if (subpath === '/register-admin-device') {
      if (req.method === 'POST') {
        const auth = verifyAdminRequest(req, { requireCsrf: true });
        if (!auth.ok || !auth.session) {
          recordAuditLog({ action: 'register_admin_device', status: 'denied', detail: auth.error });
          return res.status(auth.status || 401).json({ error: auth.error });
        }
        const body = parseBody(req);
        const { subscriptionId, pushSubscription, deviceId } = body;
        if (!subscriptionId && !pushSubscription?.endpoint) {
          return res.status(400).json({ error: 'Missing pushSubscription or subscriptionId' });
        }
        const device = registerAuthorizedAdminDevice(auth.session, {
          deviceId: deviceId || auth.session.deviceId,
          pushSubscription: pushSubscription || null,
          onesignalSubscriptionId: subscriptionId || null,
          userAgent: String(req.headers?.['user-agent'] || '')
        });
        if (subscriptionId) registerAdminSubscription(subscriptionId);
        recordAuditLog({
          action: 'register_admin_device',
          actorEmail: auth.session.email,
          deviceId: device.deviceId,
          status: 'success'
        });
        return res.status(200).json({
          success: true,
          deviceId: device.deviceId,
          approved: device.approved,
          active: device.active
        });
      }
      if (req.method === 'DELETE') {
        const auth = verifyAdminRequest(req, { requireCsrf: true });
        if (!auth.ok || !auth.session) return res.status(auth.status || 401).json({ error: auth.error });
        const body = parseBody(req);
        const revoked = revokeAdminDevice({
          deviceId: body?.deviceId || auth.session.deviceId,
          sessionId: auth.session.sid,
          endpoint: body?.endpoint,
          onesignalSubscriptionId: body?.subscriptionId
        });
        if (body?.subscriptionId) unregisterAdminSubscription(body.subscriptionId);
        recordAuditLog({
          action: 'revoke_admin_device',
          actorEmail: auth.session.email,
          deviceId: body?.deviceId || auth.session.deviceId,
          status: 'success'
        });
        return res.status(200).json({ success: true, revoked });
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }

    // 6. Admin Notification Feeds & Status (Authenticated Admin Only)
    if (subpath === '/notifications/recent') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: false });
      if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error, notifications: [] });
      return res.status(200).json({ success: true, notifications: getRecentNotifications() });
    }

    if (subpath === '/notifications/status') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: false });
      if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
      return res.status(200).json({ success: true, events: getNotificationDeliveryStatusList() });
    }

    // 6.5 Official Instagram Graph API inline media resolver
    if (subpath === '/instagram-media') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      res.setHeader('Cache-Control', 'public, max-age=300');
      const id = String(req.query?.id || '').trim();
      const result = await resolveInstagramMedia(id);
      return res.status(200).json(result);
    }

    // 7. Projects, Packages & Activity cloud bridges for custom domain compatibility
    if (subpath === '/project-categories') {
      if (req.method === 'GET') {
        const supaCats = await getProjectCategoriesFromSupabase();
        const cleanedSupa = sanitizeProjectCategories(supaCats);
        if (cleanedSupa.length > 0) {
          saveProjectCategoriesList(cleanedSupa);
          return res.status(200).json({ success: true, categories: cleanedSupa });
        }
        return res.status(200).json({ success: true, categories: getProjectCategoriesList() });
      }
      if (req.method === 'POST') {
        const auth = verifyAdminRequest(req, { requireCsrf: true });
        if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
        const payload = parseBody(req);
        const rawList = Array.isArray(payload) ? payload : payload?.categories;
        if (!Array.isArray(rawList)) {
          return res.status(400).json({ error: 'Expected categories array.' });
        }
        const saved = saveProjectCategoriesList(rawList);
        const cloudSynced = await syncProjectCategoriesToSupabase(saved);
        return res.status(200).json({ success: true, categories: saved, cloudSynced });
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }

    if (subpath === '/supabase/status') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      const status = await getSupabaseStorageStatus();
      return res.status(200).json(status);
    }

    if (subpath === '/supabase/signed-upload-url') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const body = parseBody(req);
      const filename = String(body?.filename || `upload_${Date.now()}`);
      const folder = String(body?.folder || 'videos');
      const contentType = String(body?.contentType || 'application/octet-stream');
      try {
        const result = await createSignedSupabaseUploadUrl(filename, folder, contentType);
        return res.status(200).json({ success: true, ...result });
      } catch (signedErr: any) {
        return res.status(500).json({ error: signedErr?.message || 'Failed to create signed upload URL' });
      }
    }

    if (subpath === '/projects') {
      if (req.method === 'GET') {
        res.setHeader('Cache-Control', 'no-store');
        const cloud = await getProjectsFromSupabase();
        if (cloud !== null) {
          return res.status(200).json(Array.isArray(cloud) ? cloud : []);
        }
        const local = getProjectsList();
        if (Array.isArray(local) && local.length > 0) {
          return res.status(200).json(local);
        }
        // Supabase failed AND cold /tmp is empty — return 503 so clients keep showing fallback CDN instead of wiping to []
        return res.status(503).json({ error: 'Cloud storage unavailable', cloudSynced: false });
      }
      if (req.method === 'POST') {
        const projects = parseBody(req);
        if (!Array.isArray(projects)) return res.status(400).json({ error: 'Expected array' });
        saveProjectsList(projects);
        const cloudSynced = await syncProjectsToSupabase(projects);
        const status = cloudSynced ? null : await getSupabaseStorageStatus();
        return res.status(200).json({
          success: true,
          count: projects.length,
          cloudSynced,
          error: cloudSynced ? undefined : status?.lastError || 'Supabase sync failed'
        });
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }

    if (subpath === '/packages-v2') {
      if (req.method === 'GET') {
        const cloud = await getPackagesEnvelopeFromSupabase();
        const env = cloud || getPackagesEnvelope();
        if (env && env.packages) await syncPackagesToSupabase(env.packages);
        return res.status(200).json(env);
      }
      if (req.method === 'POST') {
        const payload = parseBody(req);
        if (!Array.isArray(payload?.packages)) return res.status(400).json({ error: 'Expected packages array' });
        const env = { v: 2, rev: Number(payload.rev) || Date.now(), packages: payload.packages };
        savePackagesEnvelope(env);
        await Promise.all([syncPackagesEnvelopeToSupabase(env), syncPackagesToSupabase(env.packages)]);
        return res.status(200).json({ success: true, rev: env.rev, count: env.packages.length });
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }

    if (subpath === '/packages') {
      if (req.method === 'GET') {
        const cloud = await getPackagesFromSupabase();
        return res.status(200).json(cloud || getPackagesList());
      }
      if (req.method === 'POST') {
        const packages = parseBody(req);
        if (!Array.isArray(packages)) return res.status(400).json({ error: 'Expected array' });
        savePackagesList(packages);
        const cloudSynced = await syncPackagesToSupabase(packages);
        return res.status(200).json({ success: true, count: packages.length, cloudSynced });
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }

    if (subpath === '/activity') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: false });
      if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
      return res.status(200).json(getActivityDashboard());
    }

    if (subpath === '/activity/event') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const result = recordActivityEvent(parseBody(req));
      return res.status(200).json(result);
    }

    if (subpath === '/activity/user') {
      if (req.method !== 'DELETE') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: false });
      if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
      const userKey = getQueryParam(req, 'user');
      if (!userKey) return res.status(400).json({ error: 'Missing user parameter' });
      const ok = deleteActivityUser(userKey);
      return res.status(200).json({ success: ok });
    }

    // 8. Credo Tech Strict One-Way Technology-Only Partner Integration
    if (subpath === '/credo-webhook') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
      const ip = getClientIp(req);
      const limit = checkRateLimit(`credo_webhook:${ip}`, 120, 60 * 1000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        return res.status(429).json({ ok: false, error: 'Too many webhook requests.' });
      }
      const rawBody =
        typeof req.rawBody === 'string'
          ? req.rawBody
          : typeof req.body === 'string'
          ? req.body
          : JSON.stringify(parseBody(req));

      const result = await processCredoWebhook({
        rawBody,
        parsedBody: parseBody(req),
        signatureHeader: req.headers?.['x-credo-signature-256'],
        onNewConfirmation: async (conf) => {
          await dispatchAdminNotification({
            eventType: 'credo_technology_booking',
            idempotencyKey: `credo_technology_booking:${conf.confirmationCode}`,
            eventId: conf.confirmationCode,
            bookingId: conf.confirmationCode,
            clientName: conf.client.name,
            email: conf.client.email,
            phone: conf.client.phone,
            company: conf.client.companyOrRole || conf.sourcePlatform,
            packageName: conf.package.packageName,
            service: conf.package.service,
            budgetRange: conf.package.budget,
            packagePrice: conf.package.estimatedValueInr,
            details: `[Credo Tech • ${conf.confirmationCode}] ${conf.package.notes || conf.package.service}${conf.client.location ? ` (${conf.client.location})` : ''}`,
            timestamp: conf.confirmedAt
          }).catch(() => {});
        }
      });
      return res.status(result.status).json(result.body);
    }

    if (subpath === '/admin/credo/confirmations') {
      if (req.method === 'GET') {
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        if (!auth.ok) return res.status(auth.status || 401).json({ error: auth.error });
        await ensureCredoHydrated();
        return res.status(200).json({
          success: true,
          confirmations: getCredoConfirmationsList(),
          config: getSafeCredoIntegrationConfig()
        });
      }
      if (req.method === 'DELETE') {
        const auth = verifyAdminRequest(req, { requireCsrf: true });
        if (!auth.ok || !auth.session) return res.status(auth.status || 401).json({ error: auth.error });
        const body = parseBody(req);
        const code = (getQueryParam(req, 'confirmationCode') || String(body?.confirmationCode || '')).trim();
        const result = await deleteCredoConfirmation(code, auth.session.email);
        return res.status(result.ok ? 200 : 404).json(result);
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }

    if (subpath === '/admin/credo/sync') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: true });
      if (!auth.ok || !auth.session) return res.status(auth.status || 401).json({ error: auth.error });
      const result = await pullMissedCredoConfirmations(auth.session.email);
      return res.status(result.status).json(result);
    }

    if (subpath === '/admin/credo/acknowledge') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: true });
      if (!auth.ok || !auth.session) return res.status(auth.status || 401).json({ error: auth.error });
      const { confirmationCode, status, note } = parseBody(req);
      const result = await acknowledgeCredoConfirmation({
        confirmationCode,
        status,
        note,
        actorEmail: auth.session.email
      });
      return res.status(result.status).json(result);
    }

    if (subpath === '/admin/credo/notes') {
      if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });
      const auth = verifyAdminRequest(req, { requireCsrf: true });
      if (!auth.ok || !auth.session) return res.status(auth.status || 401).json({ error: auth.error });
      const { confirmationCode, internalNotes } = parseBody(req);
      const result = await updateCredoInternalNotes(confirmationCode, internalNotes || '', auth.session.email);
      return res.status(result.ok ? 200 : 400).json(result);
    }

    return res.status(404).json({ error: `API route not found: ${subpath}` });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Internal server error' });
  }
}
