import "dotenv/config";

/**
 * Telegram Bot Notification Service (Server-Side Only)
 *
 * SECURITY:
 * - Bot token is read strictly from process.env.TELEGRAM_BOT_TOKEN.
 * - Never hardcoded, never sent to client, never printed in logs.
 * - Destination Chat ID is strictly server-controlled (TELEGRAM_CHAT_ID or 9258770734).
 */

const DEFAULT_TELEGRAM_CHAT_ID = '9258770734';

export interface TelegramSendResult {
  success: boolean;
  messageId?: number;
  error?: string;
  attempts: number;
  skipped?: boolean;
}

function getTelegramConfig(): { token: string; chatId: string } {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || DEFAULT_TELEGRAM_CHAT_ID).trim() || DEFAULT_TELEGRAM_CHAT_ID;
  return { token, chatId };
}

export function isTelegramConfigured(): boolean {
  return Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim());
}

function redactTelegramSecrets(text: string): string {
  return String(text || '')
    .replace(/bot[0-9]+:[A-Za-z0-9_-]+/gi, 'bot[REDACTED]')
    .replace(/[0-9]{8,12}:[A-Za-z0-9_-]{20,}/g, '[REDACTED_TOKEN]');
}

function formatDateTimeIST(iso?: string): { dateStr: string; timeStr: string } {
  const d = iso ? new Date(iso) : new Date();
  const validDate = isNaN(d.getTime()) ? new Date() : d;
  try {
    const dateStr = validDate.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    const timeStr = validDate.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }) + ' IST';
    return { dateStr, timeStr };
  } catch {
    return {
      dateStr: validDate.toISOString().slice(0, 10),
      timeStr: validDate.toISOString().slice(11, 19) + ' UTC'
    };
  }
}

function formatAmount(val?: number | string): string {
  if (val === undefined || val === null || val === '') return '';
  const str = String(val).trim();
  if (!str) return '';
  if (str.includes('₹') || str.includes('$') || str.includes('-')) return str;
  const num = Number(str.replace(/[^0-9.]/g, ''));
  if (!isNaN(num) && num > 0) {
    return `₹${num.toLocaleString('en-IN')}`;
  }
  return str;
}

function resolveEventLabel(event: Record<string, any>): string {
  const type = String(event.eventType || '').toLowerCase();
  const isMaintenance =
    type === 'maintenance_booking' ||
    type === 'maintenance_package_booking' ||
    event.planCategory === 'maintenance' ||
    String(event.packageName || event.selectedPackage || '').toLowerCase().includes('maintenance');

  switch (type) {
    case 'appointment':
      return 'NEW APPOINTMENT BOOKING';
    case 'review_submitted':
      return 'NEW CLIENT REVIEW';
    case 'account_created':
    case 'user_signup':
      return 'NEW ACCOUNT REGISTRATION';
    case 'maintenance_booking':
    case 'maintenance_package_booking':
      return 'NEW MAINTENANCE PACKAGE BOOKING';
    case 'package_booking':
      return isMaintenance ? 'NEW MAINTENANCE PACKAGE BOOKING' : 'NEW PACKAGE BOOKING';
    case 'quote_request':
      return 'NEW GET QUOTE REQUEST';
    case 'contact_enquiry':
    case 'inquiry_message':
      return 'NEW CUSTOMER ENQUIRY';
    case 'payment_success':
      return isMaintenance ? 'MAINTENANCE PAYMENT VERIFIED' : 'PACKAGE PAYMENT VERIFIED';
    case 'proposal_accepted':
      return 'PROPOSAL ACCEPTED';
    case 'revision_request':
      return 'NEW REVISION REQUEST';
    case 'support_request':
      return 'NEW SUPPORT REQUEST';
    case 'credo_technology_booking':
      return 'CREDO TECH — TECHNOLOGY BOOKING CONFIRMED';
    default:
      return 'NEW WEBSITE ACTIVITY';
  }
}

