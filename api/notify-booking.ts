// Vercel serverless function: POST /api/notify-booking (legacy alias)
import { checkRateLimit, getClientIp } from '../server/adminSecurity.js';
import { dispatchAdminNotification } from '../server/notificationOrchestrator.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const ip = getClientIp(req);
  const limit = checkRateLimit(`notify:${ip}`, 30, 60 * 1000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return res.status(429).json({ error: 'Too many requests' });
  }

  try {
    const payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    if (!payload?.clientName && !payload?.email) {
      return res.status(400).json({ error: 'Missing required clientName or email' });
    }
    const result = await dispatchAdminNotification({
      ...payload,
      eventType: payload.eventType || 'inquiry_message'
    });
    return res.status(200).json(result);
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Internal server error' });
  }
}
