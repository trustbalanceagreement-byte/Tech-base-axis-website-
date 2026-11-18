// Vercel serverless function: GET /api/notification-status (Safe booleans only, never exposes secrets)
import { getSafeNotificationHealth } from '../server/notificationOrchestrator.js';

export default function handler(_req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ...getSafeNotificationHealth(),
    host: 'vercel'
  });
}
