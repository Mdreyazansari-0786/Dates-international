import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { z } from 'zod';
import {
  REGION, PAYMENT_SECRETS, SHIPPING_SECRETS, RAZORPAY_WEBHOOK_SECRET, RAZORPAY_KEY_ID,
  cfg, db, logger, parse, rateLimit, clientKey, requireAuth, getSettings,
} from './lib/core';
import {
  createOrderTx, transitionOrder, markOrderPaid, getOrder, priceCart, applyCoupon, ordersCol, releaseOrderStockTx,
} from './lib/orders';
import {
  razorpayConfigured, createRazorpayOrder, fetchPayment, fetchOrderPayments, verifyCheckoutSignature, verifyWebhookSignature,
} from './lib/razorpay';
import { getShippingProvider, estimateParcel } from './lib/shipping';
import {
  PINCODE_RE, PHONE_RE, EMAIL_RE, CUSTOMER_CANCELLABLE, computePricing, type Order,
} from '../../shared';

const cartItems = z.array(z.object({
  productId: z.string().min(1).max(120),
  variantId: z.string().min(1).max(120),
  qty: z.number().int().min(1).max(10),
})).min(1).max(30);

const address = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().regex(PHONE_RE, 'Enter a valid 10-digit Indian mobile number'),
  line1: z.string().trim().min(3).max(160),
  line2: z.string().trim().max(160).optional().default(''),
  landmark: z.string().trim().max(120).optional().default(''),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: z.string().trim().regex(PINCODE_RE, 'Enter a valid 6-digit PIN code'),
  country: z.literal('IN').default('IN'),
});

const createOrderSchema = z.object({
  items: cartItems,
  address,
  email: z.string().trim().regex(EMAIL_RE, 'Enter a valid email'),
  phone: z.string().trim().regex(PHONE_RE),
  shippingMethod: z.enum(['standard', 'express']),
  paymentMethod: z.enum(['razorpay', 'cod']),
  couponCode: z.string().trim().max(40).nullish(),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
});

async function expressAvailable(pincode: string, cod: boolean, units: number) {
  const sp = getShippingProvider();
  if (!sp.configured()) return false;
  try {
    const s = await sp.serviceability(pincode, estimateParcel([{ qty: units }]).weightKg, cod);
    return s.fastestDays != null && s.fastestDays <= 1;
  } catch (e) {
    logger.warn('serviceability check failed', e);
    return false;
  }
}

/** Public: PIN code serviceability + delivery options for the checkout page. */
export const checkServiceability = onCall({ region: REGION, secrets: SHIPPING_SECRETS }, async (req) => {
  await rateLimit(`svc_${clientKey(req)}`, 30, 60);
  const { pincode, cod, units } = parse(z.object({ pincode: z.string().regex(PINCODE_RE), cod: z.boolean().default(false), units: z.number().int().min(1).max(50).default(1) }), req.data);
  const sp = getShippingProvider();
  if (!sp.configured()) {
    return { configured: false, serviceable: null, express: false, fastestDays: null, couriers: [], message: 'Live courier check is not configured yet — standard delivery in 3–7 working days.' };
  }
  const s = await sp.serviceability(pincode, estimateParcel([{ qty: units }]).weightKg, cod);
  return {
    configured: true,
    serviceable: s.serviceable,
    express: s.fastestDays != null && s.fastestDays <= 1,
    fastestDays: s.fastestDays,
    codAvailable: s.couriers.some((c) => c.cod),
    couriers: s.couriers.slice(0, 5).map((c) => ({ name: c.name, etdDays: c.etdDays, etd: c.etd })),
    message: s.serviceable ? null : 'Sorry, we do not deliver to this PIN code yet.',
  };
});

