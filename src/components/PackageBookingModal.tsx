import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { NavSection, ClientInquiry } from '../types';
import { UpiPaymentModal, PaymentOrderData } from './UpiPaymentModal';
import { launchRazorpayCheckout } from '../services/razorpayService';
import { useAddOnPrices } from '../data/addOnData';
import { submitVerifiedInquiryToCloud } from '../data/inquiryData';
import { dispatchNotifyAdmin } from '../utils/notifyAdminClient';
import { HumanVerificationField, HumanVerificationPayload } from './HumanVerificationField';
import { 
  X, 
  CreditCard, 
  ShieldCheck, 
  Gem, 
  Users,
  HardDrive,
  Key,
  Database,
  Cpu,
  Bell,
  GitBranch,
  Globe,
  Plus,
  Check,
  AlertCircle,
  Loader2,
  ExternalLink
} from 'lucide-react';

export interface BookingPlan {
  id: string;
  name: string;
  price: number;
  period: string;
  category?: 'subscription' | 'maintenance';
  term?: 'monthly' | 'yearly';
  theme?: 'green' | 'blue' | 'amber' | 'red';
  description?: string;
  features?: Array<{ text: string; included: boolean }>;
}

export interface AddOnItem {
  id: string;
  name: string;
  price: number;
  description: string;
  category: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const EXTRA_ADD_ONS: AddOnItem[] = [
  {
    id: 'cloud_storage',
    name: 'Cloud Storage Engine',
    price: 1500,
    category: 'Infrastructure',
    description: 'High-speed S3 / Firebase storage buckets with global CDN caching & automatic asset pipelines.',
    icon: HardDrive
  },
  {
    id: 'authentication',
    name: 'Enterprise Authentication',
    price: 2000,
    category: 'Security',
    description: 'OAuth (Google, GitHub), Phone OTP, JWT session security & Role-Based Access Control (RBAC).',
    icon: Key
  },
  {
    id: 'cloud_sql',
    name: 'Cloud SQL / PostgreSQL Database',
    price: 2500,
    category: 'Database',
    description: 'Production PostgreSQL scaling, automated daily backups, connection pooling & schema hardening.',
    icon: Database
  },
  {
    id: 'ai_pipeline',
    name: 'AI & LLM Pipeline Integration',
    price: 3500,
    category: 'Intelligence',
    description: 'Gemini / OpenAI API pipelines, semantic vector search, streaming chat & background agentic workers.',
    icon: Cpu
  },
  {
    id: 'push_alerts',
    name: 'Instant Push Alerts (OneSignal)',
    price: 1200,
    category: 'Engagement',
    description: 'Real-time desktop & mobile push notifications triggered on orders, bookings, and user activity.',
    icon: Bell
  },
  {
    id: 'cicd_devops',
    name: 'Automated CI/CD Deployment',
    price: 1800,
    category: 'DevOps',
    description: 'Zero-downtime GitHub Actions deployment pipeline to Google Cloud Run / Vercel with linting & test suite.',
    icon: GitBranch
  },
  {
    id: 'domain_ssl',
    name: 'Custom Domain & Enterprise SSL',
    price: 1000,
    category: 'Networking',
    description: 'Custom domain DNS provisioning, wildcard SSL certs, and Cloudflare DDoS protection shields.',
    icon: Globe
  }
];

interface PackageBookingModalProps {
  isOpen: boolean;
  plan: BookingPlan | null;
  onClose: () => void;
  onConfirmBooking: (inquiry: ClientInquiry) => Promise<boolean> | boolean | void;
  onNavigate: (section: NavSection) => void;
}

export const PackageBookingModal: React.FC<PackageBookingModalProps> = ({
  isOpen,
  plan,
  onClose,
  onConfirmBooking,
  onNavigate
}) => {
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<string[]>([]);
  // Prices the admin set in the admin panel override the built-in defaults
  const addOnPrices = useAddOnPrices();
  const addOnList = EXTRA_ADD_ONS.map((a) => ({ ...a, price: addOnPrices[a.id] ?? a.price }));
  const [clientName, setClientName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [paymentOrder, setPaymentOrder] = useState<PaymentOrderData | null>(null);
  const [confirmedInquiry, setConfirmedInquiry] = useState<ClientInquiry | null>(null);
  const [isProcessingRazorpay, setIsProcessingRazorpay] = useState(false);
  const [razorpayError, setRazorpayError] = useState<string | null>(null);
  const [fallbackPaymentLink, setFallbackPaymentLink] = useState<string | null>(null);
  const [view, setView] = useState<'details' | 'addons'>('details');
  const [challengeResetKey, setChallengeResetKey] = useState(0);
  const [humanVerification, setHumanVerification] = useState<HumanVerificationPayload>({
    _hp: '',
    _formStartedAt: Date.now(),
    _challengeToken: '',
    _challengeAnswer: ''
  });
  const handleVerificationChange = useCallback((payload: HumanVerificationPayload) => {
    setHumanVerification(payload);
  }, []);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Switch between the Booking Details page and the Add-ons page
  const goTo = (next: 'details' | 'addons') => {
    setView(next);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  // Lock the page behind the full-screen booking view
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  // Reset fields when modal opens
  useEffect(() => {
    if (isOpen) {
      setConfirmedInquiry(null);
      setPaymentOrder(null);
      setValidationError(null);
      setRazorpayError(null);
      setFallbackPaymentLink(null);
      setIsProcessingRazorpay(false);
      setSelectedAddOnIds([]);
      setView('details');
      setClientName('');
      setEmail('');
      setPhone('');
      setNotes('');
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }));
    }
  }, [isOpen]);

