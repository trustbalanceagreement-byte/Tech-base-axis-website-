import fs from 'fs';
import path from 'path';
import { 
  supabaseServerClient, 
  SUPABASE_BUCKET_NAME,
  syncInquiriesToSupabase,
  getInquiriesFromSupabase,
  syncDeletedInquiriesToSupabase,
  getDeletedInquiriesFromSupabase
} from './supabaseHelper.js';
import { isKnownDummyOrTestInquiry, stripBotGuardFields } from './botGuard.js';

export interface ClientInquiry {
  id: string;
  clientName: string;
  email: string;
  phone?: string;
  company?: string;
  projectType: string;
  websiteType?: string;
  selectedFeatures?: string[];
  selectedPackage?: string;
  budgetRange: string;
  timeline: string;
  details: string;
  createdAt: string;
  status: 'New' | 'Reviewing' | 'Proposal Sent' | 'In Development' | 'Completed';
  priority?: 'Normal' | 'High' | 'Critical';
  notes?: string;
  eventType?: string;
  appointmentDate?: string;
  appointmentTime?: string;
  addOns?: string[];
  basePrice?: number;
  totalPrice?: number;
  orderId?: string;
  cloudSavedAt?: string;
}

const dataDir = process.env.VERCEL
  ? path.join('/tmp', 'tba_data')
  : path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
  } catch (_) {}
}

const inquiriesFilePath = path.join(dataDir, 'inquiries.json');
const deletedInquiriesFilePath = path.join(dataDir, 'deleted_inquiries.json');

// Background sync with Supabase cloud storage to ensure multi-instance / serverless consistency
(async () => {
  try {
    const supaDeleted = await getDeletedInquiriesFromSupabase();
    if (Array.isArray(supaDeleted) && supaDeleted.length > 0) {
      const current = getDeletedInquiryIdsOnServer();
      supaDeleted.forEach((d) => current.add(String(d)));
      try {
        fs.writeFileSync(deletedInquiriesFilePath, JSON.stringify(Array.from(current), null, 2), 'utf8');
      } catch (_) {}
    }

    if (!fs.existsSync(inquiriesFilePath)) {
      const supaInquiries = await getInquiriesFromSupabase();
      if (Array.isArray(supaInquiries)) {
        const deletedIds = getDeletedInquiryIdsOnServer();
        const clean = supaInquiries.filter((i) => i && i.id && !deletedIds.has(i.id));
        fs.writeFileSync(inquiriesFilePath, JSON.stringify(clean, null, 2), 'utf8');
      }
    }
  } catch (_) {}
})();

export const INITIAL_INQUIRIES: ClientInquiry[] = [];

export function getDeletedInquiryIdsOnServer(): Set<string> {
  try {
    if (fs.existsSync(deletedInquiriesFilePath)) {
      const raw = fs.readFileSync(deletedInquiriesFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.map(String));
      }
    }
  } catch (_) {}
  return new Set<string>();
}

export function recordDeletedInquiryIdOnServer(id: string): void {
  try {
    const safeId = String(id || '').trim();
    if (!safeId) return;
    const current = getDeletedInquiryIdsOnServer();
    current.add(safeId);
    fs.writeFileSync(deletedInquiriesFilePath, JSON.stringify(Array.from(current), null, 2), 'utf8');
    syncDeletedInquiriesToSupabase(Array.from(current)).catch(() => {});
  } catch (err) {
    console.error('[Inquiries] Error recording deleted inquiry ID on server:', err);
  }
}

export function getInquiriesList(): ClientInquiry[] {
  const deletedIds = getDeletedInquiryIdsOnServer();

  try {
    if (fs.existsSync(inquiriesFilePath)) {
      const raw = fs.readFileSync(inquiriesFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Filter out deleted and known dummy/demo/test records - NEVER re-seed fake data
        const active = parsed.filter(
          (item) => item && item.id && !deletedIds.has(item.id) && !isKnownDummyOrTestInquiry(item)
        );
        return active.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      }
    }
  } catch (err) {
    console.warn('[Inquiries] Error reading inquiries from disk:', err);
  }

  return [];
}