/** Preview a coupon against the current bag. The order itself re-validates everything. */
export const validateCoupon = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`coupon_${auth.uid}`, 20, 60);
  const { code, items } = parse(z.object({ code: z.string().trim().min(2).max(40), items: cartItems }), req.data);
  const { lines } = await priceCart(items);
  const r = await applyCoupon(code, auth.uid, lines);
  return { code: r!.coupon.code, discount: r!.discount, description: r!.coupon.description ?? '' };
});

/** Quote: authoritative server-side totals for the checkout summary. */
export const quoteOrder = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`quote_${auth.uid}`, 60, 60);
  const input = parse(z.object({ items: cartItems, couponCode: z.string().trim().max(40).nullish(), shippingMethod: z.enum(['standard', 'express']), paymentMethod: z.enum(['razorpay', 'cod']) }), req.data);
  const settings = await getSettings();
  const { lines, variants } = await priceCart(input.items);
  let discount = 0, couponError: string | null = null;
  if (input.couponCode) {
    try { discount = (await applyCoupon(input.couponCode, auth.uid, lines))!.discount; }
    catch (e) { couponError = (e as Error).message; }
  }
  const pricing = computePricing(settings, lines, discount, input.shippingMethod, input.paymentMethod);
  const stockIssues = lines.filter((l) => (variants.get(l.variantId)?.stock ?? 0) < l.qty)
    .map((l) => ({ variantId: l.variantId, available: variants.get(l.variantId)?.stock ?? 0 }));
  return { pricing, couponError, stockIssues, codAllowed: pricing.total <= settings.codMaxOrderValue };
});

export const createOrder = onCall({ region: REGION, secrets: [...PAYMENT_SECRETS, ...SHIPPING_SECRETS] }, async (req) => {
  const auth = requireAuth(req);
  if (auth.token.firebase?.sign_in_provider === 'anonymous') throw new HttpsError('unauthenticated', 'Please sign in to place an order.');
  await rateLimit(`order_${auth.uid}`, 10, 60);
  const input = parse(createOrderSchema, req.data);
  if (input.paymentMethod === 'razorpay' && !razorpayConfigured())
    throw new HttpsError('failed-precondition', 'Online payment is not configured yet. Please choose Cash on Delivery.', { code: 'payments-not-configured' });

  const units = input.items.reduce((s, i) => s + i.qty, 0);
  const expressAllowed = input.shippingMethod === 'express' ? await expressAvailable(input.address.pincode, input.paymentMethod === 'cod', units) : false;
  const { order, duplicate } = await createOrderTx(auth.uid, input as Parameters<typeof createOrderTx>[1], { expressAllowed });

  if (order.paymentMethod === 'cod') {
    return { orderId: order.id, orderNumber: order.orderNumber, total: order.pricing.total, paymentMethod: 'cod', duplicate };
  }
  return { ...(await ensureRazorpayOrder(order)), duplicate };
});

async function ensureRazorpayOrder(order: Order) {
  let rzpId = order.razorpayOrderId;
  if (!rzpId) {
    try {
      const rzp = await createRazorpayOrder(order.pricing.total, order.orderNumber, { orderId: order.id, orderNumber: order.orderNumber });
      rzpId = rzp.id;
      await ordersCol().doc(order.id).update({ razorpayOrderId: rzpId, updatedAt: Date.now() });
    } catch (e) {
      logger.error('Razorpay order creation failed', { orderId: order.id, error: (e as Error).message });
      // Release the reservation so stock is not stuck behind a failed gateway call.
      await transitionOrder(order.id, 'payment_failed', 'system', { note: 'Payment gateway unavailable', releaseStock: 'release' });
      throw new HttpsError('unavailable', 'We could not reach the payment gateway. Your bag is safe — please try again.');
    }
  }
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    total: order.pricing.total,
    paymentMethod: 'razorpay' as const,
    razorpay: { keyId: cfg(RAZORPAY_KEY_ID), orderId: rzpId, amount: order.pricing.total, currency: 'INR' },
    prefill: { name: order.shippingAddress.name, email: order.email, contact: order.phone },
  };
}