  // Ensure confirmation animation is visible at the top immediately after payment completes
  useEffect(() => {
    if (confirmedInquiry) {
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }));
    }
  }, [confirmedInquiry]);

  if (!isOpen || !plan) return null;

  const toggleAddOn = (addonId: string) => {
    setSelectedAddOnIds((prev) => 
      prev.includes(addonId) 
        ? prev.filter((id) => id !== addonId) 
        : [...prev, addonId]
    );
  };

  const selectedAddOns = addOnList.filter((item) => selectedAddOnIds.includes(item.id));
  const addOnsTotal = selectedAddOns.reduce((sum, item) => sum + item.price, 0);
  const basePrice = plan.price;
  const totalPrice = basePrice + addOnsTotal;

  // Razorpay Standard Web Checkout Handler
  const handlePayWithRazorpay = async (e: React.MouseEvent) => {
    e.preventDefault();
    setValidationError(null);
    setRazorpayError(null);

    const trimmedName = clientName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setValidationError('Please enter your full name to proceed with payment.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) {
      setValidationError('Please enter a valid email address.');
      return;
    }

    if (!plan || totalPrice <= 0) {
      setValidationError('A valid package and investment amount are required.');
      return;
    }

    if (!humanVerification._challengeToken || !humanVerification._challengeAnswer.trim()) {
      setValidationError('Please complete the human verification question before proceeding.');
      return;
    }

    setIsProcessingRazorpay(true);

    try {
      await launchRazorpayCheckout({
        amountInRupees: totalPrice,
        packageName: plan.name,
        planCategory: plan.category,
        clientName: trimmedName,
        email: trimmedEmail,
        phone: phone.trim() || undefined,
        description: `Tech Base Axis - ${plan.name} Architecture Package`,
        onSuccess: async (paymentData) => {
          setIsProcessingRazorpay(false);

          const formattedTotalPrice = `₹${totalPrice.toLocaleString('en-IN')}`;
          const periodStr = plan.period || '';

          const paidInquiry: ClientInquiry = {
            id: paymentData.orderId || `inq-${Date.now().toString().slice(-4)}`,
            clientName: trimmedName,
            email: trimmedEmail,
            phone: phone.trim() || '',
            company: 'Direct Package Booking',
            projectType: plan.name,
            selectedPackage: `${plan.name} (${formattedTotalPrice})`,
            budgetRange: formattedTotalPrice,
            timeline: plan.period?.includes('month') ? 'Monthly Retainer' : 'Milestone Project',
            addOns: selectedAddOns.map((a) => a.name),
            basePrice: basePrice,
            totalPrice: totalPrice,
            details: `[VERIFIED RAZORPAY PAYMENT] Plan: ${plan.name}. Amount Paid: ${formattedTotalPrice}${periodStr ? ' ' + periodStr : ''}. Razorpay Payment ID: ${paymentData.paymentId}. Order ID: ${paymentData.orderId}. Phone: ${phone.trim() || 'N/A'}.`,
            createdAt: new Date().toISOString(),
            status: 'New',
            priority: 'High',
            notes: notes.trim() || undefined,
            eventType: 'payment_success',
            ...(plan.category ? { planCategory: plan.category, planTerm: plan.term || 'monthly', planDecision: 'pending' as const } : {}),
            paymentId: paymentData.paymentId,
            orderId: paymentData.orderId,
            paymentStatus: 'paid',
            paymentMethod: 'Razorpay Standard Checkout'
          };

          try {
            if (trimmedEmail) {
              localStorage.setItem('tba_client_email', trimmedEmail.toLowerCase());
            }
          } catch (_) {}

          const saveResult = await submitVerifiedInquiryToCloud(paidInquiry, humanVerification).catch(() => ({
            ok: false,
            error: undefined,
            notifyProof: undefined
          }));
          if (saveResult.ok) {
            Promise.resolve(onConfirmBooking(paidInquiry)).catch(() => {});
          }
          if (saveResult.ok && !paymentData.verifyResponse?.notification) {
            dispatchNotifyAdmin({
              eventType: 'payment_success',
              eventId: paymentData.paymentId,
              idempotencyKey: `payment:${paymentData.paymentId}`,
              _notifyProof: saveResult.notifyProof,
              planCategory: plan.category,
              clientId: paidInquiry.id,
              clientName: trimmedName,
              clientEmail: trimmedEmail,
              email: trimmedEmail,
              clientPhone: phone.trim() || '',
              phone: phone.trim() || '',
              packageName: plan.name,
              packagePrice: totalPrice,
              totalPrice: totalPrice,
              amount: totalPrice,
              paymentId: paymentData.paymentId,
              orderId: paymentData.orderId,
              bookingId: paidInquiry.id,
              details: paidInquiry.details,
              notes: notes.trim() || undefined,
              timestamp: paidInquiry.createdAt
            }).catch(() => {});
          }
          setConfirmedInquiry(paidInquiry);
        },
        onDismiss: () => {
          setIsProcessingRazorpay(false);
        },
        onFailure: (err) => {
          setIsProcessingRazorpay(false);
          setRazorpayError(err.description || 'Payment was declined or cancelled.');
          if (err.paymentLinkUrl) {
            setFallbackPaymentLink(err.paymentLinkUrl);
          }
        }
      });
    } catch (err: any) {
      setIsProcessingRazorpay(false);
      const rawMsg = err?.message || '';
      const friendlyMsg = rawMsg.includes('JSON') || rawMsg.includes('Unexpected')
        ? 'Could not connect to payment order service. You can retry Razorpay or pay instantly with Direct UPI QR.'
        : (rawMsg || 'Unable to open Razorpay payment gateway.');
      setRazorpayError(friendlyMsg);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    // STEP 1: Strict validation of required booking information
    const trimmedName = clientName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setValidationError('Please enter your full name to book.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) {
      setValidationError('Please enter a valid email address.');
      return;
    }

    if (!plan || totalPrice <= 0) {
      setValidationError('A valid package and investment amount are required.');
      return;
    }

    if (!humanVerification._challengeToken || !humanVerification._challengeAnswer.trim()) {
      setValidationError('Please complete the human verification question to confirm booking.');
      return;
    }

    // STEP 2: Prepare locked payment order data
    const periodStr = plan.period || '';
    const formattedBasePrice = `₹${basePrice.toLocaleString('en-IN')}`;
    const formattedTotalPrice = `₹${totalPrice.toLocaleString('en-IN')}`;
    const addOnNames = selectedAddOns.map((a) => `${a.name} (+₹${a.price.toLocaleString('en-IN')})`);
    const addOnSummary = addOnNames.length > 0 
      ? ` | Extra Add-ons (${addOnNames.length}): ${addOnNames.join(', ')}`
      : ' | No Extra Add-ons';

    const bookingEventType: 'maintenance_booking' | 'package_booking' =
      plan.category === 'maintenance' ? 'maintenance_booking' : 'package_booking';

    const orderData: PaymentOrderData = {
      bookingId: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      clientName: trimmedName,
      email: trimmedEmail,
      phone: phone.trim() || undefined,
      packageName: plan.name,
      packagePrice: basePrice,
      totalPrice: totalPrice,
      addOns: selectedAddOns.map((a) => a.name),
      details: `[${plan.category === 'maintenance' ? 'MAINTENANCE PACKAGE BOOKING' : 'PACKAGE BOOKING'}] Plan: ${plan.name} (Base: ${formattedBasePrice}). Total: ${formattedTotalPrice}${periodStr ? ' ' + periodStr : ''}.${addOnSummary}. ${phone ? `WhatsApp/Phone: ${phone}. ` : ''}${notes ? `Notes: ${notes}` : ''}`,
      notes: notes.trim() || undefined,
      period: plan.period,
      planCategory: plan.category
    };

    // STEP 3: Save new inquiry first and confirm persistence before triggering admin notifications
    const newBookingInquiry: ClientInquiry = {
      id: orderData.bookingId,
      clientName: trimmedName,
      email: trimmedEmail,
      phone: phone.trim() || '',
      company: 'Direct Package Booking',
      projectType: plan.name,
      selectedPackage: `${plan.name} (${formattedTotalPrice})`,
      budgetRange: formattedTotalPrice,
      timeline: plan.period?.includes('month') ? 'Monthly Retainer' : 'Milestone Project',
      addOns: selectedAddOns.map((a) => a.name),
      basePrice: basePrice,
      totalPrice: totalPrice,
      details: orderData.details,
      createdAt: new Date().toISOString(),
      status: 'New',
      priority: 'High',
      notes: notes.trim() || undefined,
      eventType: bookingEventType,
      orderId: orderData.bookingId,
      ...(plan.category ? { planCategory: plan.category, planTerm: plan.term || 'monthly', planDecision: 'pending' as const } : {})
    };

    setIsSubmitting(true);
    const saveRes = await submitVerifiedInquiryToCloud(newBookingInquiry, humanVerification).catch(() => ({
      ok: false,
      error: 'Unable to verify booking right now. Please try again.',
      notifyProof: undefined
    }));
    setIsSubmitting(false);

    if (!saveRes.ok) {
      setValidationError(saveRes.error || 'Human verification failed. Please try again.');
      setChallengeResetKey((k) => k + 1);
      return;
    }

    const savedToDb = true;
    Promise.resolve(onConfirmBooking(newBookingInquiry)).catch(() => {});

    try {
      if (trimmedEmail) {
        localStorage.setItem('tba_client_email', trimmedEmail.toLowerCase());
      }
    } catch (_) {}

    if (savedToDb) {
      dispatchNotifyAdmin({
        eventType: bookingEventType,
        eventId: orderData.bookingId,
        idempotencyKey: `${bookingEventType}:${orderData.bookingId}`,
        _notifyProof: saveRes.notifyProof,
        planCategory: plan.category,
        clientId: orderData.bookingId,
        clientName: trimmedName,
        clientEmail: trimmedEmail,
        email: trimmedEmail,
        clientPhone: phone.trim() || '',
        phone: phone.trim() || '',
        packageName: plan.name,
        packagePrice: totalPrice,
        totalPrice: totalPrice,
        bookingId: orderData.bookingId,
        details: orderData.details,
        notes: notes.trim() || undefined,
        timestamp: newBookingInquiry.createdAt
      }).catch((err) => console.warn('[Admin Notify] Package booking alert notice:', err));
    }

    // STEP 4: Open professional UPI Payment Page
    setPaymentOrder({ ...orderData, notifyProof: saveRes.notifyProof });
  };

  const modalContent = (
    <div
      ref={scrollRef}
      className="fixed inset-0 z-[100] bg-[#0b0c10] overflow-y-auto overscroll-contain animate-in fade-in duration-200"
    >
      {/* Ambient crimson glow */}
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[28rem] max-w-full h-48 bg-[#e61e2b]/15 rounded-full blur-[90px]" />

      <div className="relative mx-auto w-full max-w-3xl min-h-full px-4 sm:px-8 pb-10 text-neutral-100" onClick={(e) => e.stopPropagation()}>
        {/* Sticky top bar: page switch + close */}
        <div className="sticky top-0 z-20 -mx-4 sm:-mx-8 px-4 sm:px-8 py-3 mb-4 bg-[#0b0c10]/95 backdrop-blur border-b border-neutral-800/80 flex items-center justify-between gap-3">
          {confirmedInquiry ? (
            <span className="text-xs font-mono text-neutral-400">Booking confirmed</span>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => goTo('details')}
                className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 border transition-all cursor-pointer active:scale-95 ${
                  view === 'details'
                    ? 'bg-gradient-to-r from-red-600 to-red-700 text-white border-red-500/50 shadow-md shadow-red-600/25'
                    : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:border-red-500/50'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Booking Details</span>
              </button>
              <button
                type="button"
                onClick={() => goTo('addons')}
                className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 border transition-all cursor-pointer active:scale-95 ${
                  view === 'addons'
                    ? 'bg-gradient-to-r from-red-600 to-red-700 text-white border-red-500/50 shadow-md shadow-red-600/25'
                    : 'bg-neutral-900 text-neutral-300 border-neutral-700 hover:border-red-500/50'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add-ons</span>
                {selectedAddOns.length > 0 && (
                  <span className="px-1.5 rounded bg-black/40 border border-white/10 text-[10px]">{selectedAddOns.length}</span>
                )}
              </button>
            </div>
          )}

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-neutral-900/90 hover:bg-neutral-800 text-neutral-400 hover:text-white transition-colors cursor-pointer border border-neutral-800 active:scale-95"
            aria-label="Close booking page"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {confirmedInquiry ? (
          /* STATE: BOOKING / PAYMENT CONFIRMED SCREEN */
          (() => {
            const isPaid = confirmedInquiry.paymentStatus === 'paid';
            const particleAngles = [0, 45, 90, 135, 180, 225, 270, 315];

            return (
              <motion.div
                key={confirmedInquiry.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.25 }}
                className="text-center py-5 space-y-6"
              >
                {/* Animated Payment Confirmation Seal + Motion Particles */}
                <div className="relative flex items-center justify-center w-28 h-28 mx-auto">
                  {/* Ambient Breathing Halo */}
                  <motion.div
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{
                      scale: [0.92, 1.22, 0.96],
                      opacity: [0.4, 0.72, 0.4],
                    }}
                    transition={{
                      duration: 2.8,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className={`absolute inset-2 rounded-full blur-xl pointer-events-none ${
                      isPaid ? 'bg-emerald-500/30' : 'bg-[#e61e2b]/30'
                    }`}
                  />

                  {/* Expanding Shockwave Ripple 1 */}
                  <motion.div
                    initial={{ scale: 0.6, opacity: 0.9 }}
                    animate={{ scale: 1.95, opacity: 0 }}
                    transition={{ duration: 1.25, ease: [0.16, 1, 0.3, 1] }}
                    className={`absolute inset-3 rounded-2xl border-2 pointer-events-none ${
                      isPaid ? 'border-emerald-400/70' : 'border-red-500/70'
                    }`}
                  />

                  {/* Repeating Subtle Radar Pulse */}
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: [0.85, 1.75], opacity: [0.55, 0] }}
                    transition={{
                      duration: 1.8,
                      delay: 0.45,
                      repeat: Infinity,
                      repeatDelay: 1.2,
                      ease: 'easeOut',
                    }}
                    className={`absolute inset-4 rounded-2xl border pointer-events-none ${
                      isPaid ? 'border-emerald-400/50' : 'border-red-500/50'
                    }`}
                  />

                  {/* Celebratory Radial Motion Particles */}
                  {particleAngles.map((deg, idx) => {
                    const rad = (deg * Math.PI) / 180;
                    const dist = idx % 2 === 0 ? 54 : 44;
                    return (
                      <motion.span
                        key={deg}
                        initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
                        animate={{
                          x: Math.cos(rad) * dist,
                          y: Math.sin(rad) * dist,
                          scale: [0, 1.2, 0],
                          opacity: [0, 1, 0],
                        }}
                        transition={{
                          duration: 0.85,
                          delay: 0.14 + idx * 0.025,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={`absolute w-1.5 h-1.5 rounded-full pointer-events-none ${
                          isPaid
                            ? idx % 2 === 0
                              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                              : 'bg-[#ff4d5a] shadow-[0_0_8px_rgba(255,77,90,0.9)]'
                            : 'bg-[#ff4d5a] shadow-[0_0_8px_rgba(255,77,90,0.9)]'
                        }`}
                      />
                    );
                  })}

                  {/* Spring Verification Seal with Shimmer & Hand-Drawn Checkmark */}
                  <motion.div
                    initial={{ scale: 0.25, rotate: -18, opacity: 0 }}
                    animate={{ scale: 1, rotate: 0, opacity: 1 }}
                    transition={{
                      type: 'spring',
                      stiffness: 280,
                      damping: 16,
                      mass: 0.9,
                    }}
                    className={`relative overflow-hidden w-20 h-20 rounded-2xl border flex items-center justify-center shadow-2xl ${
                      isPaid
                        ? 'bg-gradient-to-br from-emerald-950/90 via-neutral-950 to-emerald-900/40 border-emerald-500/60 text-emerald-400 shadow-emerald-500/25'
                        : 'bg-gradient-to-br from-red-950/80 via-neutral-950 to-red-900/40 border-red-600/50 text-[#ff4d5a] shadow-red-600/25'
                    }`}
                  >
                    {/* Specular Diagonal Shimmer */}
                    <motion.div
                      initial={{ x: '-140%' }}
                      animate={{ x: '240%' }}
                      transition={{
                        duration: 0.85,
                        delay: 0.45,
                        repeat: Infinity,
                        repeatDelay: 3.5,
                        ease: 'easeInOut',
                      }}
                      className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/20 to-transparent -skew-x-12"
                    />

                    {/* Animated Checkmark SVG */}
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      className="w-10 h-10 relative z-10"
                      aria-hidden="true"
                    >
                      <motion.circle
                        cx="12"
                        cy="12"
                        r="9.5"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        initial={{ pathLength: 0, opacity: 0.3 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{ duration: 0.5, delay: 0.12, ease: 'easeOut' }}
                      />
                      <motion.path
                        d="M8.5 12.4L10.9 14.8L15.8 9.6"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{
                          duration: 0.42,
                          delay: 0.34,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                      />
                    </svg>
                  </motion.div>
                </div>

                {/* Staggered Status Pill, Title & Description */}
                <div className="space-y-2.5">
                  <motion.div
                    initial={{ opacity: 0, y: 12, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.24, ease: 'easeOut' }}
                    className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-mono border ${
                      isPaid
                        ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.18)]'
                        : 'bg-red-950/70 text-red-300 border-red-600/40'
                    }`}
                  >
                    <span className="relative flex h-2 w-2">
                      <span
                        className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                          isPaid ? 'bg-emerald-400' : 'bg-[#e61e2b]'
                        }`}
                      />
                      <span
                        className={`relative inline-flex rounded-full h-2 w-2 ${
                          isPaid ? 'bg-emerald-400' : 'bg-[#e61e2b]'
                        }`}
                      />
                    </span>
                    <ShieldCheck
                      className={`w-3.5 h-3.5 ${isPaid ? 'text-emerald-400' : 'text-[#e61e2b]'}`}
                    />
                    <span>
                      {isPaid ? 'PAYMENT CONFIRMED & VERIFIED' : 'BOOKING REGISTERED & LOGGED'}
                    </span>
                  </motion.div>

                  <motion.h3
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.32, ease: [0.22, 1, 0.36, 1] }}
                    className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
                  >
                    {isPaid ? 'Payment Confirmed!' : 'Package Booking Confirmed!'}
                  </motion.h3>

                  <motion.p
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.4 }}
                    className="text-sm text-neutral-300 max-w-sm mx-auto leading-relaxed"
                  >
                    Thank you, <span className="text-white font-semibold">{confirmedInquiry.clientName}</span>. Your {isPaid ? 'payment & booking' : 'booking'} for <span className="text-[#ff4d5a] font-semibold">{plan.name}</span> with configured add-ons has been saved.
                  </motion.p>
                </div>

                {/* Booking Details Card */}
                <motion.div
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.45, delay: 0.48, ease: [0.22, 1, 0.36, 1] }}
                  className="p-4 rounded-xl bg-neutral-900/80 border border-neutral-800 text-left space-y-2.5 text-xs font-mono"
                >
                  <div className="flex justify-between items-center text-neutral-400">
                    <span>Reference ID:</span>
                    <span className="text-[#e61e2b] font-bold">#{confirmedInquiry.id}</span>
                  </div>
                  <div className="flex justify-between items-center text-neutral-400">
                    <span>Package Plan:</span>
                    <span className="text-white font-semibold">{plan.name}</span>
                  </div>
                  <div className="flex justify-between items-center text-neutral-400">
                    <span>Base Package:</span>
                    <span className="text-neutral-200">₹{basePrice.toLocaleString('en-IN')}</span>
                  </div>

                  {selectedAddOns.length > 0 && (
                    <div className="pt-1.5 pb-1 border-t border-neutral-800/80">
                      <div className="flex justify-between items-center text-neutral-400 mb-1.5">
                        <span>Selected Add-ons ({selectedAddOns.length}):</span>
                        <span className="text-[#ff4d5a] font-semibold">+₹{addOnsTotal.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {selectedAddOns.map((item) => (
                          <span key={item.id} className="px-2 py-0.5 rounded text-[11px] bg-red-950/50 text-red-300 border border-red-600/30 flex items-center gap-1">
                            <span className="text-[#e61e2b]">✓</span> {item.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-between items-center text-white pt-2 border-t border-neutral-800 font-bold text-sm">
                    <span>Total Investment:</span>
                    <span className="text-[#ff4d5a]">₹{totalPrice.toLocaleString('en-IN')} {plan.period}</span>
                  </div>

                  <div className="flex justify-between items-center text-neutral-400 pt-1 border-t border-neutral-800">
                    <span>Client Email:</span>
                    <span className="text-neutral-200">{confirmedInquiry.email}</span>
                  </div>
                  {confirmedInquiry.paymentId && (
                    <div className="flex justify-between items-center text-emerald-400 pt-1 border-t border-neutral-800">
                      <span>Razorpay Payment ID:</span>
                      <span className="font-bold font-mono text-emerald-300">{confirmedInquiry.paymentId}</span>
                    </div>
                  )}
                  {confirmedInquiry.paymentMethod && (
                    <div className="flex justify-between items-center text-neutral-400">
                      <span>Payment Gateway:</span>
                      <span className="text-white font-semibold">{confirmedInquiry.paymentMethod}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-neutral-400">
                    <span>System Status:</span>
                    <span className="text-emerald-400 font-bold flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      {confirmedInquiry.paymentStatus === 'paid' ? 'Payment Verified & Confirmed' : 'Active in Client Inquiries'}
                    </span>
                  </div>
                </motion.div>

                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.56 }}
                  className="text-xs text-neutral-400 font-mono"
                >
                  A high-priority alert has been dispatched to Bikram Ghosh. Feasibility review and kickoff details will be sent to your email.
                </motion.p>

                {/* Action Buttons */}
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.62 }}
                  className="flex items-center justify-center pt-2"
                >
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full sm:w-auto px-7 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-mono text-xs font-semibold transition-colors cursor-pointer active:scale-95 shadow-sm"
                  >
                    Done
                  </button>
                </motion.div>
              </motion.div>
            );
          })()
        ) : (
          /* STATE: ADD-ONS CUSTOMIZATION & CONFIRM BOOKING */
          <div className="space-y-4">
            {view === 'details' && (
            <>
            {/* Header with Professional Theme Badges */}
            <div>
              <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Package Customization &amp; Extra Add-ons
              </h3>
              <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                Enter your details below to book. Want more? Click <span className="text-white font-semibold">"Add-ons"</span> to include extra modules (Cloud Storage, Authentication, etc.).
              </p>
            </div>

            {/* Base Plan Summary Bar (Dual-column Obsidian Card with zero text-wrap glitches) */}
            <div className="p-3 sm:p-4 rounded-xl bg-gradient-to-r from-neutral-900/90 to-neutral-950/90 border border-neutral-800/90 grid grid-cols-2 gap-3 divide-x divide-neutral-800/80 shadow-sm">
              <div className="pr-2">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                  Base Plan Price
                </div>
                <div className="text-base sm:text-xl font-extrabold text-white font-mono mt-0.5">
                  ₹{basePrice.toLocaleString('en-IN')}
                  <span className="text-[11px] font-normal text-neutral-400 ml-1.5 block sm:inline">
                    {plan.period}
                  </span>
                </div>
              </div>

              <div className="pl-3 sm:pl-4">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                  Configured Add-ons
                </div>
                <div className="text-xs sm:text-sm font-bold font-mono mt-1 text-white">
                  {selectedAddOns.length > 0 ? (
                    <span className="text-[#ff4d5a] flex items-center gap-1.5">
                      <span className="px-1.5 py-0.2 rounded bg-red-950/70 border border-red-600/40 text-[10px] text-white">
                        +{selectedAddOns.length}
                      </span>
                      <span>(+₹{addOnsTotal.toLocaleString('en-IN')})</span>
                    </span>
                  ) : (
                    <span className="text-neutral-500 font-normal">None selected</span>
                  )}
                </div>
              </div>
            </div>

            {/* Booking Form Details */}
            <form onSubmit={handleSubmit} className="space-y-3.5 pt-2 border-t border-neutral-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Your Full Name <span className="text-[#e61e2b]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full px-3.5 py-2.5 leading-normal rounded-xl bg-neutral-950/90 border border-neutral-800 focus:border-[#e61e2b] focus:ring-1 focus:ring-[#e61e2b]/40 focus:outline-none text-xs sm:text-sm text-white transition-colors font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Work Email <span className="text-[#e61e2b]">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 leading-normal rounded-xl bg-neutral-950/90 border border-neutral-800 focus:border-[#e61e2b] focus:ring-1 focus:ring-[#e61e2b]/40 focus:outline-none text-xs sm:text-sm text-white transition-colors font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    WhatsApp / Phone <span className="text-neutral-500">(Optional)</span>
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 leading-normal rounded-xl bg-neutral-950/90 border border-neutral-800 focus:border-[#e61e2b] focus:ring-1 focus:ring-[#e61e2b]/40 focus:outline-none text-xs sm:text-sm text-white transition-colors font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">
                    Special Requirements <span className="text-neutral-500">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 leading-normal rounded-xl bg-neutral-950/90 border border-neutral-800 focus:border-[#e61e2b] focus:ring-1 focus:ring-[#e61e2b]/40 focus:outline-none text-xs sm:text-sm text-white transition-colors font-mono"
                  />
                </div>
              </div>

              {/* Human Verification (blocks automated bot bookings) */}
              <HumanVerificationField
                resetKey={challengeResetKey}
                onChange={handleVerificationChange}
              />

              {/* Validation & Razorpay Error Feedback */}
              {validationError && (
                <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-600/70 text-rose-300 text-xs font-mono flex items-center gap-2 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}

              {razorpayError && (
                <div className="p-3.5 rounded-xl bg-rose-950/80 border border-rose-600/70 text-rose-300 text-xs font-mono space-y-2 animate-in fade-in">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{razorpayError}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-rose-900/60">
                    <span className="text-[11px] text-neutral-300">Quick Alternative: Pay directly via UPI QR:</span>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-[11px] font-mono cursor-pointer transition-colors shadow-sm"
                    >
                      Pay via Direct UPI QR →
                    </button>
                  </div>
                </div>
              )}

              {/* Direct Razorpay Hosted Portal fallback */}
              {fallbackPaymentLink && (
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-red-950/80 via-black to-red-950/60 border border-red-500/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-lg shadow-red-950/50 animate-in fade-in">
                  <div>
                    <div className="text-xs font-bold text-white font-mono flex items-center gap-1.5">
                      <Gem className="w-3.5 h-3.5 text-amber-400" />
                      <span>Razorpay Official Hosted Portal (rzp.io)</span>
                    </div>
                    <div className="text-[11px] text-neutral-300 font-mono mt-0.5">
                      Pay directly on Razorpay's verified portal to complete checkout
                    </div>
                  </div>
                  <a
                    href={fallbackPaymentLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-4 rounded-xl font-mono text-xs font-bold text-white bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer shrink-0"
                  >
                    <span>Open Razorpay Portal</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {/* Total Investment Card & Confirm Button (Clean Website Obsidian Theme) */}
              <div className="p-4 rounded-xl bg-neutral-950/90 border border-neutral-800 space-y-3 mt-2 shadow-inner">
                <div className="flex items-center justify-between text-xs font-mono text-neutral-400">
                  <span>Base Package ({plan.name}):</span>
                  <span className="text-neutral-200">₹{basePrice.toLocaleString('en-IN')}</span>
                </div>

                {selectedAddOns.length > 0 && (
                  <div className="flex items-center justify-between text-xs font-mono text-[#ff4d5a]">
                    <span>{selectedAddOns.length} Extra Add-on(s):</span>
                    <span>+₹{addOnsTotal.toLocaleString('en-IN')}</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t border-neutral-800/80">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                      Total Investment
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-white font-mono">
                      ₹{totalPrice.toLocaleString('en-IN')}
                      <span className="text-xs font-normal text-neutral-400 ml-1.5">
                        {plan.period}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    {/* Primary Button: Pay via Razorpay Standard Checkout */}
                    <button
                      id="razorpay-checkout-btn"
                      type="button"
                      onClick={handlePayWithRazorpay}
                      disabled={isProcessingRazorpay}
                      className="py-3 px-5 rounded-xl font-mono font-bold text-white text-xs sm:text-sm transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 shadow-[0_4px_25px_rgba(230,30,43,0.45)] border border-red-500/40 hover:scale-[1.02] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isProcessingRazorpay ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Connecting Razorpay...</span>
                        </>
                      ) : (
                        <>
                          <CreditCard className="w-4 h-4" />
                          <span>Pay Now</span>
                          <span className="text-[10px] uppercase font-normal bg-black/40 px-1.5 py-0.5 rounded border border-white/10 text-emerald-300 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-emerald-400" />
                            Cards &amp; UPI
                          </span>
                        </>
                      )}
                    </button>

                    {/* Book Now */}
                    <button
                      id="book-now-btn"
                      type="submit"
                      disabled={isProcessingRazorpay}
                      className="py-3 px-5 rounded-xl font-mono font-bold text-white text-xs sm:text-sm bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 border border-red-500/40 shadow-[0_4px_25px_rgba(230,30,43,0.45)] transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <span>Book Now</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>

            </>
            )}

            {view === 'addons' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">Extra Add-ons</h3>
                <p className="text-xs text-neutral-400 mt-1 leading-relaxed">Choose any extra modules you want with your plan. Your total updates as you add them.</p>
              </div>
            {/* Extra Add-ons Selection List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono uppercase tracking-wider text-neutral-300 font-bold">
                  <span>Available Engineering Add-ons</span>
                </label>
              </div>

              <div className="space-y-2">
                {addOnList.map((addon) => {
                  const isAdded = selectedAddOnIds.includes(addon.id);
                  const Icon = addon.icon;

                  return (
                    <div
                      key={addon.id}
                      className={`p-3 rounded-xl border transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isAdded
                          ? 'bg-red-950/20 border-red-600/50 shadow-[0_0_20px_rgba(230,30,43,0.12)]'
                          : 'bg-neutral-900/50 border-neutral-800/80 hover:border-neutral-700/80 hover:bg-neutral-900/80'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                          isAdded 
                            ? 'bg-gradient-to-br from-red-600 to-red-700 text-white shadow-md shadow-red-600/30' 
                            : 'bg-neutral-900 text-neutral-400 border border-neutral-800'
                        }`}>
                          <Icon className="w-4 h-4" />
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm font-semibold text-white">
                              {addon.name}
                            </span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-950 text-neutral-400 border border-neutral-800">
                              {addon.category}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-400 leading-relaxed mt-0.5 line-clamp-2">
                            {addon.description}
                          </p>
                        </div>
                      </div>

                      {/* Right side: Price & Add Button */}
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-neutral-800/80">
                        <div className="font-mono text-xs sm:text-sm font-bold text-white">
                          +₹{addon.price.toLocaleString('en-IN')}
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleAddOn(addon.id)}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                            isAdded
                              ? 'bg-gradient-to-r from-red-600 to-red-700 text-white shadow-md shadow-red-600/30 border border-red-500/50'
                              : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 hover:border-red-500/50'
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

              <div className="sticky bottom-0 -mx-4 sm:-mx-8 px-4 sm:px-8 py-3 bg-[#0b0c10]/95 backdrop-blur border-t border-neutral-800 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Total</div>
                  <div className="text-lg font-extrabold text-white font-mono">₹{totalPrice.toLocaleString('en-IN')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => goTo('details')}
                  className="py-3 px-5 rounded-xl font-mono font-bold text-white text-xs sm:text-sm bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 border border-red-500/40 shadow-[0_4px_25px_rgba(230,30,43,0.45)] cursor-pointer active:scale-95"
                >
                  Continue to Booking
                </button>
              </div>
            </div>
            )}
          </div>
        )}

        {/* Professional UPI Payment Modal - opens strictly after user clicks Confirm Booking and validates */}
        {paymentOrder && (
          <UpiPaymentModal
            isOpen={Boolean(paymentOrder)}
            order={paymentOrder}
            onClose={() => setPaymentOrder(null)}
            onPaymentSuccess={(confirmedInquiry) => {
              setPaymentOrder(null);
              setConfirmedInquiry(confirmedInquiry);
              Promise.resolve(onConfirmBooking(confirmedInquiry)).catch(() => {});
            }}
            onNavigate={(section) => {
              setPaymentOrder(null);
              onClose();
              onNavigate(section);
            }}
          />
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
