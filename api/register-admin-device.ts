// Vercel serverless function: POST/DELETE /api/register-admin-device
import { recordAuditLog, verifyAdminRequest } from '../server/adminSecurity.js';
import { registerAdminSubscription, unregisterAdminSubscription } from '../server/onesignalService.js';
import { registerAuthorizedAdminDevice, revokeAdminDevice } from '../server/webPushService.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'POST') {
    const auth = verifyAdminRequest(req, { requireCsrf: true });
    if (!auth.ok) {
      recordAuditLog({ action: 'register_admin_device', status: 'denied', detail: auth.error });
      return res.status(auth.status).json({ error: auth.error });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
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

    if (subscriptionId) {
      registerAdminSubscription(subscriptionId);
    }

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
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const revoked = revokeAdminDevice({
      deviceId: body?.deviceId || auth.session.deviceId,
      sessionId: auth.session.sid,
      endpoint: body?.endpoint,
      onesignalSubscriptionId: body?.subscriptionId
    });
    if (body?.subscriptionId) {
      unregisterAdminSubscription(body.subscriptionId);
    }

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