export function saveInquiriesList(list: ClientInquiry[]): boolean {
  try {
    const deletedIds = getDeletedInquiryIdsOnServer();
    const cleanList = list.filter(
      (item) => item && item.id && !deletedIds.has(item.id) && !isKnownDummyOrTestInquiry(item)
    );
    fs.writeFileSync(inquiriesFilePath, JSON.stringify(cleanList, null, 2), 'utf8');
    syncInquiriesToSupabase(cleanList).catch(() => {});
    return true;
  } catch (err) {
    console.error('[Inquiries] Failed to write inquiries to disk:', err);
    return false;
  }
}

export function purgeDummyInquiries(): { removedIds: string[]; remaining: number } {
  const deletedIds = getDeletedInquiryIdsOnServer();
  const removedIds: string[] = [];
  let kept: ClientInquiry[] = [];

  try {
    if (fs.existsSync(inquiriesFilePath)) {
      const raw = fs.readFileSync(inquiriesFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || !item.id) continue;
          if (isKnownDummyOrTestInquiry(item) || deletedIds.has(String(item.id))) {
            removedIds.push(String(item.id));
            deletedIds.add(String(item.id));
          } else {
            kept.push(item);
          }
        }
      }
    }
  } catch (_) {}

  try {
    fs.writeFileSync(deletedInquiriesFilePath, JSON.stringify(Array.from(deletedIds), null, 2), 'utf8');
    syncDeletedInquiriesToSupabase(Array.from(deletedIds)).catch(() => {});
    fs.writeFileSync(inquiriesFilePath, JSON.stringify(kept, null, 2), 'utf8');
    syncInquiriesToSupabase(kept).catch(() => {});
  } catch (_) {}

  return { removedIds, remaining: kept.length };
}

