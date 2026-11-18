// Vercel serverless function: GET /api/fcm/logs
import { verifyAdminBearerToken, getAdminFcmLogs } from '../../server/fcmService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    await verifyAdminBearerToken(req.headers.authorization);
    const logs = await getAdminFcmLogs();
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, logs });
  } catch (err: any) {
    return res.status(err?.status || 401).json({ success: false, error: err?.message || 'Unauthorized', logs: [] });
  }
}
