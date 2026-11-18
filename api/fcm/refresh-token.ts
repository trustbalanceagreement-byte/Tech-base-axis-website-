// Vercel serverless function: POST /api/fcm/refresh-token
import { verifyAdminBearerToken, refreshAdminFcmToken } from '../../server/fcmService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const admin = await verifyAdminBearerToken(req.headers.authorization);
    const { deviceId, token } = req.body || {};
    const result = await refreshAdminFcmToken({ admin, deviceId, token });
    return res.status(result.status).json(result);
  } catch (err: any) {
    return res.status(err?.status || 401).json({ success: false, error: err?.message || 'Unauthorized' });
  }
}
