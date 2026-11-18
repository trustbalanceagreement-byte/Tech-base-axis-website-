import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { defineConfig, Plugin } from 'vite';
import dotenv from 'dotenv';
dotenv.config();

import { 
  registerAdminSubscription,
  unregisterAdminSubscription,
  getRecentNotifications,
  AdminNotificationEvent 
} from './server/onesignalService';
import {
  dispatchAdminNotification,
  getNotificationDeliveryStatusList,
  getSafeNotificationHealth
} from './server/notificationOrchestrator';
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
} from './server/adminSecurity';
import {
  getVapidPublicKey,
  listAdminDevicesSanitized,
  registerAuthorizedAdminDevice,
  revokeAdminDevice
} from './server/webPushService';
import { processVerifyPayment } from './server/verifyPayment';
import {
  getActivityDashboard,
  recordActivityEvent,
  deleteActivityUser,
  getProjectsList,
  saveProjectsList,
  getPackagesList,
  savePackagesList,
  getPackagesEnvelope,
  savePackagesEnvelope,
  isPackagesEnvelope,
  handleUpload
} from './server/activityHelper';
import {
  handleCreateRazorpayOrder,
  handleVerifyRazorpaySignature
} from './server/razorpayHelper';
import { 
  handleSupabaseUploadStream,
  syncProjectsToSupabase,
  getProjectsFromSupabase,
  syncPackagesToSupabase,
  getPackagesFromSupabase,
  syncPackagesEnvelopeToSupabase,
  getPackagesEnvelopeFromSupabase
} from './server/supabaseHelper';
import {
  getInquiriesList,
  saveInquiry,
  updateInquiry,
  deleteInquiry
} from './server/inquiryHelper';

