import { verifyAdminRequest } from '../../server/adminSecurity.js';
import { getNotificationDeliveryStatusList } from '../../server/notificationOrchestrator.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = verifyAdminRequest(req, { requireCsrf: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  return res.status(200).json({ success: true, events: getNotificationDeliveryStatusList() });
}
