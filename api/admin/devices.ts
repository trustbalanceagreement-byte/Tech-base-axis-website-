import { verifyAdminRequest, recordAuditLog } from '../../server/adminSecurity.js';
import { listAdminDevicesSanitized, revokeAdminDevice } from '../../server/webPushService.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'GET') {
    const auth = verifyAdminRequest(req, { requireCsrf: false });
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    return res.status(200).json({ success: true, devices: listAdminDevicesSanitized() });
  }

  if (req.method === 'DELETE') {
    const auth = verifyAdminRequest(req, { requireCsrf: true });
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const deviceId = String(req.query?.deviceId || body?.deviceId || '').trim();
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
