import crypto from 'node:crypto';
import {
  checkRateLimit,
  getClientIp,
  signScopedToken,
  verifyScopedToken
} from './adminSecurity.js';

// Known AI-generated demo seeds and internal test records that must NEVER appear or be re-saved
export const DUMMY_INQUIRY_IDS = new Set([
  'inq-101',
  'inq-102',
  'inq-103',
  'appt-test-777',
  'appt-live-999',
  'inq-1793961042347-vw6a',
  'inq-1793961042344-vgyz'
]);

const DUMMY_EMAIL_EXACT = new Set([
  'test@techbaseaxis.com',
  'david@sterlingventures.io',
  'elena@vanguardhealth.ai',
  'marcus@velocitylabs.co',
  'test@example.com',
  'demo@example.com',
  'bot@example.com',
  'user@example.com'
]);

const DUMMY_EMAIL_DOMAINS = new Set([
  'sterlingventures.io',
  'vanguardhealth.ai',
  'velocitylabs.co',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'invalid.com'
]);

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'sharklasers.com',
  'grr.la',
  '10minutemail.com',
  '10minutemail.net',
  'yopmail.com',
  'yopmail.fr',
  'trashmail.com',
  'trashmail.net',
  'dispostable.com',
  'fakeinbox.com',
  'throwawaymail.com',
  'getnada.com',
  'maildrop.cc',
  'mohmal.com',
  'emailondeck.com',
  'burnermail.io',
  'mintemail.com',
  'mailnesia.com',
  'mytemp.email',
  'tmpmail.org',
  'tmpmail.net',
  'mailcatch.com',
  'inboxkitten.com',
  'spamgourmet.com',
  'tempail.com',
  'fakemail.net',
  'harakirimail.com',
  'generator.email',
  'moakt.com',
  'crazymailing.com',
  'nada.ltd',
  'dropmail.me',
  'tmail.ws'
]);

const BOT_NAME_EXACT = new Set([
  'test',
  'testing',
  'test user',
  'test client',
  'demo',
  'demo user',
  'dummy',
  'sample',
  'bot',
  'spam',
  'admin',
  'administrator',
  'asdf',
  'asdfg',
  'qwerty',
  'abc',
  'xyz',
  'null',
  'undefined',
  'none',
  'n/a',
  'na',
  'bikram test client'
]);

const BOT_FIELD_KEYS = [
  '_hp',
  'website_url',
  'fax_number',
  '_formStartedAt',
  '_challengeToken',
  '_challengeAnswer',
  '_notifyProof'
];

const CHALLENGE_PURPOSE = 'tba_human_challenge_v1';
const NOTIFY_PROOF_PURPOSE = 'tba_notify_proof_v1';
const MIN_HUMAN_FILL_MS = 2000;
const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000;

export function stripBotGuardFields<T extends Record<string, any>>(payload: T): T {
  const copy: Record<string, any> = { ...payload };
  for (const key of BOT_FIELD_KEYS) {
    delete copy[key];
  }
  return copy as T;
}

export function isKnownDummyOrTestInquiry(inq: any): boolean {
  if (!inq || typeof inq !== 'object') return false;
  const id = String(inq.id || '').trim().toLowerCase();
  if (id && DUMMY_INQUIRY_IDS.has(id)) return true;

  const email = String(inq.email || inq.clientEmail || '').trim().toLowerCase();
  if (email && DUMMY_EMAIL_EXACT.has(email)) return true;
  if (email.includes('@')) {
    const domain = email.split('@')[1]?.trim();
    if (domain && DUMMY_EMAIL_DOMAINS.has(domain)) return true;
  }

  const name = String(inq.clientName || '').trim().toLowerCase();
  if (name === 'bikram test client') return true;
  if (name === 'david sterling' && email.includes('sterling')) return true;
  if (name === 'elena rostova' && email.includes('vanguard')) return true;
  if (name === 'marcus chen' && email.includes('velocity')) return true;

  return false;
}

export function issueHumanChallenge(): { challengeToken: string; question: string; expiresInSec: number } {
  const a = 2 + crypto.randomInt(0, 10);
  const b = 1 + crypto.randomInt(0, 9);
  const answer = a + b;
  const challengeToken = signScopedToken(
    CHALLENGE_PURPOSE,
    { ans: answer, n: crypto.randomBytes(6).toString('hex') },
    20 * 60 * 1000
  );
  return {
    challengeToken,
    question: `${a} + ${b}`,
    expiresInSec: 1200
  };
}