/** Re-open the Razorpay checkout for an unpaid order (same Razorpay order, no new reservation). */
export const retryPayment = onCall({ region: REGION, secrets: PAYMENT_SECRETS }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`retry_${auth.uid}`, 10, 60);
  const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.data);
  const order = await getOrder(orderId);
  if (order.userId !== auth.uid) throw new HttpsError('permission-denied', 'Not your order.');
  if (order.status !== 'placed' || order.paymentMethod !== 'razorpay') throw new HttpsError('failed-precondition', 'This order is not awaiting payment.');
  return ensureRazorpayOrder(order);
});

/** Called by the browser after Razorpay checkout succeeds. Signature AND gateway status are verified server-side. */
export const verifyPayment = onCall({ region: REGION, secrets: PAYMENT_SECRETS }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`verify_${auth.uid}`, 20, 60);
  const d = parse(z.object({
    orderId: z.string().min(1).max(64),
    razorpay_order_id: z.string().min(1).max(64),
    razorpay_payment_id: z.string().min(1).max(64),
    razorpay_signature: z.string().min(1).max(256),
  }), req.data);
  const order = await getOrder(d.orderId);
  if (order.userId !== auth.uid) throw new HttpsError('permission-denied', 'Not your order.');
  if (order.razorpayOrderId !== d.razorpay_order_id) throw new HttpsError('failed-precondition', 'Payment does not match this order.');
  if (!verifyCheckoutSignature(d.razorpay_order_id, d.razorpay_payment_id, d.razorpay_signature))
    throw new HttpsError('permission-denied', 'Payment signature verification failed.');
  // Defence in depth: confirm with Razorpay that the payment is real, captured and for the right amount.
  const p = await fetchPayment(d.razorpay_payment_id);
  if (p.order_id !== d.razorpay_order_id || !['captured', 'authorized'].includes(p.status))
    throw new HttpsError('failed-precondition', `Payment is ${p.status}.`);
  const r = await markOrderPaid(order.id, { id: p.id, orderId: p.order_id, amount: p.amount, method: p.method, status: p.status }, 'checkout');
  return { ok: true, orderId: order.id, orderNumber: order.orderNumber, late: Boolean((r as { late?: boolean }).late) };
});

/** Razorpay webhook: payment.captured / payment.failed / refund.processed. */
export const razorpayWebhook = onRequest({ region: REGION, secrets: [RAZORPAY_WEBHOOK_SECRET, ...PAYMENT_SECRETS] }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }
  const sig = String(req.get('x-razorpay-signature') || '');
  if (!verifyWebhookSignature(req.rawBody, sig, cfg(RAZORPAY_WEBHOOK_SECRET))) {
    logger.warn('Rejected Razorpay webhook with invalid signature');
    res.status(401).send('invalid signature');
    return;
  }
  const eventId = String(req.get('x-razorpay-event-id') || '');
  const body = req.body as { event: string; payload: Record<string, { entity: Record<string, unknown> }> };
  // de-duplicate deliveries
  if (eventId) {
    const ref = db.collection('webhookEvents').doc(`rzp_${eventId}`);
    const fresh = await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      tx.set(ref, { event: body.event, at: Date.now() });
      return true;
    });
    if (!fresh) { res.status(200).send('duplicate'); return; }
  }
  try {
    if (body.event === 'payment.captured' || body.event === 'order.paid') {
      const p = body.payload.payment.entity as { id: string; order_id: string; amount: number; method: string; status: string; notes?: { orderId?: string } };
      const orderId = await orderIdForRzp(p.order_id, p.notes?.orderId);
      if (orderId) await markOrderPaid(orderId, { id: p.id, orderId: p.order_id, amount: p.amount, method: p.method, status: p.status }, 'webhook');
    } else if (body.event === 'payment.failed') {
      const p = body.payload.payment.entity as { id: string; order_id: string; error_description?: string };
      const orderId = await orderIdForRzp(p.order_id);
      if (orderId) await db.collection('paymentAttempts').add({ orderId, razorpayPaymentId: p.id, status: 'failed', reason: p.error_description ?? null, at: Date.now() });
      // The order stays "placed" so the customer can retry; expirePendingOrders releases stock later.
    } else if (body.event === 'refund.processed' || body.event === 'refund.failed') {
      const r = body.payload.refund.entity as { id: string; status: string };
      const q = await db.collection('refunds').where('providerRefundId', '==', r.id).limit(1).get();
      if (!q.empty) {
        const refund = q.docs[0];
        await refund.ref.update({ status: r.status, updatedAt: Date.now() });
        if (r.status === 'processed') {
          const orderId = refund.data().orderId as string;
          await transitionOrder(orderId, 'refunded', 'razorpay');
          await ordersCol().doc(orderId).update({ paymentStatus: refund.data().full ? 'refunded' : 'partially_refunded' });
        }
      }
    }
    res.status(200).send('ok');
  } catch (e) {
    logger.error('webhook processing failed', e);
    res.status(500).send('error'); // Razorpay will retry
  }
});

