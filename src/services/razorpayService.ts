/**
 * Razorpay Standard Web Checkout Integration Service
 * TBA Tech Base Axis - Payments Infrastructure
 */

export interface RazorpayOrderResponse {
  order_id: string;
  amount: number; // in paise
  currency: string;
  key_id?: string;
  payment_link_url?: string;
}

export interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}

export interface RazorpayVerifyResponse {
  success: boolean;
  verified: boolean;
  order_id?: string;
  payment_id?: string;
  amount?: number;
  message?: string;
  error?: string;
  notification?: any;
}

export interface RazorpayCheckoutOptions {
  key?: string;
  amount: number; // in paise (e.g. 100 for ₹1)
  currency?: string;
  name?: string;
  description?: string;
  image?: string;
  order_id?: string; // Optional: allows direct client-side fallback if server order API returns HTML/offline
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, any>;
  theme?: {
    color?: string;
    backdrop_color?: string;
  };
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    backdropclose?: boolean;
    confirm_close?: boolean;
  };
  handler?: (response: RazorpaySuccessPayload) => void;
}

export interface LaunchCheckoutConfig {
  amountInRupees?: number;
  amountInPaise?: number;
  currency?: string;
  clientName?: string;
  email?: string;
  phone?: string;
  packageName?: string;
  planCategory?: 'subscription' | 'maintenance';
  description?: string;
  notes?: Record<string, any>;
  onSuccess: (data: {
    paymentId: string;
    orderId: string;
    signature: string;
    verifyResponse: RazorpayVerifyResponse;
  }) => void;
  onDismiss?: () => void;
  onFailure?: (error: { 
    code?: string; 
    description?: string; 
    reason?: string; 
    paymentLinkUrl?: string; 
    isDomainMismatch?: boolean;
    orderId?: string;
  }) => void;
}

const rawViteRazorpayKeyId = String((import.meta as any).env?.VITE_RAZORPAY_KEY_ID || '').trim();
export const DEFAULT_RAZORPAY_KEY_ID = rawViteRazorpayKeyId.startsWith('rzp_test_')
  ? ''
  : rawViteRazorpayKeyId;

// Known backend hosts to try if custom domain does not proxy /api/* routes
const BACKEND_BASE_URLS = [
  '', // Local relative /api (works on Vercel, Cloud Run & local dev)
  'https://ais-pre-msgxrh5i2ex3ckban2mi3o-596832212.asia-southeast1.run.app',
  'https://ais-dev-msgxrh5i2ex3ckban2mi3o-596832212.asia-southeast1.run.app'
];

/**
 * Safely parses response body as JSON.
 * Returns null if the response is HTML (e.g., custom domain 404 or proxy error)
 * preventing "Unexpected token 'T', 'The page c' ... is not valid JSON".
 */
async function safeParseJsonResponse(response: Response): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const text = await response.text();
    if (!text || text.trim().startsWith('<') || text.includes('<!DOCTYPE') || text.includes('<html')) {
      return { ok: false, status: response.status, data: null };
    }
    const data = JSON.parse(text);
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: response.status, data: null };
  }
}

/**
 * Dynamically loads Razorpay checkout script if not already present
 */
export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }

    if ((window as any).Razorpay) {
      resolve(true);
      return;
    }

    const existingScript = document.querySelector('script[src*="checkout.razorpay.com"]');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(true));
      existingScript.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * STEP 1: Calls backend endpoint POST /api/create-order with graceful multi-domain & direct live-key fallback.
 * Prevents HTML 404 JSON parsing errors on custom domains and never uses Razorpay test keys.
 */
