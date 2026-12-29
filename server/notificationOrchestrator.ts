import "dotenv/config";
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  sendAdminOneSignalNotification,
  recordRecentNotification,
  ensureOneSignalHydrated,
  type AdminNotificationEvent,
  type OneSignalNotificationResponse
} from './onesignalService.js';
import { recordInquiryFromNotification } from './inquiryHelper.js';
import { sendTelegramNotification, isTelegramConfigured } from './telegramService.js';
import {
  sendWebPushToAuthorizedAdmins,
  isWebPushConfigured,
  ensureWebPushHydrated
} from './webPushService.js';
import { recordAuditLog, ensureSecurityHydrated } from './adminSecurity.js';
import { getAdminDataFromSupabase, syncAdminDataToSupabase } from './supabaseHelper.js';
import { isKnownDummyOrTestInquiry } from './botGuard.js';

const dataDir = process.env.VERCEL
  ? path.join('/tmp', 'tba_data')
  : path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
  } catch (_) {}
}

const eventsLedgerFilePath = path.join(dataDir, 'notification_events.json');

export const ALLOWED_EVENT_TYPES = new Set([
  'account_created',
  'user_signup',
  'package_booking',
  'maintenance_booking',
  'maintenance_package_booking',
  'appointment',
  'quote_request',
  'contact_enquiry',
  'inquiry_message',
  'payment_success',
  'proposal_accepted',
  'revision_request',
  'support_request',
  'review_submitted',
  'credo_technology_booking'
]);

export interface NotificationDeliveryRecord {
  eventId: string;
  idempotencyKey: string;
  eventType: string;
  createdAt: string;
  telegram: {
    status: 'sent' | 'failed' | 'skipped';
    messageId?: number;
    attempts: number;
    error?: string;
    lastAttemptAt: string;
  };
  webPush: {
    status: 'sent' | 'failed' | 'skipped';
    delivered: number;
    attempted: number;
    error?: string;
  };
  onesignal: {
    status: 'sent' | 'failed' | 'skipped';
    id?: string;
    recipients?: number;
    error?: string;
  };
  payloadSummary: {
    clientName: string;
    email?: string;
    referenceId?: string;
  };
}

const ledgerMap = new Map<string, NotificationDeliveryRecord>();
const inFlightKeys = new Set<string>();

function loadLedger(): void {
  try {
    if (fs.existsSync(eventsLedgerFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(eventsLedgerFilePath, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const rec of parsed) {
          if (rec?.idempotencyKey) {
            ledgerMap.set(rec.idempotencyKey, rec);
          }
        }
      }
    }
  } catch (_) {}
}
loadLedger();

const orchestratorHydrationPromise = (async () => {
  try {
    const cloud = await getAdminDataFromSupabase<NotificationDeliveryRecord[]>('admin/notification_events.json');
    if (Array.isArray(cloud)) {
      for (const rec of cloud) {
        if (rec?.idempotencyKey && !ledgerMap.has(rec.idempotencyKey)) {
          ledgerMap.set(rec.idempotencyKey, rec);
        }
      }
      persistLedger();
    }
  } catch (_) {}
})();

export async function ensureOrchestratorHydrated(): Promise<void> {
  await Promise.race([
    Promise.all([
      orchestratorHydrationPromise,
      ensureSecurityHydrated(),
      ensureWebPushHydrated(),
      ensureOneSignalHydrated()
    ]),
    new Promise((r) => setTimeout(r, 2500))
  ]);
}

function persistLedger(): void {
  const arr = Array.from(ledgerMap.values())
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 200);
  try {
    fs.writeFileSync(eventsLedgerFilePath, JSON.stringify(arr, null, 2), 'utf8');
  } catch (_) {}
  syncAdminDataToSupabase('admin/notification_events.json', arr).catch(() => {});
}

export function getNotificationDeliveryStatusList(): NotificationDeliveryRecord[] {
  return Array.from(ledgerMap.values())
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 100);
}

const FORBIDDEN_FIELDS = [
  'password',
  'pass',
  'token',
  'secret',
  'cvv',
  'pin',
  'cardNumber',
  'card',
  'authToken',
  'firebaseIdToken',
  'idToken',
  'razorpay_signature',
  'chatId',
  'telegramChatId',
  'botToken'
];

