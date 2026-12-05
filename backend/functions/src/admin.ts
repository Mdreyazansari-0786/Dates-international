import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { REGION, PAYMENT_SECRETS, adminAuth, db, FieldValue, parse, requireAdmin, requireAuth, rateLimit, getSettings, logger } from './lib/core';
import { getOrder, ordersCol, transitionOrder, releaseOrderStockTx } from './lib/orders';
import { createRefund, razorpayConfigured } from './lib/razorpay';
import { cancelShipmentForOrder } from './shipments';
import { ADMIN_SETTABLE, LIVE_ORDER_STATUSES, type Order, type OrderStatus, type ReturnRequest, type ReturnStatus } from '../../../shared';

export const adminUpdateOrderStatus = onCall({ region: REGION }, async (req) => {
  const a = await requireAdmin(req);
  const { orderId, status, note } = parse(z.object({
    orderId: z.string().min(1).max(64),
    status: z.enum(ADMIN_SETTABLE as [OrderStatus, ...OrderStatus[]]),
    note: z.string().trim().max(300).nullish(),
  }), req.data);
  const order = await getOrder(orderId);
  const extra: Record<string, unknown> = {};
  if (status === 'delivered' && order.paymentMethod === 'cod') extra.paymentStatus = 'cod_collected';
  // A cancelled order must never be picked up: cancel the courier shipment first (fails if already handed over).
  if (status === 'cancelled' && ['payment_confirmed', 'cod_confirmed', 'processing', 'packed'].includes(order.status)) await cancelShipmentForOrder(orderId, `admin:${a.uid}`);
  if (status === 'cancelled' && order.paymentStatus === 'paid') { extra.paymentStatus = 'refund_pending'; extra.needsAttention = 'Paid order cancelled — issue refund.'; }
  await transitionOrder(orderId, status, 'admin', {
    note: note || `Updated by ${a.token.email ?? a.uid}`,
    strict: true,
    extra,
    releaseStock: status === 'cancelled' ? 'release' : undefined,
  });
  return { ok: true };
});

/** Admin: clear an order's "needs attention" flag once it has been dealt with. The flag and the note are kept in a log. */
export const adminResolveAttention = onCall({ region: REGION }, async (req) => {
  const a = await requireAdmin(req);
  const { orderId, note } = parse(z.object({ orderId: z.string().min(1).max(64), note: z.string().trim().min(3, 'Say what was done.').max(300) }), req.data);
  const ref = ordersCol().doc(orderId);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw new HttpsError('not-found', 'Order not found.');
    const flag = s.data()!.needsAttention as string | undefined;
    if (!flag) throw new HttpsError('failed-precondition', 'This order has nothing to resolve.');
    tx.update(ref, {
      needsAttention: FieldValue.delete(),
      attentionLog: FieldValue.arrayUnion({ flag, resolution: note, by: a.token.email ?? a.uid, at: Date.now() }),
      updatedAt: Date.now(),
    });
  });
  return { ok: true };
});

/** Stock adjustments always go through here so every change is in inventoryMovements. */
export const adminAdjustStock = onCall({ region: REGION }, async (req) => {
  const a = await requireAdmin(req);
  const { variantId, mode, value, note } = parse(z.object({
    variantId: z.string().min(1).max(120),
    mode: z.enum(['set', 'delta']),
    value: z.number().int().min(-100000).max(100000),
    note: z.string().trim().max(200).nullish(),
  }), req.data);
  return db.runTransaction(async (tx) => {
    const ref = db.collection('productVariants').doc(variantId);
    const s = await tx.get(ref);
    if (!s.exists) throw new HttpsError('not-found', 'Variant not found.');
    const cur = (s.data()!.stock as number) ?? 0;
    const next = mode === 'set' ? value : cur + value;
    if (next < 0) throw new HttpsError('invalid-argument', 'Stock cannot go below zero.');
    tx.update(ref, { stock: next });
    tx.set(db.collection('inventoryMovements').doc(), {
      variantId, productId: s.data()!.productId, sku: s.data()!.sku, delta: next - cur, type: 'adjust',
      stockAfter: next, by: a.token.email ?? a.uid, note: note ?? null, at: Date.now(),
    });
    return { stock: next };
  });
});

