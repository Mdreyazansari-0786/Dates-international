import { createHmac, timingSafeEqual } from 'node:crypto';
import { cfg, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } from './core';

// Tests may point the client at a local mock gateway, but only inside the Firebase emulator.
const API = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.MOCK_RAZORPAY_BASE
  ? process.env.MOCK_RAZORPAY_BASE
  : 'https://api.razorpay.com/v1';

// A slow gateway must fail the request with an error well before the function's own 60 s timeout.
const OUTBOUND_TIMEOUT_MS = 20_000;

export const razorpayConfigured = () => Boolean(cfg(RAZORPAY_KEY_ID) && cfg(RAZORPAY_KEY_SECRET));
export const razorpayTestMode = () => cfg(RAZORPAY_KEY_ID).startsWith('rzp_test_');

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const auth = Buffer.from(`${cfg(RAZORPAY_KEY_ID)}:${cfg(RAZORPAY_KEY_SECRET)}`).toString('base64');
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (!res.ok) throw new Error(`Razorpay ${method} ${path} failed: ${json.error?.description || res.status}`);
  return json;
}

export interface RzpOrder { id: string; amount: number; currency: string; status: string; receipt: string }
export interface RzpPayment { id: string; order_id: string; amount: number; currency: string; status: string; method: string; captured: boolean; error_description?: string }
export interface RzpRefund { id: string; payment_id: string; amount: number; status: string }

export const createRazorpayOrder = (amount: number, receipt: string, notes: Record<string, string>) =>
  call<RzpOrder>('POST', '/orders', { amount, currency: 'INR', receipt, notes, payment_capture: 1 });
export const fetchPayment = (id: string) => call<RzpPayment>('GET', `/payments/${encodeURIComponent(id)}`);
export const fetchOrderPayments = (orderId: string) =>
  call<{ items: RzpPayment[] }>('GET', `/orders/${encodeURIComponent(orderId)}/payments`);
/** Capture an authorized payment (needed when the Razorpay account does not auto-capture). */
export const capturePayment = (id: string, amount: number) =>
  call<RzpPayment>('POST', `/payments/${encodeURIComponent(id)}/capture`, { amount, currency: 'INR' });
export const createRefund = (paymentId: string, amount: number, notes: Record<string, string>) =>
  call<RzpRefund>('POST', `/payments/${encodeURIComponent(paymentId)}/refund`, { amount, notes, speed: 'normal' });

function safeEqualHex(a: string, b: string) {
  const A = Buffer.from(a, 'utf8'), B = Buffer.from(b, 'utf8');
  return A.length === B.length && timingSafeEqual(A, B);
}

/** Checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, secret = cfg(RAZORPAY_KEY_SECRET)) {
  if (!secret) return false;
  const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqualHex(expected, signature);
}

/** Webhook signature: HMAC_SHA256(raw request body, webhook_secret). */
export function verifyWebhookSignature(rawBody: Buffer | string, signature: string, secret: string) {
  if (!secret || !signature) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
}
