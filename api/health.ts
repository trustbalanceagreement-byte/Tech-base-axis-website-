import { getSafeNotificationHealth } from '../server/notificationOrchestrator.js';

// Vercel serverless function: GET /api/health
export default function handler(_req: any, res: any) {
  res.status(200).json({
    status: 'ok',
    ...getSafeNotificationHealth()
  });
}