/** Refund an order (full or partial). Razorpay for prepaid; recorded manual refund for COD. */
export const adminRefund = onCall({ region: REGION, secrets: PAYMENT_SECRETS }, async (req) => {
  const a = await requireAdmin(req);
  const { orderId, amount, returnId, note } = parse(z.object({
    orderId: z.string().min(1).max(64),
    amount: z.number().int().positive(),
    returnId: z.string().max(64).nullish(),
    note: z.string().trim().max(300).nullish(),
  }), req.data);
  const order = await getOrder(orderId);
  const prior = await db.collection('refunds').where('orderId', '==', orderId).get();
  const refunded = prior.docs.filter((d) => d.data().status !== 'failed').reduce((s, d) => s + (d.data().amount as number), 0);
  if (refunded + amount > order.pricing.total) throw new HttpsError('invalid-argument', `Refund exceeds the order total. Already refunded ${refunded / 100}.`);
  const full = refunded + amount === order.pricing.total;
  const ref = db.collection('refunds').doc();
  const base = { orderId, orderNumber: order.orderNumber, userId: order.userId, returnId: returnId ?? null, amount, full, by: a.token.email ?? a.uid, note: note ?? null, createdAt: Date.now() };

  if (order.paymentMethod === 'razorpay') {
    if (!order.razorpayPaymentId) throw new HttpsError('failed-precondition', 'No captured payment on this order.');
    if (!razorpayConfigured()) throw new HttpsError('failed-precondition', 'Razorpay is not configured.');
    const r = await createRefund(order.razorpayPaymentId, amount, { orderNumber: order.orderNumber, refundDoc: ref.id });
    await ref.set({ ...base, provider: 'razorpay', providerRefundId: r.id, status: r.status === 'processed' ? 'processed' : 'pending' });
    await transitionOrder(orderId, 'refund_initiated', 'admin', { note: `Refund ${r.id}` });
    if (r.status === 'processed') {
      await transitionOrder(orderId, 'refunded', 'razorpay');
      await ordersCol().doc(orderId).update({ paymentStatus: full ? 'refunded' : 'partially_refunded', needsAttention: FieldValue.delete() });
    } else await ordersCol().doc(orderId).update({ paymentStatus: 'refund_pending', needsAttention: FieldValue.delete() });
  } else {
    // COD: money goes back by bank transfer/UPI outside the system; we record it once the admin confirms.
    await ref.set({ ...base, provider: 'manual', providerRefundId: null, status: 'processed' });
    await transitionOrder(orderId, 'refund_initiated', 'admin', { note: 'Manual refund (COD)' });
    await transitionOrder(orderId, 'refunded', 'admin');
    await ordersCol().doc(orderId).update({ paymentStatus: full ? 'refunded' : 'partially_refunded', needsAttention: FieldValue.delete() });
  }
  if (returnId) await db.collection('returns').doc(returnId).update({ status: 'refunded', refundAmount: amount, history: FieldValue.arrayUnion({ status: 'refunded', at: Date.now() }) });
  return { ok: true, refundId: ref.id };
});

