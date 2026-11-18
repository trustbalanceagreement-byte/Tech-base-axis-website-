// Vercel serverless function: POST /api/verify-payment
import { dispatchAdminNotification } from '../server/notificationOrchestrator.js';
import { handleVerifyRazorpaySignature } from '../server/razorpayHelper.js';
import { processVerifyPayment } from '../server/verifyPayment.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const result = await processVerifyPayment(req.body, {
    sendAdminOneSignalNotification: dispatchAdminNotification,
    handleVerifyRazorpaySignature
  });
  return res.status(result.status).json(result.body);
}