async function orderIdForRzp(rzpOrderId: string, hint?: string) {
  if (hint) return hint;
  const q = await ordersCol().where('razorpayOrderId', '==', rzpOrderId).limit(1).get();
  return q.empty ? null : q.docs[0].id;
}

/** Customer cancellation before dispatch. Online payments are refunded by an admin-approved refund. */
export const cancelMyOrder = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`cancel_${auth.uid}`, 10, 60);
  const { orderId, reason } = parse(z.object({ orderId: z.string().min(1).max(64), reason: z.string().trim().max(300).optional() }), req.data);
  const order = await getOrder(orderId);
  if (order.userId !== auth.uid) throw new HttpsError('permission-denied', 'Not your order.');
  if (!CUSTOMER_CANCELLABLE.includes(order.status)) throw new HttpsError('failed-precondition', 'This order can no longer be cancelled.');
  await transitionOrder(orderId, 'cancelled', 'customer', {
    note: reason || 'Cancelled by customer', releaseStock: 'release', strict: true,
    extra: order.paymentStatus === 'paid' ? { paymentStatus: 'refund_pending', needsAttention: 'Customer cancelled a paid order — issue refund.' } : {},
  });
  return { ok: true };
});

/** Every 10 minutes: expire unpaid online orders after 30 minutes, after re-checking Razorpay. */
export const expirePendingOrders = onSchedule({ region: REGION, schedule: 'every 10 minutes', secrets: PAYMENT_SECRETS }, async () => {
  await expirePendingOrdersNow();
});

export async function expirePendingOrdersNow(maxAgeMs = 30 * 60 * 1000) {
  const cutoff = Date.now() - maxAgeMs;
  const q = await ordersCol().where('status', '==', 'placed').where('createdAt', '<', cutoff).limit(200).get();
  let expired = 0;
  for (const doc of q.docs) {
    const order = { id: doc.id, ...(doc.data() as Omit<Order, 'id'>) } as Order;
    if (order.paymentMethod !== 'razorpay') continue;
    if (order.razorpayOrderId && razorpayConfigured()) {
      try {
        const { items } = await fetchOrderPayments(order.razorpayOrderId);
        const paid = items.find((p) => p.status === 'captured');
        if (paid) { await markOrderPaid(order.id, { id: paid.id, orderId: paid.order_id, amount: paid.amount, method: paid.method, status: paid.status }, 'reconcile'); continue; }
      } catch (e) {
        logger.warn('Could not reconcile with Razorpay; will retry next run', { orderId: order.id, error: (e as Error).message });
        continue;
      }
    }
    await transitionOrder(order.id, 'payment_failed', 'system', { note: 'Payment not completed within 30 minutes', releaseStock: 'release' });
    expired++;
  }
  return expired;
}

// Exposed for admin "release stock" on manual cancellations from other modules.
export { releaseOrderStockTx };