/** Customer: request a return within the return window for a delivered order. */
export const requestReturn = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`return_${auth.uid}`, 10, 3600);
  const d = parse(z.object({
    orderId: z.string().min(1).max(64),
    items: z.array(z.object({ variantId: z.string().min(1).max(120), qty: z.number().int().min(1).max(10) })).min(1).max(30),
    reason: z.string().trim().min(3).max(120),
    comment: z.string().trim().max(600).nullish(),
  }), req.data);
  const settings = await getSettings();
  const order = await getOrder(d.orderId);
  if (order.userId !== auth.uid) throw new HttpsError('permission-denied', 'Not your order.');
  if (order.status !== 'delivered') throw new HttpsError('failed-precondition', 'Returns are available once an order is delivered.');
  const deliveredAt = [...order.statusHistory].reverse().find((e) => e.status === 'delivered')?.at ?? order.updatedAt;
  if (Date.now() - deliveredAt > settings.returnWindowDays * 86400000) throw new HttpsError('failed-precondition', `The ${settings.returnWindowDays}-day return window has closed.`);
  for (const it of d.items) {
    const line = order.items.find((l) => l.variantId === it.variantId);
    if (!line || it.qty > line.qty) throw new HttpsError('invalid-argument', 'Invalid return item.');
  }
  const ref = db.collection('returns').doc();
  const now = Date.now();
  const refundAmount = d.items.reduce((s, it) => s + order.items.find((l) => l.variantId === it.variantId)!.unitPrice * it.qty, 0);
  await ref.set({
    orderId: order.id, orderNumber: order.orderNumber, userId: auth.uid, items: d.items, reason: d.reason, comment: d.comment ?? '',
    status: 'requested', refundAmount, history: [{ status: 'requested', at: now }], createdAt: now,
  });
  await transitionOrder(order.id, 'return_requested', 'customer', { note: d.reason, strict: true });
  return { ok: true, returnId: ref.id };
});

/** Admin: move a return through approve → picked_up → received (restock) or reject. */
export const adminUpdateReturn = onCall({ region: REGION }, async (req) => {
  await requireAdmin(req);
  const { returnId, status, note } = parse(z.object({
    returnId: z.string().min(1).max(64),
    status: z.enum(['approved', 'rejected', 'picked_up', 'received']),
    note: z.string().trim().max(300).nullish(),
  }), req.data);
  const ref = db.collection('returns').doc(returnId);
  const allowed: Record<ReturnStatus, ReturnStatus[]> = {
    requested: ['approved', 'rejected'], approved: ['picked_up', 'received'], picked_up: ['received'], received: [], rejected: [], refunded: [],
  };
  const now = Date.now();
  // Check and change the status in one transaction, so a double click (or two admins) cannot restock twice.
  const ret = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Return not found.');
    const r = { id: snap.id, ...(snap.data() as Omit<ReturnRequest, 'id'>) };
    if (!allowed[r.status].includes(status)) throw new HttpsError('failed-precondition', `Cannot move return from ${r.status} to ${status}.`);
    if (status === 'received') {
      // restock only the returned quantities
      const snaps = await tx.getAll(...r.items.map((i) => db.collection('productVariants').doc(i.variantId)));
      snaps.forEach((v, i) => {
        if (!v.exists) return;
        const it = r.items[i];
        tx.update(v.ref, { stock: FieldValue.increment(it.qty) });
        tx.set(db.collection('inventoryMovements').doc(), {
          variantId: it.variantId, productId: v.data()!.productId, sku: v.data()!.sku, delta: it.qty, type: 'return',
          orderId: r.orderId, returnId, stockAfter: (v.data()!.stock as number) + it.qty, by: 'admin', at: now,
        });
      });
    }
    tx.update(ref, { status, history: FieldValue.arrayUnion({ status, at: now, ...(note ? { note } : {}) }) });
    return r;
  });
  if (status === 'approved') await transitionOrder(ret.orderId, 'return_approved', 'admin', { note: note ?? undefined });
  if (status === 'rejected') await transitionOrder(ret.orderId, 'delivered', 'admin', { note: note || 'Return rejected' });
  if (status === 'picked_up' || status === 'received') await transitionOrder(ret.orderId, 'return_picked_up', 'admin', { note: note ?? undefined });
  return { ok: true };
});

/** Owner-only: grant or revoke admin access. The first owner is created with backend/scripts/make-admin.mjs. */
export const setAdminRole = onCall({ region: REGION }, async (req) => {
  const a = await requireAdmin(req);
  if (a.token.owner !== true) throw new HttpsError('permission-denied', 'Only the store owner can manage admins.');
  const { email, admin } = parse(z.object({ email: z.string().email(), admin: z.boolean() }), req.data);
  const user = await adminAuth.getUserByEmail(email).catch(() => null);
  if (!user) throw new HttpsError('not-found', 'No account with that email. Ask them to sign up first.');
  if (user.uid === a.uid && !admin) throw new HttpsError('failed-precondition', 'You cannot remove your own admin access.');
  await adminAuth.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), admin });
  if (admin) await db.collection('adminUsers').doc(user.uid).set({ email, role: 'admin', grantedBy: a.uid, createdAt: Date.now() });
  else {
    await db.collection('adminUsers').doc(user.uid).delete();
    await adminAuth.revokeRefreshTokens(user.uid); // signs them out everywhere; the registry check blocks the old token now
  }
  return { ok: true };
});

