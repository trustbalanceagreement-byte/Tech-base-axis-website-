import { verifyAdminRequest } from '../../server/adminSecurity.js';
import { getRecentNotifications } from '../../server/onesignalService.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error, notifications: [] });
  }

  try {
    const list = getRecentNotifications();
    return res.status(200).json({ success: true, notifications: list });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to get notifications', notifications: [] });
  }
}
