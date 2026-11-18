import {
  buildAdminCookieHeader,
  recordAuditLog,
  revokeSessionId,
  verifyAdminRequest
} from '../../server/adminSecurity.js';
import { revokeAdminDevice } from '../../server/webPushService.js';
import { unregisterAdminSubscription } from '../../server/onesignalService.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = verifyAdminRequest(req, { requireCsrf: false });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

  if (auth.ok) {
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