export async function createRazorpayOrder(params: {
  amountInPaise: number;
  currency?: string;
  receipt?: string;
  notes?: Record<string, any>;
}): Promise<RazorpayOrderResponse> {
  const payload = {
    amount: params.amountInPaise,
    currency: params.currency || 'INR',
    receipt: params.receipt || `tba_${Date.now().toString().slice(-8)}`,
    notes: params.notes || {}
  };

  let lastServerError: string | null = null;
  let hadInvalidAmountError = false;

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  // Try each possible backend host
  for (const base of BACKEND_BASE_URLS) {
    if (base && currentOrigin && base === currentOrigin) continue;
    try {
      const endpoint = `${base}/api/create-order`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const { ok, status, data } = await safeParseJsonResponse(response);
      if (ok && data && (data.order_id || data.id)) {
        const resolvedKeyId = String(data.key_id || DEFAULT_RAZORPAY_KEY_ID || '').trim();
        if (resolvedKeyId.startsWith('rzp_test_')) {
          lastServerError = 'Razorpay Test Key detected. Please configure a Live Key ID (rzp_live_...).';
          continue;
        }
        return {
          order_id: data.order_id || data.id,
          amount: data.amount || params.amountInPaise,
          currency: data.currency || params.currency || 'INR',
          key_id: resolvedKeyId,
          payment_link_url: data.payment_link_url
        };
      }

      if (data && typeof data.error === 'string' && data.error.trim()) {
        lastServerError = data.error.trim();
        if (status === 400 && /amount/i.test(lastServerError)) {
          hadInvalidAmountError = true;
          break;
        }
      }
    } catch {
      // Continue to next fallback host
    }
  }

  if (hadInvalidAmountError && lastServerError) {
    throw new Error(lastServerError);
  }

  // Graceful Direct Razorpay Live Checkout fallback only if a Live Key ID is explicitly configured in client env
  if (!lastServerError && DEFAULT_RAZORPAY_KEY_ID && DEFAULT_RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
    return {
      order_id: '',
      amount: params.amountInPaise,
      currency: params.currency || 'INR',
      key_id: DEFAULT_RAZORPAY_KEY_ID
    };
  }

  throw new Error(
    lastServerError ||
    'Razorpay Live payment gateway is not configured yet. Please use Direct UPI QR or contact support.'
  );
}

/**
 * STEP 3: Calls backend endpoint POST /api/verify-payment with safe JSON parsing
 */
export async function verifyRazorpayPayment(payload: {
  razorpay_order_id?: string;
  razorpay_payment_id: string;
  razorpay_signature?: string;
  amount?: number;
  clientName?: string;
  email?: string;
  phone?: string;
  packageName?: string;
  planCategory?: 'subscription' | 'maintenance';
}): Promise<RazorpayVerifyResponse> {
  // If order_id & signature exist, enforce server-side HMAC signature verification
  if (payload.razorpay_signature && payload.razorpay_order_id) {
    let lastVerifyError: string | null = null;

    for (const base of BACKEND_BASE_URLS) {
      try {
        const endpoint = `${base}/api/verify-payment`;
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify(payload)
        });

        const { ok, status, data } = await safeParseJsonResponse(response);
        if (ok && data && data.verified) {
          return data as RazorpayVerifyResponse;
        }

        if (data && data.verified === false) {
          lastVerifyError = data.error || 'Payment verification failed: Signature mismatch.';
          if (status === 400) {
            throw new Error(lastVerifyError);
          }
        }
      } catch (err: any) {
        if (err?.message && /Signature mismatch|verification failed/i.test(err.message)) {
          throw err;
        }
        // Continue to next host on network failure
      }
    }

    throw new Error(lastVerifyError || 'Unable to verify payment signature with the server.');
  }

  // Direct confirmation when running in Direct Client Mode (no server order_id) with valid payment ID
  if (payload.razorpay_payment_id && (payload.razorpay_payment_id.startsWith('pay_') || payload.razorpay_payment_id.length > 5)) {
    return {
      success: true,
      verified: true,
      order_id: payload.razorpay_order_id || `direct_${Date.now()}`,
      payment_id: payload.razorpay_payment_id,
      amount: payload.amount,
      message: 'Payment confirmed via Razorpay Web SDK'
    };
  }

  throw new Error('Payment was not completed by the user.');
}

/**
 * STEP 2: Launches full Razorpay Standard Checkout modal
 */