export function sanitizeNotificationEvent(raw: any): AdminNotificationEvent {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Notification payload must be a JSON object.');
  }

  const eventType = String(raw.eventType || '').trim();
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    throw new Error(`Unsupported notification eventType: ${eventType || 'missing'}`);
  }

  const cleaned: Record<string, any> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (FORBIDDEN_FIELDS.includes(key) || /(password|secret|token|cvv|card|pin)/i.test(key)) {
      continue;
    }
    if (typeof val === 'string') {
      cleaned[key] = val.trim().slice(0, 2000);
    } else if (typeof val === 'number' || typeof val === 'boolean') {
      cleaned[key] = val;
    } else if (Array.isArray(val)) {
      cleaned[key] = val.slice(0, 30).map((item) => String(item).trim().slice(0, 200));
    }
  }

  const email = String(cleaned.email || cleaned.clientEmail || '').trim().toLowerCase();
  const clientName = String(cleaned.clientName || (email ? email.split('@')[0] : '')).trim();
  if (!clientName && !email) {
    throw new Error('Notification requires at least clientName or email.');
  }

  cleaned.eventType = eventType;
  cleaned.clientName = clientName || 'Client';
  if (email) {
    cleaned.email = email;
    cleaned.clientEmail = email;
  }
  cleaned.timestamp = cleaned.timestamp || new Date().toISOString();

  return cleaned as AdminNotificationEvent;
}

function buildPushSummary(event: AdminNotificationEvent): { title: string; body: string; deepLink: string } {
  const name = event.clientName || 'Client';
  const pkg = event.packageName || event.selectedPackage || 'Package';
  const isMaint =
    event.eventType === 'maintenance_booking' ||
    event.eventType === 'maintenance_package_booking' ||
    event.planCategory === 'maintenance' ||
    String(pkg).toLowerCase().includes('maintenance');

  switch (event.eventType) {
    case 'appointment':
      return {
        title: '📅 New Appointment Booking',
        body: `${name} requested an appointment${event.date || event.appointmentDate ? ` on ${event.date || event.appointmentDate}` : ''}.`,
        deepLink: '/admin?tab=inquiries'
      };
    case 'review_submitted':
      return {
        title: `⭐ New Client Review${event.rating ? ` (${event.rating}/5)` : ''}`,
        body: `${name} submitted a new client review.`,
        deepLink: '/admin?tab=inquiries'
      };
    case 'account_created':
    case 'user_signup':
      return {
        title: '👤 New Account Registration',
        body: `${name} (${event.email || 'New User'}) created an account.`,
        deepLink: '/admin?tab=activity'
      };
    case 'maintenance_booking':
    case 'maintenance_package_booking':
      return {
        title: '🛠️ New Maintenance Package Booking',
        body: `${name} booked ${pkg}.`,
        deepLink: '/admin?tab=plans'
      };
    case 'package_booking':
      return {
        title: isMaint ? '🛠️ New Maintenance Package Booking' : '📦 New Package Booking',
        body: `${name} booked ${pkg}.`,
        deepLink: '/admin?tab=plans'
      };
    case 'quote_request':
      return {
        title: '🧮 New Get Quote Request',
        body: `${name} requested a quote for ${event.websiteType || event.service || 'Web Project'}.`,
        deepLink: '/admin?tab=inquiries'
      };
    case 'payment_success':
      return {
        title: isMaint ? '💰 Maintenance Payment Verified' : '💰 Package Payment Verified',
        body: `${name} completed payment for ${pkg}.`,
        deepLink: '/admin?tab=plans'
      };
    case 'credo_technology_booking':
      return {
        title: '⚙️ Credo Tech Booking Confirmed',
        body: `${name} booked ${pkg} via Credo Tech.`,
        deepLink: '/admin?tab=credo'
      };
    case 'contact_enquiry':
    case 'inquiry_message':
    default:
      return {
        title: '💬 New Customer Enquiry',
        body: `${name} submitted a new enquiry.`,
        deepLink: '/admin?tab=inquiries'
      };
  }
}

