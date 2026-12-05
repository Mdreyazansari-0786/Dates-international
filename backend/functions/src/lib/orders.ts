import { HttpsError } from 'firebase-functions/v2/https';
import { db, FieldValue, getSettings, newOrderNumber, type Transaction } from './core';
import {
  canTransition, computePricing, effectivePrice, evaluateCoupon,
  type Address, type CartItem, type Coupon, type Order, type OrderItem, type OrderStatus,
  type PaymentMethod, type PaymentStatus, type Product, type ProductVariant, type ShippingMethod, type StatusEvent,
} from '../../../../shared';

export const ordersCol = () => db.collection('orders');

/** Merge duplicate lines for the same variant. */
export function mergeLines(items: CartItem[]): CartItem[] {
  const m = new Map<string, CartItem>();
  for (const i of items) {
    const prev = m.get(i.variantId);
    if (prev) prev.qty += i.qty;
    else m.set(i.variantId, { ...i });
  }
  return [...m.values()];
}

export interface PricedCart {
  lines: OrderItem[];
  products: Map<string, Product>;
  variants: Map<string, ProductVariant>;
}

/** Load products/variants (inside a transaction when given) and price every line from the database. */
export async function priceCart(items: CartItem[], tx?: Transaction): Promise<PricedCart> {
  const merged = mergeLines(items);
  const vRefs = merged.map((i) => db.collection('productVariants').doc(i.variantId));
  const pIds = [...new Set(merged.map((i) => i.productId))];
  const pRefs = pIds.map((id) => db.collection('products').doc(id));
  const [vSnaps, pSnaps] = tx
    ? [await tx.getAll(...vRefs), await tx.getAll(...pRefs)]
    : [await db.getAll(...vRefs), await db.getAll(...pRefs)];
  const variants = new Map<string, ProductVariant>();
  vSnaps.forEach((s) => s.exists && variants.set(s.id, { id: s.id, ...(s.data() as Omit<ProductVariant, 'id'>) }));
  const products = new Map<string, Product>();
  pSnaps.forEach((s) => s.exists && products.set(s.id, { id: s.id, ...(s.data() as Omit<Product, 'id'>) }));

  const lines: OrderItem[] = merged.map((i) => {
    const v = variants.get(i.variantId);
    const p = products.get(i.productId);
    if (!v || !p || v.productId !== p.id || !p.published || !v.active)
      throw new HttpsError('failed-precondition', 'An item in your bag is no longer available.', { variantId: i.variantId, code: 'unavailable' });
    const unitPrice = effectivePrice(p);
    const image = p.images.find((im) => im.colour === v.colour)?.url ?? p.images[0]?.url ?? '';
    return {
      productId: p.id, variantId: v.id, sku: v.sku, name: p.name, size: v.size, colour: v.colour, image,
      categoryId: p.categoryId, unitPrice, qty: i.qty, lineTotal: unitPrice * i.qty,
    };
  });
  return { lines, products, variants };
}

/** Coupon lookup + evaluation against server-side data. */
export async function applyCoupon(code: string | undefined | null, uid: string, lines: OrderItem[], tx?: Transaction) {
  if (!code) return null;
  const norm = code.trim().toUpperCase();
  const cRef = db.collection('coupons').doc(norm);
  const uRef = db.collection('couponUsage').doc(`${norm}_${uid}`);
  const prevOrders = ordersCol().where('userId', '==', uid).where('countsAsOrder', '==', true).limit(1);
  const [cSnap, uSnap, oSnap] = tx
    ? [await tx.get(cRef), await tx.get(uRef), await tx.get(prevOrders)]
    : [await cRef.get(), await uRef.get(), await prevOrders.get()];
  if (!cSnap.exists) throw new HttpsError('not-found', 'That code is not valid.');
  const coupon = { ...(cSnap.data() as Coupon), code: norm };
  const r = evaluateCoupon(coupon, lines, {
    now: Date.now(),
    customerUses: (uSnap.data()?.count as number) ?? 0,
    isFirstOrder: oSnap.empty,
  });
  if (!r.ok) throw new HttpsError('failed-precondition', r.reason, { code: 'coupon' });
  return { coupon, discount: r.discount, cRef, uRef };
}

export interface CreateOrderInput {
  items: CartItem[];
  address: Address;
  email: string;
  phone: string;
  shippingMethod: ShippingMethod;
  paymentMethod: PaymentMethod;
  couponCode?: string | null;
  idempotencyKey: string;
}

/**
 * Atomically: validate stock, price from DB, apply coupon, reserve stock,
 * record inventory movements, create the order and clear the cart.
 * Re-submitting the same idempotency key returns the existing order.
 */