const startOfDayIST = (ms: number) => {
  const off = 5.5 * 3600000;
  return Math.floor((ms + off) / 86400000) * 86400000 - off;
};

export const adminDashboard = onCall({ region: REGION }, async (req) => {
  await requireAdmin(req);
  const settings = await getSettings();
  const orders = db.collection('orders');
  const today = startOfDayIST(Date.now());
  const count = async (q: FirebaseFirestore.Query) => (await q.count().get()).data().count;
  const [total, pending, delivered, cancelled, products, lowStock, todayOrders, recent] = await Promise.all([
    count(orders.where('countsAsOrder', '==', true)),
    count(orders.where('status', 'in', ['payment_confirmed', 'cod_confirmed', 'processing', 'packed'])),
    count(orders.where('status', '==', 'delivered')),
    count(orders.where('status', '==', 'cancelled')),
    count(db.collection('products')),
    db.collection('productVariants').where('stock', '<=', settings.lowStockThreshold).orderBy('stock').limit(50).get(),
    orders.where('createdAt', '>=', today).get(),
    orders.orderBy('createdAt', 'desc').limit(10).get(),
  ]);
  const sales30 = await orders.where('createdAt', '>=', today - 29 * 86400000).get();
  const trend: Record<string, number> = {};
  for (let i = 29; i >= 0; i--) trend[new Date(today - i * 86400000 + 5.5 * 3600000).toISOString().slice(0, 10)] = 0;
  let totalSales30 = 0;
  sales30.docs.forEach((d) => {
    const o = d.data() as Order & { countsAsOrder?: boolean };
    if (!o.countsAsOrder || o.status === 'cancelled') return;
    const k = new Date(startOfDayIST(o.createdAt) + 5.5 * 3600000).toISOString().slice(0, 10);
    if (k in trend) trend[k] += o.pricing.total;
    totalSales30 += o.pricing.total;
  });
  const todaySales = todayOrders.docs.reduce((s, d) => {
    const o = d.data() as Order & { countsAsOrder?: boolean };
    return o.countsAsOrder && o.status !== 'cancelled' ? s + o.pricing.total : s;
  }, 0);
  const attention = await orders.where('needsAttention', '!=', null).limit(20).get().catch(() => null);
  return {
    totals: { orders: total, pending, delivered, cancelled, products, todaySales, todayOrders: todayOrders.size, sales30: totalSales30 },
    lowStock: lowStock.docs.map((d) => ({ id: d.id, ...d.data() })),
    recentOrders: recent.docs.map((d) => {
      const o = d.data() as Order;
      return { id: d.id, orderNumber: o.orderNumber, status: o.status, total: o.pricing.total, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, name: o.shippingAddress?.name, createdAt: o.createdAt };
    }),
    attention: attention ? attention.docs.map((d) => ({ id: d.id, orderNumber: d.data().orderNumber, note: d.data().needsAttention })) : [],
    trend: Object.entries(trend).map(([date, value]) => ({ date, value })),
  };
});

/**
 * Sales report for a date range (IST). Gross = merchandise value of confirmed orders,
 * Net = gross − discounts − refunds. Shipping and COD fees are reported separately.
 */