export function verifyHumanChallenge(token?: string | null, rawAnswer?: unknown): boolean {
  if (!token || rawAnswer === undefined || rawAnswer === null || String(rawAnswer).trim() === '') {
    return false;
  }
  const decoded = verifyScopedToken<{ ans: number; n: string }>(CHALLENGE_PURPOSE, token);
  if (!decoded || typeof decoded.ans !== 'number') return false;
  const cleaned = String(rawAnswer).trim();
  if (!/^-?\d{1,3}$/.test(cleaned)) return false;
  return Number(cleaned) === decoded.ans;
}

export function issueNotifyProofToken(inquiryId: string, eventType: string): string {
  return signScopedToken(
    NOTIFY_PROOF_PURPOSE,
    { id: String(inquiryId || '').slice(0, 120), ev: String(eventType || '').slice(0, 60) },
    5 * 60 * 1000
  );
}

export function verifyNotifyProofToken(token?: string | null, inquiryId?: string | null): boolean {
  if (!token) return false;
  const decoded = verifyScopedToken<{ id: string; ev: string }>(NOTIFY_PROOF_PURPOSE, token);
  if (!decoded || !decoded.id) return false;
  if (inquiryId && decoded.id !== String(inquiryId).slice(0, 120)) return false;
  return true;
}

function isDisposableOrDummyEmail(email: string): { blocked: boolean; reason?: string } {
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(clean) || clean.length > 160) {
    return { blocked: true, reason: 'Please enter a valid email address.' };
  }
  if (DUMMY_EMAIL_EXACT.has(clean)) {
    return { blocked: true, reason: 'Demo or test email addresses are not allowed.' };
  }
  const [local, domain] = clean.split('@');
  if (!local || !domain) {
    return { blocked: true, reason: 'Please enter a valid email address.' };
  }
  if (DUMMY_EMAIL_DOMAINS.has(domain)) {
    return { blocked: true, reason: 'Please use your real email address.' };
  }
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return { blocked: true, reason: 'Temporary or disposable email addresses are not accepted.' };
  }
  if (/^(test|testing|fake|spam|bot|noreply|no-reply|dummy)\d*$/i.test(local)) {
    return { blocked: true, reason: 'Please use your real personal or work email address.' };
  }
  return { blocked: false };
}

function isSpammyText(text: string): boolean {
  if (!text) return false;
  const urlMatches = text.match(/https?:\/\/|www\./gi);
  if (urlMatches && urlMatches.length > 2) return true;
  if (/(.)\1{10,}/.test(text)) return true;
  if (/\b(viagra|casino|crypto airdrop|telegram pump|seo backlinks|buy followers|loan approved|porn|xxx|whatsapp hacker)\b/i.test(text)) {
    return true;
  }
  return false;
}

function isInvalidHumanName(name: string): boolean {
  const clean = name.trim();
  if (clean.length < 2 || clean.length > 80) return true;
  if (BOT_NAME_EXACT.has(clean.toLowerCase())) return true;
  if (/https?:\/\/|www\./i.test(clean)) return true;
  // Must contain at least 2 letters (supports Latin, Bengali, Devanagari, etc.)
  const letterMatches = clean.match(/\p{L}/gu);
  if (!letterMatches || letterMatches.length < 2) return true;
  if (/(.)\1{5,}/.test(clean)) return true;
  return false;
}

// Track recent submissions in memory for duplicate spam protection
const recentFingerprints = new Map<string, number>();

export interface HumanValidationOptions {
  requireChallenge?: boolean;
  requireEmail?: boolean;
  skipRateLimit?: boolean;
  maxPerIpPer10Min?: number;
  maxPerEmailPerHour?: number;
}

export interface HumanValidationResult {
  ok: boolean;
  status: number;
  error?: string;
  code?: string;
}