export async function createOrderTx(uid: string, input: CreateOrderInput, opts: { expressAllowed: boolean }) {
  const settings = await getSettings();
  const keyRef = db.collection('checkoutKeys').doc(`${uid}_${input.idempotencyKey}`);
  const orderRef = ordersCol().doc();

  return db.runTransaction(async (tx) => {
    const existing = await tx.get(keyRef);
    if (existing.exists) {
      const o = await tx.get(ordersCol().doc(existing.data()!.orderId));
      return { order: { id: o.id, ...(o.data() as Omit<Order, 'id'>) }, duplicate: true };
    }
    const { lines, variants } = await priceCart(input.items, tx);
    const couponResult = await applyCoupon(input.couponCode, uid, lines, tx);

    // stock check (reads done) — all writes follow
    for (const l of lines) {
      const v = variants.get(l.variantId)!;
      if (v.stock < l.qty)
        throw new HttpsError('failed-precondition', v.stock === 0
          ? `${l.name} (${l.colour} / ${l.size}) just sold out.`
          : `Only ${v.stock} left of ${l.name} (${l.colour} / ${l.size}).`, { variantId: v.id, code: 'stock', available: v.stock });
    }
    if (input.shippingMethod === 'express' && !opts.expressAllowed)
      throw new HttpsError('failed-precondition', 'Express delivery is not available for this PIN code.');

    const pricing = computePricing(settings, lines, couponResult?.discount ?? 0, input.shippingMethod, input.paymentMethod);
    if (input.paymentMethod === 'cod' && pricing.total > settings.codMaxOrderValue)
      throw new HttpsError('failed-precondition', 'Cash on Delivery is not available for this order value. Please pay online.');

    const now = Date.now();
    const isCod = input.paymentMethod === 'cod';
    const history: StatusEvent[] = [{ status: 'placed', at: now, by: 'customer' }];
    if (isCod) history.push({ status: 'cod_confirmed', at: now, by: 'system' });

    const order: Omit<Order, 'id'> & Record<string, unknown> = {
      orderNumber: newOrderNumber(),
      userId: uid,
      email: input.email.trim().toLowerCase(),
      phone: input.phone,
      items: lines,
      pricing,
      coupon: couponResult ? { code: couponResult.coupon.code, discount: couponResult.discount } : null,
      shippingAddress: input.address,
      shippingMethod: input.shippingMethod,
      paymentMethod: input.paymentMethod,
      paymentStatus: (isCod ? 'cod_pending' : 'pending') as PaymentStatus,
      status: (isCod ? 'cod_confirmed' : 'placed') as OrderStatus,
      statusHistory: history,
      razorpayOrderId: null,
      razorpayPaymentId: null,
      shipment: null,
      stockReleased: false,
      // countsAsOrder = confirmed (paid or COD) — used for first-order coupons and analytics
      countsAsOrder: isCod,
      createdAt: now,
      updatedAt: now,
    };

    for (const l of lines) {
      const v = variants.get(l.variantId)!;
      tx.update(db.collection('productVariants').doc(v.id), { stock: FieldValue.increment(-l.qty) });
      tx.set(db.collection('inventoryMovements').doc(), {
        variantId: v.id, productId: l.productId, sku: v.sku, delta: -l.qty, type: 'reserve',
        orderId: orderRef.id, stockAfter: v.stock - l.qty, by: 'system', at: now,
      });
    }
    if (couponResult) {
      tx.update(couponResult.cRef, { usedCount: FieldValue.increment(1) });
      tx.set(couponResult.uRef, { code: couponResult.coupon.code, userId: uid, count: FieldValue.increment(1) }, { merge: true });
    }
    tx.set(orderRef, order);
    tx.set(keyRef, { orderId: orderRef.id, createdAt: now });
    tx.set(db.collection('carts').doc(uid), { items: [], convertedAt: now, updatedAt: now }, { merge: true });
    return { order: { id: orderRef.id, ...order } as Order, duplicate: false };
  });
}

/** Restore reserved stock and coupon usage for an order (once). Must run inside a transaction. */
export async function releaseOrderStockTx(tx: Transaction, order: Order, reason: 'release' | 'return' | 'rto', note?: string) {
  if ((order as Order & { stockReleased?: boolean }).stockReleased) return;
  const now = Date.now();
  const vRefs = order.items.map((i) => db.collection('productVariants').doc(i.variantId));
  const snaps = await tx.getAll(...vRefs);
  snaps.forEach((s, idx) => {
    const item = order.items[idx];
    if (!s.exists) return;
    tx.update(s.ref, { stock: FieldValue.increment(item.qty) });
    tx.set(db.collection('inventoryMovements').doc(), {
      variantId: item.variantId, productId: item.productId, sku: item.sku, delta: item.qty, type: reason,
      orderId: order.id, stockAfter: ((s.data()!.stock as number) ?? 0) + item.qty, by: 'system', note: note ?? null, at: now,
    });
  });
  if (order.coupon && reason === 'release') {
    tx.update(db.collection('coupons').doc(order.coupon.code), { usedCount: FieldValue.increment(-1) });
    tx.set(db.collection('couponUsage').doc(`${order.coupon.code}_${order.userId}`), { count: FieldValue.increment(-1) }, { merge: true });
  }
  tx.update(ordersCol().doc(order.id), { stockReleased: true });
}

/**
 * Move an order to a new status if the transition is allowed.
 * Returns false (without throwing) when the order is already in / past that state.
 */
