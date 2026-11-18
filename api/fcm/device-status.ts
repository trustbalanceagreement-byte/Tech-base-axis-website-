// Vercel serverless function: GET /api/fcm/device-status
import { verifyAdminBearerToken, getAdminFcmDeviceStatus } from '../../server/fcmService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const admin = await verifyAdminBearerToken(req.headers.authorization);
    const deviceId = typeof req.query?.deviceId === 'string' ? req.query.deviceId : undefined;
    const status = await getAdminFcmDeviceStatus({ admin, deviceId });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(status);
  } catch (err: any) {
    return res.status(err?.status || 401).json({ error: err?.message || 'Unauthorized' });
  }
}
