// Opens Razorpay Checkout for a server-created Razorpay order.
// The browser never decides whether an order is paid: the response is sent to verifyPayment,
// which checks the HMAC signature and re-fetches the payment from Razorpay server-side.
import type { RazorpayHandoff } from './api';
import { USE_EMULATORS } from './env';

export type PayResult =
  | { status: 'success'; response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string } }
  | { status: 'failed'; error: string }
  | { status: 'dismissed' };

declare global {
  interface Window { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void; on: (ev: string, cb: (r: { error?: { description?: string } }) => void) => void } }
}

let loader: Promise<void> | null = null;
function loadCheckoutJs() {
  if (window.Razorpay) return Promise.resolve();
  loader ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loader = null; reject(new Error('Could not load Razorpay. Check your connection and try again.')); };
    document.head.appendChild(s);
  });
  return loader;
}

/** True only when running against the local emulators with the emulator key id. */
export const isEmulatorGateway = (h: RazorpayHandoff) => USE_EMULATORS && h.keyId === 'rzp_test_emulator';

export async function payWithRazorpay(h: RazorpayHandoff, opts: { orderNumber: string; prefill?: { name?: string; email?: string; contact?: string } }): Promise<PayResult> {
  await loadCheckoutJs();
  return new Promise<PayResult>((resolve) => {
    let settled = false;
    let lastError = '';
    const done = (r: PayResult) => { if (!settled) { settled = true; resolve(r); } };
    const rzp = new window.Razorpay!({
      key: h.keyId,
      order_id: h.orderId,
      amount: h.amount,
      currency: h.currency,
      name: 'DATES',
      description: `Order ${opts.orderNumber}`,
      image: `${location.origin}/brand/dates-badge-256.png`,
      prefill: opts.prefill,
      theme: { color: '#0b0b0b' },
      handler: (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => done({ status: 'success', response }),
      modal: { ondismiss: () => done(lastError ? { status: 'failed', error: lastError } : { status: 'dismissed' }), confirm_close: true },
      retry: { enabled: true, max_count: 3 },
    });
    rzp.on('payment.failed', (r) => {
      // Razorpay keeps its modal open so the customer can retry; remember the reason in case they give up.
      lastError = r.error?.description ?? 'Payment failed';
    });
    rzp.open();
  });
}

/** Local development only: completes the payment against backend/scripts/mock-gateways.mjs (no real money, no real gateway). */
export async function simulateEmulatorPayment(h: RazorpayHandoff, outcome: 'success' | 'failure'): Promise<PayResult> {
  const base = import.meta.env.VITE_MOCK_RAZORPAY_BASE || 'http://127.0.0.1:7071';
  const r = await fetch(`${base}/simulate/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: h.orderId, outcome }) });
  const d = await r.json();
  if (d.failed) return { status: 'failed', error: d.error ?? 'Payment failed (simulated)' };
  if (!d.razorpay_signature) return { status: 'failed', error: d.error ?? 'Simulator error' };
  return { status: 'success', response: { razorpay_order_id: d.razorpay_order_id, razorpay_payment_id: d.razorpay_payment_id, razorpay_signature: d.razorpay_signature } };
}