export function saveInquiry(rawInquiry: Partial<ClientInquiry>): { success: boolean; id: string; inquiry: ClientInquiry } {
  const inquiry = stripBotGuardFields(rawInquiry as Record<string, any>) as Partial<ClientInquiry>;
  const rawId = String(inquiry.id || `inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);

  if (isKnownDummyOrTestInquiry({ ...inquiry, id: safeId })) {
    return {
      success: false,
      id: safeId,
      inquiry: inquiry as ClientInquiry
    };
  }

  // If this ID was previously marked as deleted, remove it from deleted list since user actively re-submitted
  try {
    const deleted = getDeletedInquiryIdsOnServer();
    if (deleted.has(safeId)) {
      deleted.delete(safeId);
      fs.writeFileSync(deletedInquiriesFilePath, JSON.stringify(Array.from(deleted), null, 2), 'utf8');
    }
  } catch (_) {}

  const currentList = getInquiriesList();

  const normalized: ClientInquiry = {
    id: safeId,
    clientName: String(inquiry.clientName || 'Direct Client').trim(),
    email: String(inquiry.email || '').trim().toLowerCase(),
    phone: inquiry.phone ? String(inquiry.phone).trim() : undefined,
    company: inquiry.company ? String(inquiry.company).trim() : 'Direct Founder',
    projectType: inquiry.projectType || inquiry.websiteType || 'General Consultation',
    websiteType: inquiry.websiteType,
    selectedFeatures: Array.isArray(inquiry.selectedFeatures) ? inquiry.selectedFeatures : undefined,
    selectedPackage: inquiry.selectedPackage,
    budgetRange: inquiry.budgetRange || 'Flexible',
    timeline: inquiry.timeline || 'Standard',
    details: inquiry.details || '',
    createdAt: inquiry.createdAt || new Date().toISOString(),
    status: inquiry.status || 'New',
    priority: inquiry.priority || 'Normal',
    notes: inquiry.notes,
    eventType: inquiry.eventType || 'contact_enquiry',
    appointmentDate: inquiry.appointmentDate,
    appointmentTime: inquiry.appointmentTime,
    addOns: Array.isArray(inquiry.addOns) ? inquiry.addOns : undefined,
    basePrice: inquiry.basePrice,
    totalPrice: inquiry.totalPrice,
    orderId: inquiry.orderId,
    cloudSavedAt: new Date().toISOString()
  };

  const existingIndex = currentList.findIndex((item) => item.id === safeId);
  let updatedList: ClientInquiry[];

  if (existingIndex >= 0) {
    updatedList = currentList.map((item, idx) => (idx === existingIndex ? { ...item, ...normalized } : item));
  } else {
    updatedList = [normalized, ...currentList];
  }

  saveInquiriesList(updatedList);
  return { success: true, id: safeId, inquiry: normalized };
}

export function updateInquiry(id: string, patch: Partial<ClientInquiry>): { success: boolean } {
  const safeId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  const currentList = getInquiriesList();
  const index = currentList.findIndex((item) => item.id === safeId);

  if (index === 0 || index > 0) {
    const updated = {
      ...currentList[index],
      ...patch,
      cloudSavedAt: new Date().toISOString()
    };
    currentList[index] = updated;
    saveInquiriesList(currentList);
    return { success: true };
  }

  return { success: false };
}

export function deleteInquiry(id: string): { success: boolean; id: string } {
  const safeId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  // 1. Permanently record as deleted so it can never be resurrected
  recordDeletedInquiryIdOnServer(safeId);

  // 2. Remove from disk inquiries.json
  const currentList = getInquiriesList();
  const filtered = currentList.filter((item) => item.id !== safeId);
  saveInquiriesList(filtered);
  return { success: true, id: safeId };
}

/**
 * Automatically creates/updates an inquiry whenever an admin notification is triggered
 * (Appointment booked, Get Quote submitted, Enquiry sent, or Package booked).
 */
export function recordInquiryFromNotification(eventData: any): ClientInquiry | null {
  if (!eventData || typeof eventData !== 'object') return null;

  const rawId = eventData.appointmentId ||
    eventData.quoteId ||
    eventData.enquiryId ||
    eventData.bookingId ||
    eventData.inquiryId ||
    eventData.clientId ||
    `inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const clientName = eventData.clientName || 'Direct Client';
  const email = eventData.email || eventData.clientEmail || '';
  if (!email && !clientName) return null;

  const eventType = eventData.eventType || 'contact_enquiry';
  // Do not store account signups or known demo/test payloads inside booking inquiries
  if (eventType === 'account_created' || eventType === 'user_signup') return null;
  if (isKnownDummyOrTestInquiry({ ...eventData, id: rawId })) return null;
  let projectType = eventData.service || eventData.websiteType || eventData.subject || eventData.packageName || 'Web Architecture';

  let scopeDetails = eventData.details || eventData.message || '';
  if (eventType === 'appointment' && (eventData.date || eventData.appointmentDate)) {
    const d = eventData.date || eventData.appointmentDate;
    const t = eventData.time || eventData.appointmentTime || 'IST';
    if (!scopeDetails.includes(d)) {
      scopeDetails = `${scopeDetails ? scopeDetails + ' ' : ''}[Consultation requested for ${d} at ${t}]`;
    }
  } else if (eventType === 'review_submitted') {
    projectType = 'Client Review / Feedback';
    const stars = eventData.rating ? `${eventData.rating}/5 ⭐` : '5/5 ⭐';
    const text = eventData.reviewText || eventData.message || 'Client feedback submitted.';
    scopeDetails = `[${stars}] "${text}" (Role: ${eventData.reviewerRole || 'Client'})`;
  }

  const { inquiry } = saveInquiry({
    id: rawId,
    clientName,
    email,
    phone: eventData.phone || eventData.clientPhone || undefined,
    company: eventData.company || 'Direct Founder',
    projectType,
    websiteType: eventData.websiteType,
    selectedFeatures: typeof eventData.selectedFeatures === 'string'
      ? eventData.selectedFeatures.split(',').map((s: string) => s.trim())
      : eventData.selectedFeatures,
    selectedPackage: eventData.packageName,
    budgetRange: eventData.estimatedPrice || eventData.budgetRange || (eventData.totalPrice ? `₹${eventData.totalPrice}` : 'Standard'),
    timeline: eventData.timeline || 'Standard',
    details: scopeDetails,
    createdAt: eventData.timestamp || new Date().toISOString(),
    status: 'New',
    priority: eventData.priority || (eventType === 'appointment' ? 'High' : 'Normal'),
    notes: `Triggered via ${eventType}. Phone: ${eventData.phone || eventData.clientPhone || 'N/A'}.`,
    eventType,
    appointmentDate: eventData.date || eventData.appointmentDate,
    appointmentTime: eventData.time || eventData.appointmentTime,
    totalPrice: eventData.totalPrice || eventData.packagePrice,
    orderId: eventData.orderId || eventData.bookingId
  });

  return inquiry;
}
