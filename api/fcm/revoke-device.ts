// Vercel serverless function: POST /api/fcm/revoke-device
import { verifyAdminBearerToken, revokeAdminFcmDevice } from '../../server/fcmService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const admin = await verifyAdminBearerToken(req.headers.authorization);
    const { deviceId, revokeAll } = req.body || {};
    const result = await revokeAdminFcmDevice({ admin, deviceId, revokeAll: Boolean(revokeAll) });
    return res.status(result.status).json(result);
  } catch (err: any) {
    return res.status(err?.status || 401).json({ success: false, error: err?.message || 'Unauthorized' });
  }
}
