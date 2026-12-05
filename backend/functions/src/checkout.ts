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
  razorpayConfigured, createRazorpayOrder, fetchPayment, fetchOrderPayments, capturePayment, verifyCheckoutSignature, verifyWebhookSignature, type RzpPayment,
} from './lib/razorpay';
import { getShippingProvider, estimateParcel } from './lib/shipping';
import { cancelShipmentForOrder } from './shipments';
import {
  PINCODE_RE, PHONE_RE, EMAIL_RE, CUSTOMER_CANCELLABLE, computePricing, type Order,
} from '../../../shared';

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

/**
 * Server-side delivery check at order time (the browser's check is only a preview). A PIN code no courier serves,
 * or COD where no courier collects cash, is refused. Express is allowed only if a courier confirms next-day delivery.
 * If Shiprocket cannot be reached, the order goes through as standard and is flagged for the admin.
 */
async function deliveryCheck(pincode: string, cod: boolean, units: number) {
  const sp = getShippingProvider();
  if (!sp.configured()) return { expressAllowed: false, unverified: false };
  let s;
  try { s = await sp.serviceability(pincode, estimateParcel([{ qty: units }]).weightKg, cod); } catch (e) {
    logger.warn('serviceability check failed', e);
    return { expressAllowed: false, unverified: true };
  }
  if (!s.serviceable) throw new HttpsError('failed-precondition', 'Sorry, we do not deliver to this PIN code yet.', { code: 'not-serviceable' });
  if (cod && !s.couriers.some((c) => c.cod)) throw new HttpsError('failed-precondition', 'Cash on Delivery is not available for this PIN code. Please pay online.', { code: 'cod-not-serviceable' });
  const usable = cod ? s.couriers.filter((c) => c.cod) : s.couriers;
  return { expressAllowed: usable.some((c) => c.etdDays != null && c.etdDays <= 1), unverified: false };
}