export async function transitionOrder(
  orderId: string,
  to: OrderStatus,
  by: StatusEvent['by'],
  opts: { note?: string; extra?: Record<string, unknown>; strict?: boolean; releaseStock?: 'release' | 'rto' } = {},
): Promise<boolean> {
  return db.runTransaction(async (tx) => {
    const ref = ordersCol().doc(orderId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Order not found.');
    const order = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } as Order;
    if (order.status === to) return false;
    if (!canTransition(order.status, to)) {
      if (opts.strict) throw new HttpsError('failed-precondition', `Cannot move order from ${order.status} to ${to}.`);
      return false;
    }
    if (opts.releaseStock) await releaseOrderStockTx(tx, order, opts.releaseStock, opts.note);
    const ev: StatusEvent = { status: to, at: Date.now(), by, ...(opts.note ? { note: opts.note } : {}) };
    tx.update(ref, { status: to, statusHistory: FieldValue.arrayUnion(ev), updatedAt: Date.now(), ...(opts.extra ?? {}) });
    return true;
  });
}

export type MarkPaidResult = { order: Order; alreadyPaid?: boolean; late?: boolean; mismatch?: boolean; duplicatePayment?: boolean };

/**
 * Idempotently record a verified, CAPTURED Razorpay payment and confirm the order.
 * Money that has already been taken is never just rejected: an amount mismatch or a second payment on a paid
 * order is recorded and flagged on the order (needsAttention) so the admin can refund it.
 */
export async function markOrderPaid(orderId: string, payment: { id: string; orderId: string; amount: number; method?: string; status: string }, source: 'checkout' | 'webhook' | 'reconcile'): Promise<MarkPaidResult> {
  if (payment.status !== 'captured') throw new HttpsError('failed-precondition', `Payment is ${payment.status}, not captured.`);
  return db.runTransaction(async (tx): Promise<MarkPaidResult> => {
    const ref = ordersCol().doc(orderId);
    const pRef = db.collection('payments').doc(payment.id);
    const [snap, pSnap] = [await tx.get(ref), await tx.get(pRef)];
    if (!snap.exists) throw new HttpsError('not-found', 'Order not found.');
    const order = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } as Order;
    if (order.razorpayOrderId !== payment.orderId) throw new HttpsError('failed-precondition', 'Payment does not belong to this order.');
    const now = Date.now();
    const duplicatePayment = order.paymentStatus === 'paid' && Boolean(order.razorpayPaymentId) && order.razorpayPaymentId !== payment.id;
    const mismatch = !duplicatePayment && payment.amount !== order.pricing.total;
    if (!pSnap.exists) {
      tx.set(pRef, {
        orderId, orderNumber: order.orderNumber, userId: order.userId, provider: 'razorpay', razorpayOrderId: payment.orderId, razorpayPaymentId: payment.id,
        amount: payment.amount, currency: 'INR', status: payment.status, method: payment.method ?? null, source, createdAt: now,
        ...(mismatch ? { flag: 'amount_mismatch' } : duplicatePayment ? { flag: 'duplicate_payment' } : {}),
      });
    } else if (order.paymentStatus === 'paid' || pSnap.data()!.flag) {
      // This exact payment was handled before: report the same outcome again.
      const flag = pSnap.data()!.flag as string | undefined;
      return { alreadyPaid: order.paymentStatus === 'paid', mismatch: flag === 'amount_mismatch', duplicatePayment: flag === 'duplicate_payment', order };
    }
    if (mismatch) {
      tx.update(ref, { needsAttention: `Payment ${payment.id} of ₹${payment.amount / 100} does not match the order total of ₹${order.pricing.total / 100} — order not confirmed; refund it in Razorpay.`, updatedAt: now });
      return { mismatch: true, order };
    }
    if (duplicatePayment) {
      tx.update(ref, { needsAttention: `Second payment ${payment.id} received for an order already paid by ${order.razorpayPaymentId} — refund ₹${payment.amount / 100}.`, updatedAt: now });
      return { alreadyPaid: true, duplicatePayment: true, order };
    }
    if (order.paymentStatus === 'paid') return { alreadyPaid: true, order };
    if (order.stockReleased) {
      // Payment arrived after the order expired: keep the money traceable and flag for refund.
      tx.update(ref, { paymentStatus: 'paid', razorpayPaymentId: payment.id, needsAttention: 'Payment received after order expired — refund or re-reserve stock.', updatedAt: now });
      return { late: true, order };
    }
    const ev: StatusEvent = { status: 'payment_confirmed', at: now, by: 'razorpay' };
    tx.update(ref, {
      paymentStatus: 'paid', razorpayPaymentId: payment.id, status: 'payment_confirmed', countsAsOrder: true,
      statusHistory: FieldValue.arrayUnion(ev), updatedAt: now,
    });
    return { order };
  });
}

export async function getOrder(orderId: string): Promise<Order> {
  const s = await ordersCol().doc(orderId).get();
  if (!s.exists) throw new HttpsError('not-found', 'Order not found.');
  return { id: s.id, ...(s.data() as Omit<Order, 'id'>) } as Order;
}
