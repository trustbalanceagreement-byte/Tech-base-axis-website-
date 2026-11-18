// Vercel serverless function: POST /api/notify-admin
import { checkRateLimit, getClientIp } from '../server/adminSecurity.js';
import { dispatchAdminNotification } from '../server/notificationOrchestrator.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const ip = getClientIp(req);
  const limit = checkRateLimit(`notify:${ip}`, 30, 60 * 1000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return res.status(429).json({ error: 'Too many notification requests. Please wait.' });
  }

  try {
    const eventData = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    if (!eventData || typeof eventData !== 'object') {
      return res.status(400).json({ error: 'Missing notification payload' });
    }
    const result = await dispatchAdminNotification(eventData);
    return res.status(200).json(result);
  } catch (error: any) {
    const isValidation = /Unsupported|requires|must be/i.test(error?.message || '');
    return res.status(isValidation ? 400 : 500).json({ error: error?.message || 'Internal server error' });
  }
}