export function validateHumanSubmission(
  payload: any,
  req: any,
  options: HumanValidationOptions = {}
): HumanValidationResult {
  const {
    requireChallenge = true,
    requireEmail = true,
    skipRateLimit = false,
    maxPerIpPer10Min = 6,
    maxPerEmailPerHour = 4
  } = options;

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, status: 400, error: 'Invalid submission data.', code: 'invalid_payload' };
  }

  // 1. Block known AI demo/test payloads immediately
  if (isKnownDummyOrTestInquiry(payload)) {
    return { ok: false, status: 400, error: 'Test or demo submissions are blocked.', code: 'dummy_blocked' };
  }

  // 2. Honeypot trap — real users never fill hidden fields
  const honeypot = String(payload._hp || payload.website_url || payload.fax_number || '').trim();
  if (honeypot.length > 0) {
    return { ok: false, status: 400, error: 'Verification failed. Please try again.', code: 'honeypot' };
  }

  // 3. IP rate limiting
  if (!skipRateLimit && req) {
    const ip = getClientIp(req);
    const ipLimit = checkRateLimit(`human_submit_ip:${ip}`, maxPerIpPer10Min, 10 * 60 * 1000);
    if (!ipLimit.allowed) {
      return {
        ok: false,
        status: 429,
        error: 'Too many requests from your network. Please wait a few minutes and try again.',
        code: 'rate_limited_ip'
      };
    }
  }

  // 4. Server-signed human math challenge verification
  if (requireChallenge) {
    const okChallenge = verifyHumanChallenge(payload._challengeToken, payload._challengeAnswer);
    if (!okChallenge) {
      return {
        ok: false,
        status: 400,
        error: 'Please complete the human verification answer accurately.',
        code: 'challenge_failed'
      };
    }
  }

  // 5. Form fill-time check (bots typically submit in < 1 second)
  if (payload._formStartedAt !== undefined) {
    const startedAt = Number(payload._formStartedAt);
    const elapsed = Date.now() - startedAt;
    if (!Number.isFinite(startedAt) || elapsed < MIN_HUMAN_FILL_MS || elapsed > MAX_FORM_AGE_MS) {
      return {
        ok: false,
        status: 400,
        error: 'Please take a moment to review your details and submit again.',
        code: 'submitted_too_fast'
      };
    }
  }

  // 6. Real human name check
  const name = String(payload.clientName || '').trim();
  if (isInvalidHumanName(name)) {
    return { ok: false, status: 400, error: 'Please enter your real full name.', code: 'invalid_name' };
  }

  // 7. Email validation + disposable/temp email blocklist
  const email = String(payload.email || payload.clientEmail || '').trim().toLowerCase();
  if (requireEmail || email.length > 0) {
    const emailCheck = isDisposableOrDummyEmail(email);
    if (emailCheck.blocked) {
      return { ok: false, status: 400, error: emailCheck.reason, code: 'invalid_email' };
    }

    if (!skipRateLimit) {
      const emailLimit = checkRateLimit(`human_submit_email:${email}`, maxPerEmailPerHour, 60 * 60 * 1000);
      if (!emailLimit.allowed) {
        return {
          ok: false,
          status: 429,
          error: 'Multiple submissions detected for this email. Please wait before submitting again.',
          code: 'rate_limited_email'
        };
      }
    }
  }

  // 8. Phone sanity check (if provided)
  const phone = String(payload.phone || payload.clientPhone || '').trim();
  if (phone.length > 0) {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15 || /^(\d)\1+$/.test(digits)) {
      return { ok: false, status: 400, error: 'Please enter a valid phone or WhatsApp number.', code: 'invalid_phone' };
    }
  }

  // 9. Spam link / gibberish text check
  const combinedText = `${payload.details || ''} ${payload.message || ''} ${payload.notes || ''} ${payload.company || ''}`;
  if (isSpammyText(combinedText)) {
    return { ok: false, status: 400, error: 'Submission rejected by spam protection.', code: 'spam_content' };
  }

  // 10. Duplicate submission guard (same email + event + message within 2 minutes)
  const now = Date.now();
  for (const [key, exp] of recentFingerprints.entries()) {
    if (exp <= now) recentFingerprints.delete(key);
  }
  const eventType = String(payload.eventType || 'contact_enquiry');
  const snippet = String(payload.details || payload.message || '').trim().toLowerCase().slice(0, 120);
  const fp = crypto.createHash('sha256').update(`${email}|${eventType}|${snippet}`).digest('hex').slice(0, 24);
  if (recentFingerprints.has(fp)) {
    return {
      ok: false,
      status: 429,
      error: 'Duplicate submission detected. Your previous request was already received.',
      code: 'duplicate'
    };
  }
  recentFingerprints.set(fp, now + 2 * 60 * 1000);

  return { ok: true, status: 200 };
}
