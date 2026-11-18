import {
  buildAdminCookieHeader,
  checkRateLimit,
  computeCsrfToken,
  createAdminSession,
  getClientIp,
  recordAuditLog,
  verifyAdminCredentials,
  verifyAdminRequest,
  verifyFirebaseAdminIdToken
} from '../../server/adminSecurity.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'GET') {
    const auth = verifyAdminRequest(req, { requireCsrf: false });
    if (!auth.ok) {
      return res.status(auth.status).json({ authenticated: false, error: auth.error });
    }
    return res.status(200).json({
      authenticated: true,
      email: auth.session.email,
      deviceId: auth.session.deviceId,
      csrfToken: computeCsrfToken(auth.session.sid),
      expiresAt: auth.session.exp
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`admin_login:${ip}`, 15, 15 * 60 * 1000);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return res.status(429).json({ error: 'Too many authentication attempts. Try again later.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const { email, password, firebaseIdToken, deviceId } = body;

    let verifiedEmail: string | undefined;
    if (firebaseIdToken) {
      const fb = await verifyFirebaseAdminIdToken(firebaseIdToken);
      if (fb.ok && fb.email) {
        verifiedEmail = fb.email;
      }
    }

    if (!verifiedEmail && email && password) {
      const cred = await verifyAdminCredentials(email, password);
      if (cred.ok && cred.email) {
        verifiedEmail = cred.email;
      } else {
        recordAuditLog({
          action: 'admin_login',
          actorEmail: String(email || '').toLowerCase(),
          status: 'denied',
          detail: cred.error
        });
        return res.status(401).json({ error: cred.error || 'Invalid administrator credentials.' });
      }
    }

    if (!verifiedEmail) {
      return res.status(401).json({ error: 'Valid administrator credentials or Firebase token required.' });
    }

    const { token, csrfToken, session } = createAdminSession(verifiedEmail, deviceId);
    res.setHeader('Set-Cookie', buildAdminCookieHeader(token, req, false));

    recordAuditLog({
      action: 'admin_login',
      actorEmail: session.email,
      deviceId: session.deviceId,
      status: 'success'
    });

    return res.status(200).json({
      authenticated: true,
      email: session.email,
      deviceId: session.deviceId,
      csrfToken,
      sessionToken: token,
      expiresAt: session.exp
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Admin session error' });
  }
}