/** Public: PIN code serviceability + delivery options for the checkout page. */
export const checkServiceability = onCall({ region: REGION, secrets: SHIPPING_SECRETS }, async (req) => {
  await rateLimit(`svc_${clientKey(req)}`, 30, 60);
  const { pincode, cod, units } = parse(z.object({ pincode: z.string().regex(PINCODE_RE), cod: z.boolean().default(false), units: z.number().int().min(1).max(50).default(1) }), req.data);
  const sp = getShippingProvider();
  if (!sp.configured()) {
    return { configured: false, serviceable: null, express: false, fastestDays: null, couriers: [], message: 'Live courier check is not configured yet — standard delivery in 3–7 working days.' };
  }
  let s;
  try { s = await sp.serviceability(pincode, estimateParcel([{ qty: units }]).weightKg, cod); } catch (e) {
    logger.warn('serviceability check failed', e);
    return { configured: true, serviceable: null, express: false, fastestDays: null, couriers: [], message: 'We could not check this PIN code right now. You can still order; we will confirm delivery by email.' };
  }
  const usable = cod ? s.couriers.filter((c) => c.cod) : s.couriers;
  const fastest = usable.map((c) => c.etdDays).filter((d): d is number => d != null);
  return {
    configured: true,
    serviceable: s.serviceable,
    express: fastest.length > 0 && Math.min(...fastest) <= 1,
    fastestDays: fastest.length ? Math.min(...fastest) : null,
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
  const delivery = await deliveryCheck(input.address.pincode, input.paymentMethod === 'cod', units);
  const { order, duplicate } = await createOrderTx(auth.uid, input as Parameters<typeof createOrderTx>[1], { expressAllowed: delivery.expressAllowed });
  if (delivery.unverified && !duplicate)
    await ordersCol().doc(order.id).update({ needsAttention: 'Courier serviceability could not be checked when this order was placed — check the PIN code before shipping.' });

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
  // Defence in depth: confirm with Razorpay that the payment is real and for this order, and capture it if needed.
  const p = await settlePayment(await fetchPayment(d.razorpay_payment_id), order);
  if (p.order_id !== d.razorpay_order_id) throw new HttpsError('failed-precondition', 'Payment does not match this order.');
  const r = await markOrderPaid(order.id, { id: p.id, orderId: p.order_id, amount: p.amount, method: p.method, status: p.status }, 'checkout');
  if (r.mismatch) throw new HttpsError('failed-precondition', 'The amount paid does not match this order. Our team has been alerted and will refund you.');
  return { ok: true, orderId: order.id, orderNumber: order.orderNumber, late: Boolean(r.late) };
});

/**
 * An authorized payment is only an approval to charge: capture it (amount checked first) before treating the order
 * as paid. Accounts with auto-capture send captured payments and skip this. Anything else is not paid.
 */
async function settlePayment(p: RzpPayment, order: Order): Promise<RzpPayment> {
  if (p.status === 'captured') return p;
  if (p.status === 'authorized' && p.order_id === order.razorpayOrderId && p.amount === order.pricing.total) {
    try {
      const c = await capturePayment(p.id, p.amount);
      return { ...p, ...c, status: c.status ?? 'captured' };
    } catch (e) {
      // Another path (browser verify, webhook or reconcile) may have captured it a moment ago.
      const again = await fetchPayment(p.id);
      if (again.status === 'captured') return again;
      throw e;
    }
  }
  throw new HttpsError('failed-precondition', p.status === 'authorized' ? 'Payment amount does not match this order.' : `Payment is ${p.status}.`);
}

/**
 * Razorpay webhook. Subscribe to: payment.authorized, payment.captured, order.paid, payment.failed,
 * refund.processed, refund.failed. Each event id is processed once; a failed attempt is retried by Razorpay.
 */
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
  // De-duplicate deliveries. The marker is only kept once the event is fully handled, so a failed attempt
  // is processed again when Razorpay retries it (every handler below is idempotent as well).
  const ref = eventId ? db.collection('webhookEvents').doc(`rzp_${eventId}`) : null;
  if (ref) {
    const fresh = await db.runTransaction(async (tx) => {
      const m = await tx.get(ref);
      if (m.exists && (m.data()!.status !== 'processing' || Date.now() - (m.data()!.at as number) < 60_000)) return false;
      tx.set(ref, { event: body.event, status: 'processing', at: Date.now() });
      return true;
    });
    if (!fresh) { res.status(200).send('duplicate'); return; }
  }
  const finish = (status: string, note?: string) => ref?.update({ status, note: note ?? null, doneAt: Date.now() });
  try {
    let note: string | undefined;
    if (body.event === 'payment.authorized' || body.event === 'payment.captured' || body.event === 'order.paid') {
      const hinted = body.payload.payment.entity as unknown as RzpPayment;
      // Look the order up by its Razorpay order id only: payment notes come from the browser and are not trusted.
      const orderId = await orderIdForRzp(hinted.order_id);
      // Use Razorpay's current view of the payment, not the event's snapshot (events can arrive late or out of order).
      const p = orderId ? await fetchPayment(hinted.id) : hinted;
      if (orderId && p.order_id !== hinted.order_id) throw new Error('payment/order mismatch in webhook');
      if (!orderId) note = `no order for ${p.order_id}`;
      else {
        const order = await getOrder(orderId);
        // Permanent problems (wrong amount, not a payable status) are recorded, not retried; anything else is thrown and retried.
        const settled = await settlePayment(p, order).catch((e) => { if (!(e instanceof HttpsError)) throw e; note = e.message; return null; });
        if (settled) {
          const r = await markOrderPaid(orderId, { id: settled.id, orderId: settled.order_id, amount: settled.amount, method: settled.method, status: settled.status }, 'webhook');
          note = r.mismatch ? 'amount mismatch flagged' : r.duplicatePayment ? 'duplicate payment flagged' : r.late ? 'late payment flagged' : r.alreadyPaid ? 'already paid' : 'confirmed';
        } else if (p.status === 'authorized') {
          await ordersCol().doc(orderId).update({ needsAttention: `Authorized payment ${p.id} could not be captured (${note}). It will be auto-refunded by Razorpay unless captured.`, updatedAt: Date.now() });
        }
      }
    } else if (body.event === 'payment.failed') {
      const p = body.payload.payment.entity as { id: string; order_id: string; amount?: number; method?: string; error_description?: string };
      const orderId = await orderIdForRzp(p.order_id);
      if (orderId) {
        const o = await getOrder(orderId);
        await db.collection('paymentAttempts').doc(p.id).set({
          orderId, orderNumber: o.orderNumber, razorpayPaymentId: p.id, amount: p.amount ?? null, method: p.method ?? null, status: 'failed', reason: p.error_description ?? null, at: Date.now(),
        });
      }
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
    } else note = 'event not handled';
    await finish('done', note);
    res.status(200).send('ok');
  } catch (e) {
    logger.error('webhook processing failed', e);
    await ref?.delete().catch(() => {}); // let Razorpay's retry process it again
    res.status(500).send('error');
  }
});

async function orderIdForRzp(rzpOrderId: string) {
  if (!rzpOrderId) return null;
  const q = await ordersCol().where('razorpayOrderId', '==', rzpOrderId).limit(1).get();
  return q.empty ? null : q.docs[0].id;
}

/** Customer cancellation before dispatch. Online payments are refunded by an admin-approved refund. */
export const cancelMyOrder = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`cancel_${auth.uid}`, 10, 60);
  const { orderId, reason } = parse(z.object({ orderId: z.string().min(1).max(64), reason: z.string().trim().max(300).nullish() }), req.data);
  const order = await getOrder(orderId);
  if (order.userId !== auth.uid) throw new HttpsError('permission-denied', 'Not your order.');
  if (!CUSTOMER_CANCELLABLE.includes(order.status)) throw new HttpsError('failed-precondition', 'This order can no longer be cancelled.');
  await cancelShipmentForOrder(orderId, 'customer'); // never let a cancelled order be picked up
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
        // A captured payment confirms the order; an authorized one for the right amount is captured first.
        const candidate = items.find((p) => p.status === 'captured') ?? items.find((p) => p.status === 'authorized' && p.amount === order.pricing.total);
        if (candidate) {
          const paid = await settlePayment(candidate, order);
          const r = await markOrderPaid(order.id, { id: paid.id, orderId: paid.order_id, amount: paid.amount, method: paid.method, status: paid.status }, 'reconcile');
          if (!r.mismatch) continue; // a mismatched payment is flagged for refund and the order expires below
        }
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