function readJsonBody(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: any) => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function onesignalDevApiPlugin(): Plugin {
  return {
    name: 'onesignal-dev-api',
    configureServer(server) {
      // User Activity & Real-time Presence Dashboard
      server.middlewares.use('/api/activity/event', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            const result = recordActivityEvent(payload);
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify(result));
          } catch (err: any) {
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 400;
            res.end(JSON.stringify({ error: err?.message || 'Failed to record event' }));
          }
        });
      });

      server.middlewares.use('/api/activity/user', (req, res) => {
        if (req.method === 'DELETE' || req.method === 'POST') {
          let body = '';
          req.on('data', chunk => { body += chunk; });
          req.on('end', () => {
            try {
              const url = new URL(req.url || '', 'http://localhost');
              const qUser = url.searchParams.get('user');
              let parsedBody: any = {};
              try { parsedBody = JSON.parse(body); } catch (_) {}
              const userKey = qUser || parsedBody.user || parsedBody.email || parsedBody.userId;
              if (userKey) {
                deleteActivityUser(userKey);
              }
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true }));
            } catch (err: any) {
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err?.message || 'Failed to delete user' }));
            }
          });
          return;
        }
        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });

      server.middlewares.use('/api/activity', (req, res) => {
        if (req.method === 'GET' || req.method === 'HEAD') {
          try {
            const data = getActivityDashboard();
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify(data));
          } catch (err: any) {
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 500;
            res.end(JSON.stringify({ error: err?.message || 'Server error' }));
          }
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });

      // Client Inquiries Sync (Appointments, Quotes, Enquiries, Package Bookings)
      server.middlewares.use('/api/inquiries', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');

        if (req.method === 'GET') {
          try {
            const urlObj = new URL(req.url || '', 'http://localhost');
            const planEmail = urlObj.searchParams.get('plans')?.trim().toLowerCase();
            if (!planEmail) {
              const auth = verifyAdminRequest(req, { requireCsrf: false });
              if (!auth.ok) {
                res.statusCode = auth.status;
                res.end(JSON.stringify({ error: auth.error, inquiries: [], plans: [] }));
                return;
              }
            }

            const list = getInquiriesList();
            const mappedPlans = list
              .filter((i: any) => i.planCategory || i.planDecision)
              .filter((i: any) => !planEmail || String(i.email || '').trim().toLowerCase() === planEmail)
              .map((i: any) => ({
                id: i.id,
                clientName: i.clientName,
                email: i.email,
                phone: i.phone,
                selectedPackage: i.selectedPackage,
                projectType: i.projectType,
                planCategory: i.planCategory,
                planTerm: i.planTerm,
                planDecision: i.planDecision,
                planStartAt: i.planStartAt,
                planEndAt: i.planEndAt,
                totalPrice: i.totalPrice,
                status: i.status
              }));

            res.statusCode = 200;
            if (planEmail) {
              res.end(JSON.stringify({ success: true, plans: mappedPlans }));
              return;
            }
            res.end(JSON.stringify({ success: true, inquiries: list, plans: mappedPlans }));
          } catch (err: any) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: err?.message || 'Failed to get inquiries', inquiries: [], plans: [] }));
          }
          return;
        }

        if (req.method === 'POST') {
          readJsonBody(req)
            .then((payload) => {
              const result = saveInquiry(payload);
              res.statusCode = 200;
              res.end(JSON.stringify(result));
            })
            .catch((err: any) => {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: err?.message || 'Invalid inquiry payload' }));
            });
          return;
        }

        if (req.method === 'PUT') {
          const auth = verifyAdminRequest(req, { requireCsrf: false });
          if (!auth.ok) {
            res.statusCode = auth.status;
            res.end(JSON.stringify({ error: auth.error }));
            return;
          }
          readJsonBody(req)
            .then((parsed) => {
              const id = parsed.id;
              if (!id) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing inquiry ID' }));
                return;
              }
              const result = updateInquiry(id, parsed.patch || parsed);
              res.statusCode = 200;
              res.end(JSON.stringify(result));
            })
            .catch((err: any) => {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: err?.message || 'Failed to update inquiry' }));
            });
          return;
        }

        if (req.method === 'DELETE') {
          const auth = verifyAdminRequest(req, { requireCsrf: false });
          if (!auth.ok) {
            res.statusCode = auth.status;
            res.end(JSON.stringify({ error: auth.error }));
            return;
          }
          readJsonBody(req)
            .then((parsedBody) => {
              const url = new URL(req.url || '', 'http://localhost');
              const id = url.searchParams.get('id') || parsedBody.id;
              if (!id) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing inquiry ID' }));
                return;
              }
              const result = deleteInquiry(id);
              res.statusCode = 200;
              res.end(JSON.stringify(result));
            })
            .catch((err: any) => {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: err?.message || 'Failed to delete inquiry' }));
            });
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });

      // Public and Admin Projects Sync
      server.middlewares.use('/api/projects', async (req, res) => {
        if (req.method === 'GET') {
          try {
            const list = getProjectsList();
            if (Array.isArray(list) && list.length > 0) {
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify(list));
              return;
            }

            // Fallback to Supabase cloud storage bucket
            const supaList = await getProjectsFromSupabase();
            if (Array.isArray(supaList) && supaList.length > 0) {
              saveProjectsList(supaList);
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify(supaList));
              return;
            }

            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify([]));
          } catch (err: any) {
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 500;
            res.end(JSON.stringify([]));
          }
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const projects = JSON.parse(body || '[]');
              saveProjectsList(projects);
              syncProjectsToSupabase(projects).catch(() => {});
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, count: projects.length }));
            } catch (err: any) {
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 400;
              res.end(JSON.stringify({ error: err?.message || 'Invalid projects format' }));
            }
          });
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });

      // Packages v2: newest envelope { v, rev, packages } (own file, never touched by older site versions)
      server.middlewares.use('/api/packages-v2', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        if (req.method === 'GET') {
          try {
            const local = getPackagesEnvelope();
            const supa = await getPackagesEnvelopeFromSupabase();
            const best = local && supa ? (supa.rev > local.rev ? supa : local) : (local || supa || null);
            res.statusCode = 200;
            res.end(JSON.stringify(best));
          } catch (_) {
            res.statusCode = 200;
            res.end('null');
          }
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const env = JSON.parse(body || '{}');
              if (!isPackagesEnvelope(env)) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Expected { v: 2, rev: number, packages: [] }' }));
                return;
              }
              savePackagesEnvelope(env);
              syncPackagesEnvelopeToSupabase(env).catch(() => {});
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, rev: env.rev, count: env.packages.length }));
            } catch (err: any) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: err?.message || 'Invalid packages payload' }));
            }
          });
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });

      // Public and Admin Packages Sync
      server.middlewares.use('/api/packages', async (req, res) => {
        if (req.method === 'GET') {
          try {
            const list = getPackagesList();
            if (Array.isArray(list) && list.length > 0) {
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify(list));
              return;
            }

            // Fallback to Supabase cloud storage bucket
            const supaList = await getPackagesFromSupabase();
            if (Array.isArray(supaList) && supaList.length > 0) {
              savePackagesList(supaList);
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify(supaList));
              return;
            }

            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify([]));
          } catch (err: any) {
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 500;
            res.end(JSON.stringify([]));
          }
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const packages = JSON.parse(body || '[]');
              savePackagesList(packages);
              syncPackagesToSupabase(packages).catch(() => {});
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, count: packages.length }));
            } catch (err: any) {
              res.setHeader('Content-Type', 'application/json');
              res.statusCode = 400;
              res.end(JSON.stringify({ error: err?.message || 'Invalid packages format' }));
            }
          });
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });

      // Static media delivery for uploaded images and videos
      server.middlewares.use('/uploads', (req, res, next) => {
        const reqPath = req.url ? req.url.split('?')[0].replace(/^\//, '') : '';
        const filePath = path.join(process.cwd(), 'uploads', reqPath);
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          const ext = path.extname(filePath).toLowerCase();
          const mimeTypes: Record<string, string> = {
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp',
            '.gif': 'image/gif',
            '.svg': 'image/svg+xml',
            '.mp4': 'video/mp4',
            '.webm': 'video/webm',
            '.ogg': 'video/ogg'
          };
          res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
          fs.createReadStream(filePath).pipe(res);
          return;
        }
        next();
      });

      // Direct raw binary media upload endpoint (ultra-fast stream, zero memory overhead)
      const handleRawStreamUpload = (req: any, res: any) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        const urlObj = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
        const rawFilename = urlObj.searchParams.get('filename') || (req.headers['x-filename'] as string) || `upload_${Date.now()}`;
        const rawFolder = urlObj.searchParams.get('folder') || (req.headers['x-folder'] as string) || 'media';
        const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
        const safeFolder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '');

        const uploadsBase = path.join(process.cwd(), 'uploads', safeFolder);
        if (!fs.existsSync(uploadsBase)) {
          fs.mkdirSync(uploadsBase, { recursive: true });
        }
        const targetPath = path.join(uploadsBase, safeFilename);
        const writeStream = fs.createWriteStream(targetPath);

        req.pipe(writeStream);

        writeStream.on('finish', () => {
          const publicUrl = `/uploads/${safeFolder}/${safeFilename}`;
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, url: publicUrl, filename: safeFilename }));
        });

        writeStream.on('error', (err: any) => {
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || 'Failed to write raw stream' }));
        });
      };

      // Supabase Storage upload endpoint (guaranteed bucket persistence + public CDN URL)
      server.middlewares.use('/api/supabase/upload', handleSupabaseUploadStream);

      server.middlewares.use('/api/upload-raw', handleRawStreamUpload);
      server.middlewares.use('/api/upload/raw', handleRawStreamUpload);

      // Direct media upload endpoint (instant, reliable, no external bucket blocking)
      server.middlewares.use('/api/upload', (req, res, next) => {
        // If request is intended for raw upload or other sub-routes, bypass to next
        if (req.url && (req.url === '/raw' || req.url.startsWith('/raw?') || (req.url !== '/' && !req.url.startsWith('/?')))) {
          if (typeof next === 'function') return next();
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            const result = handleUpload(payload);
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify(result));
          } catch (err: any) {
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 400;
            res.end(JSON.stringify({ error: err?.message || 'Failed to process media upload' }));
          }
        });
      });
      // Health & Safe Diagnostic status
      server.middlewares.use('/api/health', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.statusCode = 200;
        res.end(JSON.stringify({ status: 'ok', ...getSafeNotificationHealth() }));
      });

      server.middlewares.use('/api/notification-status', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.statusCode = 200;
        res.end(JSON.stringify(getSafeNotificationHealth()));
      });

      // Admin Session Authentication & CSRF Token Endpoints
      server.middlewares.use('/api/admin/session', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');

        if (req.method === 'GET') {
          const auth = verifyAdminRequest(req, { requireCsrf: false });
          if (!auth.ok) {
            res.statusCode = auth.status;
            res.end(JSON.stringify({ authenticated: false, error: auth.error }));
            return;
          }
          res.statusCode = 200;
          res.end(JSON.stringify({
            authenticated: true,
            email: auth.session.email,
            deviceId: auth.session.deviceId,
            csrfToken: computeCsrfToken(auth.session.sid),
            expiresAt: auth.session.exp
          }));
          return;
        }

        if (req.method === 'POST') {
          const ip = getClientIp(req);
          const limit = checkRateLimit(`admin_login:${ip}`, 15, 15 * 60 * 1000);
          if (!limit.allowed) {
            res.setHeader('Retry-After', String(limit.retryAfterSec));
            res.statusCode = 429;
            res.end(JSON.stringify({ error: 'Too many authentication attempts. Try again later.' }));
            return;
          }

          try {
            const body = await readJsonBody(req);
            const { email, password, firebaseIdToken, deviceId } = body || {};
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
                res.statusCode = 401;
                res.end(JSON.stringify({ error: cred.error || 'Invalid administrator credentials.' }));
                return;
              }
            }

            if (!verifiedEmail) {
              res.statusCode = 401;
              res.end(JSON.stringify({ error: 'Valid administrator credentials or Firebase token required.' }));
              return;
            }

            const { token, csrfToken, session } = createAdminSession(verifiedEmail, deviceId);
            res.setHeader('Set-Cookie', buildAdminCookieHeader(token, req, false));

            recordAuditLog({
              action: 'admin_login',
              actorEmail: session.email,
              deviceId: session.deviceId,
              status: 'success'
            });

            res.statusCode = 200;
            res.end(JSON.stringify({
              authenticated: true,
              email: session.email,
              deviceId: session.deviceId,
              csrfToken,
              sessionToken: token,
              expiresAt: session.exp
            }));
          } catch (err: any) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: err?.message || 'Admin session error' }));
          }
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });

      server.middlewares.use('/api/admin/logout', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        const body = await readJsonBody(req).catch(() => ({}));
        const { deviceId, endpoint, onesignalSubscriptionId } = body || {};
        if (auth.ok) {
          revokeSessionId(auth.session.sid, auth.session.exp);
          revokeAdminDevice({
            sessionId: auth.session.sid,
            deviceId: deviceId || auth.session.deviceId,
            endpoint,
            onesignalSubscriptionId
          });
          if (onesignalSubscriptionId) unregisterAdminSubscription(onesignalSubscriptionId);
          recordAuditLog({
            action: 'admin_logout',
            actorEmail: auth.session.email,
            deviceId: deviceId || auth.session.deviceId,
            status: 'success'
          });
        }
        res.setHeader('Set-Cookie', buildAdminCookieHeader('', req, true));
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, loggedOut: true }));
      });

      server.middlewares.use('/api/admin/vapid-public-key', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        if (!auth.ok) {
          res.statusCode = auth.status;
          res.end(JSON.stringify({ error: auth.error }));
          return;
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ publicKey: getVapidPublicKey() }));
      });

      server.middlewares.use('/api/admin/devices', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');

        if (req.method === 'GET') {
          const auth = verifyAdminRequest(req, { requireCsrf: false });
          if (!auth.ok) {
            res.statusCode = auth.status;
            res.end(JSON.stringify({ error: auth.error }));
            return;
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, devices: listAdminDevicesSanitized() }));
          return;
        }

        if (req.method === 'DELETE') {
          const auth = verifyAdminRequest(req, { requireCsrf: true });
          if (!auth.ok) {
            res.statusCode = auth.status;
            res.end(JSON.stringify({ error: auth.error }));
            return;
          }
          const url = new URL(req.url || '', 'http://localhost');
          const body = await readJsonBody(req).catch(() => ({}));
          const deviceId = String(url.searchParams.get('deviceId') || body?.deviceId || '').trim();
          if (!deviceId) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing deviceId' }));
            return;
          }
          const revoked = revokeAdminDevice({ deviceId });
          recordAuditLog({
            action: 'admin_device_removed',
            actorEmail: auth.session.email,
            deviceId,
            status: 'success'
          });
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, revoked }));
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });

      server.middlewares.use('/api/admin/test-notification', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        const auth = verifyAdminRequest(req, { requireCsrf: true });
        if (!auth.ok) {
          res.statusCode = auth.status;
          res.end(JSON.stringify({ error: auth.error }));
          return;
        }
        try {
          const body = await readJsonBody(req).catch(() => ({}));
          const result = await dispatchAdminNotification({
            eventType: body?.eventType || 'contact_enquiry',
            clientName: body?.clientName || 'TEST ALERT',
            email: body?.email || auth.session.email,
            subject: body?.subject || 'Test notification from Admin panel',
            message: body?.message || 'Verified secure admin notification test across Telegram and authorized admin devices.',
            idempotencyKey: `test:${Date.now()}`,
            timestamp: new Date().toISOString()
          });
          res.statusCode = 200;
          res.end(JSON.stringify(result));
        } catch (err: any) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || 'Test alert error' }));
        }
      });

      // Recent notifications endpoint for admin real-time alerts (Admin-authenticated ONLY)
      server.middlewares.use('/api/notifications/recent', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        if (!auth.ok) {
          res.statusCode = auth.status;
          res.end(JSON.stringify({ error: auth.error, notifications: [] }));
          return;
        }
        try {
          const list = getRecentNotifications();
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, notifications: list }));
        } catch (err: any) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || 'Failed to get notifications', notifications: [] }));
        }
      });

      // Delivery ledger status endpoint (Admin-authenticated ONLY)
      server.middlewares.use('/api/notifications/status', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        const auth = verifyAdminRequest(req, { requireCsrf: false });
        if (!auth.ok) {
          res.statusCode = auth.status;
          res.end(JSON.stringify({ error: auth.error }));
          return;
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, events: getNotificationDeliveryStatusList() }));
      });

      // Legacy booking endpoint routed through orchestrator
      server.middlewares.use('/api/notify-booking', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        const ip = getClientIp(req);
        const limit = checkRateLimit(`notify:${ip}`, 30, 60 * 1000);
        if (!limit.allowed) {
          res.setHeader('Retry-After', String(limit.retryAfterSec));
          res.statusCode = 429;
          res.end(JSON.stringify({ error: 'Too many requests' }));
          return;
        }

        try {
          const payload: AdminNotificationEvent = await readJsonBody(req);
          if (!payload?.clientName && !payload?.email) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing required clientName or email' }));
            return;
          }
          const result = await dispatchAdminNotification({
            ...payload,
            eventType: payload.eventType || 'inquiry_message'
          });
          res.statusCode = 200;
          res.end(JSON.stringify(result));
        } catch (err: any) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || 'Server error' }));
        }
      });

      // Central notify-admin endpoint for all supported events
      server.middlewares.use('/api/notify-admin', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        const ip = getClientIp(req);
        const limit = checkRateLimit(`notify:${ip}`, 30, 60 * 1000);
        if (!limit.allowed) {
          res.setHeader('Retry-After', String(limit.retryAfterSec));
          res.statusCode = 429;
          res.end(JSON.stringify({ error: 'Too many notification requests. Please wait.' }));
          return;
        }

        try {
          const eventData = await readJsonBody(req);
          const result = await dispatchAdminNotification(eventData);
          res.statusCode = 200;
          res.end(JSON.stringify(result));
        } catch (err: any) {
          const isValidation = /Unsupported|requires|must be/i.test(err?.message || '');
          res.statusCode = isValidation ? 400 : 500;
          res.end(JSON.stringify({ error: err?.message || 'Server error' }));
        }
      });

      // Admin device registration & revocation endpoint (Admin-authenticated + CSRF-protected)
      server.middlewares.use('/api/register-admin-device', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        const auth = verifyAdminRequest(req, { requireCsrf: true });
        if (!auth.ok) {
          recordAuditLog({ action: 'register_admin_device', status: 'denied', detail: auth.error });
          res.statusCode = auth.status;
          res.end(JSON.stringify({ error: auth.error }));
          return;
        }

        try {
          const body = await readJsonBody(req);
          if (req.method === 'DELETE') {
            const { subscriptionId, endpoint, deviceId } = body || {};
            const revoked = revokeAdminDevice({
              deviceId: deviceId || auth.session.deviceId,
              sessionId: auth.session.sid,
              endpoint,
              onesignalSubscriptionId: subscriptionId
            });
            if (subscriptionId) unregisterAdminSubscription(subscriptionId);
            recordAuditLog({
              action: 'revoke_admin_device',
              actorEmail: auth.session.email,
              deviceId: deviceId || auth.session.deviceId,
              status: 'success'
            });
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true, revoked }));
            return;
          }

          if (req.method === 'POST') {
            const { subscriptionId, pushSubscription, deviceId } = body || {};
            if (!subscriptionId && !pushSubscription?.endpoint) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'Missing pushSubscription or subscriptionId' }));
              return;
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
            res.statusCode = 200;
            res.end(JSON.stringify({
              success: true,
              deviceId: device.deviceId,
              approved: device.approved,
              active: device.active
            }));
            return;
          }

          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
        } catch (err: any) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || 'Failed to manage admin device' }));
        }
      });

      // STEP 1: Backend Create Order (Razorpay Standard Checkout)
      server.middlewares.use('/api/create-order', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', async () => {
          try {
            const params = JSON.parse(body || '{}');
            const result = await handleCreateRazorpayOrder(params);
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = result.statusCode;
            if (result.success && result.data) {
              res.end(JSON.stringify(result.data));
            } else {
              res.end(JSON.stringify({ error: result.error || 'Failed to create order' }));
            }
          } catch (err: any) {
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 500;
            res.end(JSON.stringify({ error: err?.message || 'Internal server error while creating order' }));
          }
        });
      });

      // STEP 3: Backend Verify Payment Signature (Razorpay & Webhooks)
      server.middlewares.use('/api/verify-payment', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        try {
          const payload = await readJsonBody(req);
          const result = await processVerifyPayment(payload, {
            sendAdminOneSignalNotification: dispatchAdminNotification,
            handleVerifyRazorpaySignature
          });
          res.statusCode = result.status;
          res.end(JSON.stringify(result.body));
        } catch (err: any) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || 'Server error during payment verification' }));
        }
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), onesignalDevApiPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      strictPort: true,
      allowedHosts: true as const,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