export const salesReport = onCall({ region: REGION }, async (req) => {
  await requireAdmin(req);
  const { from, to } = parse(z.object({ from: z.number().int(), to: z.number().int() }), req.data);
  if (to < from || to - from > 400 * 86400000) throw new HttpsError('invalid-argument', 'Choose a range of up to 400 days.');
  const snap = await db.collection('orders').where('createdAt', '>=', from).where('createdAt', '<=', to).get();
  const refunds = await db.collection('refunds').where('createdAt', '>=', from).where('createdAt', '<=', to).get();

  const orders = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })) as (Order & { countsAsOrder?: boolean })[];
  const confirmed = orders.filter((o) => o.countsAsOrder);
  const gross = confirmed.reduce((s, o) => s + o.pricing.subtotal, 0);
  const discounts = confirmed.reduce((s, o) => s + o.pricing.discount, 0);
  const shipping = confirmed.reduce((s, o) => s + o.pricing.shipping + o.pricing.codFee, 0);
  const processed = refunds.docs.map((d) => d.data()).filter((r) => r.status === 'processed');
  const refundTotal = processed.reduce((s, r) => s + (r.amount as number), 0);
  const cancelledOrders = confirmed.filter((o) => o.status === 'cancelled');
  const cancelledValue = cancelledOrders.reduce((s, o) => s + o.pricing.subtotal - o.pricing.discount, 0);
  // A refund on a cancelled order is already excluded via cancelledValue — do not subtract it twice.
  const cancelledIds = new Set(cancelledOrders.map((o) => o.id));
  const refundsOnCancelled = processed.filter((r) => cancelledIds.has(r.orderId as string)).reduce((s, r) => s + (r.amount as number), 0);

  const byDay = new Map<string, { date: string; orders: number; gross: number; net: number }>();
  const products = new Map<string, { productId: string; name: string; units: number; revenue: number }>();
  const categories = new Map<string, { categoryId: string; units: number; revenue: number }>();
  let prepaid = 0, cod = 0, cancelled = 0, returned = 0;
  for (const o of confirmed) {
    const k = new Date(startOfDayIST(o.createdAt) + 5.5 * 3600000).toISOString().slice(0, 10);
    const day = byDay.get(k) ?? { date: k, orders: 0, gross: 0, net: 0 };
    day.orders++; day.gross += o.pricing.subtotal; day.net += o.pricing.subtotal - o.pricing.discount;
    byDay.set(k, day);
    if (o.paymentMethod === 'cod') cod++; else prepaid++;
    if (o.status === 'cancelled') { cancelled++; continue; }
    if (['return_requested', 'return_approved', 'return_picked_up', 'refund_initiated', 'refunded'].includes(o.status)) returned++;
    for (const i of o.items) {
      const p = products.get(i.productId) ?? { productId: i.productId, name: i.name, units: 0, revenue: 0 };
      p.units += i.qty; p.revenue += i.lineTotal; products.set(i.productId, p);
      const c = categories.get(i.categoryId) ?? { categoryId: i.categoryId, units: 0, revenue: 0 };
      c.units += i.qty; c.revenue += i.lineTotal; categories.set(i.categoryId, c);
    }
  }
  const live = confirmed.filter((o) => LIVE_ORDER_STATUSES.includes(o.status) || o.status.startsWith('return') || o.status.startsWith('refund'));
  return {
    range: { from, to },
    summary: {
      orders: confirmed.length,
      gross, discounts, refunds: refundTotal, refundsOnCancelled, cancelledValue,
      net: gross - discounts - cancelledValue - (refundTotal - refundsOnCancelled),
      shippingAndFees: shipping,
      aov: live.length ? Math.round(live.reduce((s, o) => s + o.pricing.total, 0) / live.length) : 0,
      prepaid, cod, cancelled, returned,
      unpaidOrFailed: orders.length - confirmed.length,
    },
    byDay: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    topProducts: [...products.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 15),
    topCategories: [...categories.values()].sort((a, b) => b.revenue - a.revenue),
  };
});

/** Admin: release stock for a cancelled order that somehow kept its reservation (repair tool). */
export const adminReleaseStock = onCall({ region: REGION }, async (req) => {
  await requireAdmin(req);
  const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.data);
  const order = await getOrder(orderId);
  if (!['cancelled', 'payment_failed'].includes(order.status)) throw new HttpsError('failed-precondition', 'Only cancelled or failed orders can release stock.');
  await db.runTransaction((tx) => releaseOrderStockTx(tx, order, 'release', 'Manual release'));
  logger.info('stock released manually', { orderId });
  return { ok: true };
});