function scheduleTelegramRetry(event: AdminNotificationEvent, eventId: string, idempotencyKey: string, delayMs: number): void {
  setTimeout(async () => {
    try {
      const existing = ledgerMap.get(idempotencyKey);
      if (!existing || existing.telegram.status === 'sent' || existing.telegram.status === 'skipped') {
        return;
      }
      const res = await sendTelegramNotification(event, eventId, 1);
      existing.telegram = {
        status: res.success ? 'sent' : (res.skipped ? 'skipped' : 'failed'),
        messageId: res.messageId,
        attempts: existing.telegram.attempts + res.attempts,
        error: res.error,
        lastAttemptAt: new Date().toISOString()
      };
      ledgerMap.set(idempotencyKey, existing);
      persistLedger();
      recordAuditLog({
        action: 'telegram_retry',
        eventId,
        status: res.success ? 'success' : 'failed',
        detail: res.success ? `messageId=${res.messageId}` : res.error
      });
    } catch (_) {}
  }, delayMs);
}

export interface DispatchNotificationResult {
  success: boolean;
  eventId: string;
  idempotencyKey: string;
  cached?: boolean;
  telegram: {
    status: 'sent' | 'failed' | 'skipped';
    messageId?: number;
    error?: string;
  };
  webPush: {
    status: 'sent' | 'failed' | 'skipped';
    delivered: number;
    attempted: number;
    error?: string;
  };
  onesignal: {
    status: 'sent' | 'failed' | 'skipped';
    id?: string;
    recipients?: number;
    error?: string;
  };
}