export function formatTelegramNotification(event: Record<string, any>, eventId: string): string {
  const eventLabel = resolveEventLabel(event);
  const { dateStr: submittedDate, timeStr: submittedTime } = formatDateTimeIST(event.timestamp);

  const lines: string[] = [
    '🔔 TECH BASE AXIS – NEW NOTIFICATION',
    '',
    '━━━━━━━━━━━━━━━━',
    '',
    `📌 Event: ${eventLabel}`
  ];

  const pushField = (emoji: string, label: string, value?: any) => {
    if (value === undefined || value === null) return;
    const str = String(value).trim();
    if (!str) return;
    lines.push('', `${emoji} ${label}: ${str}`);
  };

  pushField('👤', 'Customer', event.clientName);
  pushField('📧', 'Email', event.email || event.clientEmail);
  pushField('📱', 'Phone', event.phone || event.clientPhone);

  if (event.company && event.company !== 'Direct Founder' && event.company !== 'Direct Package Booking') {
    pushField('🏢', 'Company', event.company);
  }

  const pkg = event.packageName || event.selectedPackage;
  pushField('📦', 'Package', pkg);

  const amountStr = formatAmount(event.packagePrice || event.totalPrice || event.amount || event.estimatedPrice || event.budgetRange);
  pushField('💰', event.eventType === 'quote_request' ? 'Est. Budget' : 'Amount', amountStr);

  const serviceOrType = event.websiteType || event.service || event.subject || event.reviewerRole;
  pushField('🛠️', event.eventType === 'review_submitted' ? 'Role / Company' : 'Service / Type', serviceOrType);

  if (Array.isArray(event.selectedFeatures) && event.selectedFeatures.length > 0) {
    pushField('🧩', 'Features', event.selectedFeatures.join(', '));
  } else if (typeof event.selectedFeatures === 'string' && event.selectedFeatures.trim()) {
    pushField('🧩', 'Features', event.selectedFeatures.trim());
  }

  if (event.rating) {
    const numRating = Math.min(5, Math.max(1, Number(event.rating) || 5));
    pushField('⭐', 'Rating', `${'★'.repeat(numRating)} (${numRating}/5)`);
  }

  const bookingDate = event.date || event.appointmentDate;
  const bookingTime = event.time || event.appointmentTime;
  pushField('📅', 'Date', bookingDate);
  pushField('🕒', 'Time', bookingTime);

  const detailsText = event.reviewText || event.message || event.details;
  if (detailsText && String(detailsText).trim()) {
    const trimmed = String(detailsText).trim();
    const capped = trimmed.length > 500 ? `${trimmed.slice(0, 497)}...` : trimmed;
    pushField('📝', event.eventType === 'review_submitted' ? 'Review' : 'Details', capped);
  }

  pushField('📆', 'Submitted Date', submittedDate);
  pushField('⏰', 'Submitted Time', submittedTime);

  const refId =
    event.bookingId ||
    event.appointmentId ||
    event.quoteId ||
    event.enquiryId ||
    event.inquiryId ||
    event.paymentId ||
    event.orderId ||
    event.clientId ||
    eventId;

  const idLabel =
    event.bookingId ? 'Booking ID' :
    event.appointmentId ? 'Appointment ID' :
    event.quoteId ? 'Quote ID' :
    event.enquiryId || event.inquiryId ? 'Enquiry ID' :
    event.paymentId ? 'Payment ID' :
    'Event ID';

  pushField('🆔', idLabel, refId);

  lines.push(
    '',
    '━━━━━━━━━━━━━━━━',
    '',
    '🌐 Website: TECH BASE AXIS',
    '',
    '🔐 Notification: ADMIN ONLY'
  );

  return lines.join('\n');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendTelegramNotification(
  event: Record<string, any>,
  eventId: string,
  maxRetries = 2
): Promise<TelegramSendResult> {
  const { token, chatId } = getTelegramConfig();

  if (!token) {
    return {
      success: false,
      skipped: true,
      attempts: 0,
      error: 'TELEGRAM_BOT_TOKEN is not configured in server environment.'
    };
  }

  const text = formatTelegramNotification(event, eventId);
  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`;

  let attempts = 0;
  let lastError = 'Unknown Telegram API error';

  for (let i = 0; i <= maxRetries; i++) {
    attempts += 1;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: true
        })
      });

      clearTimeout(timeout);
      const data: any = await response.json().catch(() => ({}));

      if (response.ok && data?.ok) {
        return {
          success: true,
          messageId: data?.result?.message_id,
          attempts
        };
      }

      lastError = redactTelegramSecrets(data?.description || `HTTP ${response.status}`);

      // Respect Telegram rate limit if provided
      if (response.status === 429 && i < maxRetries) {
        const retryAfter = Math.min(5, Number(data?.parameters?.retry_after || 1));
        await sleep(retryAfter * 1000);
        continue;
      }

      // Retry only on transient server/network errors (5xx), not 400/401/403
      if (response.status >= 500 && i < maxRetries) {
        await sleep(800 * (i + 1));
        continue;
      }

      break;
    } catch (err: any) {
      clearTimeout(timeout);
      lastError = redactTelegramSecrets(err?.name === 'AbortError' ? 'Telegram request timeout' : (err?.message || 'Network error'));
      if (i < maxRetries) {
        await sleep(800 * (i + 1));
        continue;
      }
    }
  }

  return {
    success: false,
    attempts,
    error: lastError
  };
}