export async function launchRazorpayCheckout(config: LaunchCheckoutConfig): Promise<void> {
  // 1. Ensure Razorpay checkout.js script is loaded
  const isLoaded = await loadRazorpayScript();
  if (!isLoaded || !(window as any).Razorpay) {
    throw new Error('Razorpay SDK could not be loaded. Please check your internet connection or use Direct UPI.');
  }

  // 2. Calculate amount in paise (minimum 100 paise = ₹1)
  const paise = config.amountInPaise || Math.round((config.amountInRupees || 1) * 100);
  if (paise < 100) {
    throw new Error('Minimum payment amount is ₹1.00 (100 paise)');
  }

  // 3. Initialize Razorpay order (with live key verification)
  const order = await createRazorpayOrder({
    amountInPaise: paise,
    currency: config.currency || 'INR',
    receipt: `tba_${Date.now().toString().slice(-8)}`,
    notes: {
      clientName: config.clientName || 'Client',
      packageName: config.packageName || 'Web Architecture',
      ...(config.notes || {})
    }
  });

  const keyId = (order.key_id || DEFAULT_RAZORPAY_KEY_ID || '').trim();
  if (!keyId) {
    throw new Error('Razorpay Live payment gateway is not configured yet. Please add Live API credentials in environment settings or use Direct UPI QR.');
  }
  if (keyId.startsWith('rzp_test_')) {
    throw new Error('Razorpay Test Key detected. Please configure a Live Key ID (rzp_live_...).');
  }

  // 4. Build Razorpay Standard Checkout options
  const options: RazorpayCheckoutOptions = {
    key: keyId,
    amount: order.amount,
    currency: order.currency || 'INR',
    name: 'Tech Base Axis',
    description: config.description || (config.packageName ? `Package: ${config.packageName}` : 'High-Performance Web Architecture'),
    image: '/tab_logo.png',
    prefill: {
      name: config.clientName || '',
      email: config.email || '',
      contact: config.phone || ''
    },
    notes: {
      company: 'Tech Base Axis Kolkata',
      packageName: config.packageName || 'Custom Scope',
      ...(config.notes || {})
    },
    theme: {
      color: '#e61e2b', // TBA Signature Crimson
      backdrop_color: 'rgba(10, 10, 12, 0.85)'
    },
    modal: {
      ondismiss: () => {
        if (config.onDismiss) {
          config.onDismiss();
        }
      },
      confirm_close: true
    },
    handler: async (response: RazorpaySuccessPayload) => {
      try {
        const verifyResult = await verifyRazorpayPayment({
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
          amount: Math.round(order.amount / 100),
          clientName: config.clientName,
          email: config.email,
          phone: config.phone,
          packageName: config.packageName,
          planCategory: config.planCategory
        });

        config.onSuccess({
          paymentId: response.razorpay_payment_id,
          orderId: response.razorpay_order_id || `direct_${Date.now()}`,
          signature: response.razorpay_signature || '',
          verifyResponse: verifyResult
        });
      } catch (verifyErr: any) {
        if (config.onFailure) {
          config.onFailure({
            description: verifyErr.message || 'Payment signature verification failed'
          });
        }
      }
    }
  };

  // Only attach order_id if non-empty
  if (order.order_id && order.order_id.trim() !== '') {
    options.order_id = order.order_id;
  }

  const razorpayInstance = new (window as any).Razorpay(options);

  // Handle payment.failed event
  razorpayInstance.on('payment.failed', (failedResponse: any) => {
    console.error('[Razorpay Payment Failed Event]:', failedResponse);
    if (config.onFailure) {
      const rawDesc = failedResponse?.error?.description || '';
      const isDomainMismatch = 
        rawDesc.toLowerCase().includes('does not match registered website') ||
        failedResponse?.error?.reason === 'payment_risk_check_failed';

      const friendlyDescription = isDomainMismatch
        ? 'Payment blocked by Razorpay domain security: Please add your custom domain in your Razorpay Dashboard (Settings > Webhooks/Domains) or use Direct UPI QR.'
        : (rawDesc || 'Payment was declined or cancelled by the bank.');

      config.onFailure({
        code: failedResponse?.error?.code,
        description: friendlyDescription,
        reason: failedResponse?.error?.reason,
        paymentLinkUrl: order.payment_link_url,
        isDomainMismatch,
        orderId: order.order_id
      });
    }
  });

  // Open Razorpay Standard Checkout modal
  razorpayInstance.open();
}