export async function dispatchAdminNotification(rawEvent: any): Promise<DispatchNotificationResult> {
  await ensureOrchestratorHydrated();
  const event = sanitizeNotificationEvent(rawEvent);

  const refId =
    event.idempotencyKey ||
    event.eventId ||
    event.bookingId ||
    event.appointmentId ||
    event.quoteId ||
    event.enquiryId ||
    event.inquiryId ||
    event.paymentId ||
    event.orderId ||
    event.clientId ||
    crypto.randomUUID();

  const idempotencyKey = String(event.idempotencyKey || `${event.eventType}:${refId}`);
  const eventId = String(event.eventId || `evt-${crypto.createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 12)}`);

  event.eventId = eventId;
  event.idempotencyKey = idempotencyKey;

  // Deduplication: return existing delivery record if already processed or currently processing
  const existingRecord = ledgerMap.get(idempotencyKey);
  if (existingRecord) {
    return {
      success:
        existingRecord.telegram.status === 'sent' ||
        existingRecord.webPush.status === 'sent' ||
        existingRecord.onesignal.status === 'sent',
      eventId: existingRecord.eventId,
      idempotencyKey,
      cached: true,
      telegram: {
        status: existingRecord.telegram.status,
        messageId: existingRecord.telegram.messageId,
        error: existingRecord.telegram.error
      },
      webPush: {
        status: existingRecord.webPush.status,
        delivered: existingRecord.webPush.delivered,
        attempted: existingRecord.webPush.attempted,
        error: existingRecord.webPush.error
      },
      onesignal: {
        status: existingRecord.onesignal.status,
        id: existingRecord.onesignal.id,
        recipients: existingRecord.onesignal.recipients,
        error: existingRecord.onesignal.error
      }
    };
  }

  if (inFlightKeys.has(idempotencyKey)) {
    return {
      success: true,
      eventId,
      idempotencyKey,
      cached: true,
      telegram: { status: 'skipped' },
      webPush: { status: 'skipped', delivered: 0, attempted: 0 },
      onesignal: { status: 'skipped' }
    };
  }

  inFlightKeys.add(idempotencyKey);

  try {
    // Preserve existing local/server inquiry and recent-notification storage
    // Skip Credo isolated bookings, account signups, and any dummy/test payloads
    const skipInquiryPersistence =
      event.eventType === 'credo_technology_booking' ||
      event.eventType === 'account_created' ||
      event.eventType === 'user_signup' ||
      isKnownDummyOrTestInquiry(event);

    if (!isKnownDummyOrTestInquiry(event)) {
      try {
        recordRecentNotification(event);
      } catch (_) {}
    }
    if (!skipInquiryPersistence) {
      try {
        recordInquiryFromNotification(event);
      } catch (_) {}
    }

    const pushSummary = buildPushSummary(event);

    const [telegramRes, webPushRes, onesignalRes] = await Promise.all([
      sendTelegramNotification(event, eventId, 2),
      sendWebPushToAuthorizedAdmins({
        title: pushSummary.title,
        body: pushSummary.body,
        deepLink: pushSummary.deepLink,
        eventId,
        eventType: event.eventType
      }),
      sendAdminOneSignalNotification(event).catch((err: any): OneSignalNotificationResponse => ({
        success: false,
        errors: [err?.message || 'OneSignal dispatch failed']
      }))
    ]);

    const telegramStatus: 'sent' | 'failed' | 'skipped' = telegramRes.success
      ? 'sent'
      : telegramRes.skipped
      ? 'skipped'
      : 'failed';

    const webPushStatus: 'sent' | 'failed' | 'skipped' = webPushRes.success
      ? 'sent'
      : webPushRes.attempted === 0
      ? 'skipped'
      : 'failed';

    const onesignalStatus: 'sent' | 'failed' | 'skipped' = onesignalRes?.success
      ? 'sent'
      : 'skipped';

    const record: NotificationDeliveryRecord = {
      eventId,
      idempotencyKey,
      eventType: event.eventType,
      createdAt: new Date().toISOString(),
      telegram: {
        status: telegramStatus,
        messageId: telegramRes.messageId,
        attempts: telegramRes.attempts,
        error: telegramRes.error,
        lastAttemptAt: new Date().toISOString()
      },
      webPush: {
        status: webPushStatus,
        delivered: webPushRes.delivered,
        attempted: webPushRes.attempted,
        error: webPushRes.error
      },
      onesignal: {
        status: onesignalStatus,
        id: onesignalRes?.id,
        recipients: onesignalRes?.recipients,
        error: Array.isArray(onesignalRes?.errors) ? onesignalRes.errors[0] : undefined
      },
      payloadSummary: {
        clientName: event.clientName,
        email: event.email,
        referenceId: String(refId)
      }
    };

    ledgerMap.set(idempotencyKey, record);
    persistLedger();

    recordAuditLog({
      action: `notify_${event.eventType}`,
      eventId,
      status: telegramStatus === 'sent' || webPushStatus === 'sent' || onesignalStatus === 'sent' ? 'success' : 'failed',
      detail: `telegram=${telegramStatus}, webPush=${webPushStatus}(${webPushRes.delivered}/${webPushRes.attempted}), onesignal=${onesignalStatus}`
    });

    // Safe controlled retry if Telegram failed due to transient network/API error
    if (telegramStatus === 'failed' && isTelegramConfigured()) {
      scheduleTelegramRetry(event, eventId, idempotencyKey, 15000);
      scheduleTelegramRetry(event, eventId, idempotencyKey, 45000);
    }

    return {
      success: telegramStatus === 'sent' || webPushStatus === 'sent' || onesignalStatus === 'sent',
      eventId,
      idempotencyKey,
      telegram: {
        status: telegramStatus,
        messageId: telegramRes.messageId,
        error: telegramRes.error
      },
      webPush: {
        status: webPushStatus,
        delivered: webPushRes.delivered,
        attempted: webPushRes.attempted,
        error: webPushRes.error
      },
      onesignal: {
        status: onesignalStatus,
        id: onesignalRes?.id,
        recipients: onesignalRes?.recipients,
        error: Array.isArray(onesignalRes?.errors) ? onesignalRes.errors[0] : undefined
      }
    };
  } finally {
    inFlightKeys.delete(idempotencyKey);
  }
}

export function getSafeNotificationHealth() {
  return {
    telegramConfigured: isTelegramConfigured(),
    webPushReady: isWebPushConfigured(),
    onesignalReady: Boolean(process.env.ONESIGNAL_REST_API_KEY || process.env.ONESIGNAL_API_KEY),
    timestamp: new Date().toISOString()
  };
}
