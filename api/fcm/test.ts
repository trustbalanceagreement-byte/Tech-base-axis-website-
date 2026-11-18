// Vercel serverless function: POST /api/fcm/test
import { verifyAdminBearerToken, sendAdminFcmNotification } from '../../server/fcmService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const admin = await verifyAdminBearerToken(req.headers.authorization);
    const result = await sendAdminFcmNotification({
      eventType: 'contact_enquiry',
      clientName: 'TEST ALERT',
      email: admin.email,
      subject: 'Test notification from Admin panel',
      message: 'Firebase Cloud Messaging is active on this authorized Admin device.',
      idempotencyKey: `test:${Date.now()}`,
      skipRecord: true
    });
    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(err?.status || 401).json({ success: false, error: err?.message || 'Unauthorized' });
  }
}
