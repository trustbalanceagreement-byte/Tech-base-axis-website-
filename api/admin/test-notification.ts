import { verifyAdminRequest } from '../../server/adminSecurity.js';
import { dispatchAdminNotification } from '../../server/notificationOrchestrator.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = verifyAdminRequest(req, { requireCsrf: true });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const result = await dispatchAdminNotification({
      eventType: body?.eventType || 'contact_enquiry',
      clientName: body?.clientName || 'TEST ALERT',
      email: body?.email || auth.session.email,
      subject: body?.subject || 'Test notification from Admin panel',
      message: body?.message || 'Verified secure admin notification test across Telegram and authorized admin devices.',
      idempotencyKey: `test:${Date.now()}`,
      timestamp: new Date().toISOString()
    });
    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Test alert error' });
  }
}
