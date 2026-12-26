import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { REGION, EMAIL_SECRETS, ADMIN_ALERT_EMAIL, SITE_URL, cfg, db, FieldValue, getSettings, logger } from './lib/core';
import { sendMessage, statusEmail, layout, esc, absUrl, orderSummaryHtml, unsubscribeUrl } from './lib/email';
import { INVOICE_EMAIL_STATUSES, deliverInvoice } from './invoice';
import { formatINR, type Order, type OrderStatus, type Product } from '../../../shared';

/**
 * The emails an order's current status calls for: the customer's status email, the store team's new-order alert and,
 * once it has shipped, the customer's tax invoice (PDF). Every one has a dedupe key, so calling this again for the
 * same status sends nothing new; devTools?job=notify relies on that on the Spark local backend, where triggers do not run.
 */
export async function orderEmails(order: Order, beforeStatus: OrderStatus | null) {
  const mail = statusEmail(order);
  if (mail) {
    await sendMessage({
      to: order.email, userId: order.userId, orderId: order.id, template: `order_${order.status}`,
      dedupeKey: `order_${order.id}_${order.status}`, ...mail,
    });
  }
  // New-order alert for the store team, once the order is confirmed (paid, or COD confirmed).
  const to = cfg(ADMIN_ALERT_EMAIL);
  if (to && (order.status === 'payment_confirmed' || order.status === 'cod_confirmed')) {
    const a = order.shippingAddress;
    await sendMessage({
      to, orderId: order.id, template: 'admin_new_order', dedupeKey: `admin_new_order_${order.id}`,
      subject: `New order ${order.orderNumber} · ${formatINR(order.pricing.total)} · ${order.paymentMethod === 'cod' ? 'COD' : 'Prepaid'}${order.shippingMethod === 'express' ? ' · EXPRESS' : ''}`,
      html: layout(`New order ${order.orderNumber}`, `<p style="font-size:14px">${esc(a.name)} · ${esc(a.city)} ${esc(a.pincode)} · ${order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Paid online'}</p>${orderSummaryHtml(order).replace(`${cfg(SITE_URL)}/account/orders/`, `${cfg(SITE_URL)}/admin/orders/`)}`),
    });
  }
  // The tax invoice goes out when the order leaves the warehouse (GST: issued no later than removal of the goods), so
  // orders cancelled before dispatch never get one. At most once per order.
  if (INVOICE_EMAIL_STATUSES.includes(order.status) && !(beforeStatus && INVOICE_EMAIL_STATUSES.includes(beforeStatus))) {
    try { await deliverInvoice(order.id, { auto: true }); } catch (e) { logger.error('invoice email failed', { orderId: order.id, error: (e as Error).message }); }
  }
}

/** Email the customer on every meaningful status change, keep sold counts in sync. */
export const onOrderWritten = onDocumentWritten({ document: 'orders/{orderId}', region: REGION, secrets: EMAIL_SECRETS, memory: '512MiB' }, async (event) => {
  const before = event.data?.before.exists ? (event.data.before.data() as Order & { countsAsOrder?: boolean }) : null;
  const after = event.data?.after.exists ? (event.data.after.data() as Order & { countsAsOrder?: boolean }) : null;
  if (!after) return;
  const order = { ...after, id: event.params.orderId } as Order;

  if (!before || before.status !== after.status) await orderEmails(order, before?.status ?? null);
  // best-seller ranking: count units once an order is confirmed; remove them if it is later cancelled
  const counted = (o: typeof before) => Boolean(o?.countsAsOrder) && o!.status !== 'cancelled';
  if (counted(after) !== counted(before)) {
    const sign = counted(after) ? 1 : -1;
    const batch = db.batch();
    for (const i of after.items) batch.update(db.collection('products').doc(i.productId), { soldCount: FieldValue.increment(sign * i.qty) });
    await batch.commit().catch((e) => logger.warn('soldCount update failed', e));
  }
});

/** Tell the customer about every refund, with the amount — including partial refunds that do not change the order status. */
export const onRefundWritten = onDocumentWritten({ document: 'refunds/{refundId}', region: REGION, secrets: EMAIL_SECRETS }, async (event) => {
  const before = event.data?.before.data() as { status?: string } | undefined;
  const r = event.data?.after.data() as RefundDoc | undefined;
  if (!r || before?.status === r.status) return;
  await refundEmail(event.params.refundId, r);
});

type RefundDoc = { orderId: string; amount: number; full: boolean; status: string; provider: string };

/** The customer's email for a refund's current status (dedupe key per refund and status, so repeats send nothing). */
export async function refundEmail(refundId: string, r: RefundDoc) {
  const o = await db.collection('orders').doc(r.orderId).get();
  const order = o.exists ? ({ id: o.id, ...o.data() } as Order) : null;
  if (!order) return;
  const amount = formatINR(r.amount);
  const copy: Record<string, [string, string] | undefined> = {
    pending: [`Refund of ${amount} initiated`, `We have started a refund of <b>${amount}</b> to your original payment method. It usually reaches your account within 5–7 working days.`],
    processed: r.provider === 'manual'
      ? [`Refund of ${amount} sent`, `We have refunded <b>${amount}</b> by bank transfer or UPI. Please allow 1–2 working days for it to show in your account.`]
      : [`Refund of ${amount} processed`, `Your refund of <b>${amount}</b> has been processed to your original payment method. Depending on your bank it can take up to 5–7 working days to appear.`],
  };
  const c = copy[r.status];
  if (!c) return; // failed refunds are handled by the team (the order is flagged), not emailed
  await sendMessage({
    to: order.email, userId: order.userId, orderId: order.id, template: `refund_${r.status}`, dedupeKey: `refund_${refundId}_${r.status}`,
    subject: `${c[0]} · ${order.orderNumber}`,
    html: layout(c[0], `<p style="font-size:14px;line-height:1.6">${c[1]}</p><p style="font-size:13px;color:#777">Order ${esc(order.orderNumber)}${r.full ? ' · full refund' : ' · partial refund'}</p>`),
  });
}

/** Keep product rating aggregates in sync with approved reviews. */
export const onReviewWritten = onDocumentWritten({ document: 'reviews/{reviewId}', region: REGION }, async (event) => {
  const data = (event.data?.after.data() ?? event.data?.before.data()) as { productId?: string } | undefined;
  if (!data?.productId) return;
  const snap = await db.collection('reviews').where('productId', '==', data.productId).where('status', '==', 'approved').get();
  const ratings = snap.docs.map((d) => d.data().rating as number);
  const ratingCount = ratings.length;
  const ratingAvg = ratingCount ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratingCount) * 10) / 10 : 0;
  await db.collection('products').doc(data.productId).set({ ratingAvg, ratingCount }, { merge: true });
});

/** Keep product.totalStock = sum of variant stock; log opening stock for variants created in the admin panel. */
export const onVariantWritten = onDocumentWritten({ document: 'productVariants/{variantId}', region: REGION }, async (event) => {
  const after = event.data?.after.data() as { productId: string; stock: number; sku: string; isDemo?: boolean } | undefined;
  const before = event.data?.before.data() as { productId: string; stock: number } | undefined;
  const productId = after?.productId ?? before?.productId;
  if (!productId) return;
  if (after && before && after.stock === before.stock) return;
  if (after && !before && !after.isDemo) {
    await db.collection('inventoryMovements').add({ variantId: event.params.variantId, productId, sku: after.sku, delta: after.stock, type: 'initial', stockAfter: after.stock, by: 'admin', at: Date.now() });
  }
  const vs = await db.collection('productVariants').where('productId', '==', productId).get();
  const totalStock = vs.docs.reduce((s, d) => s + Math.max(0, (d.data().stock as number) ?? 0), 0);
  await db.collection('products').doc(productId).set({ totalStock }, { merge: true });
});

/**
 * Abandoned-cart recovery: one reminder per cart activity, only to signed-in customers who
 * opted in to marketing emails, and never after the cart converted into an order.
 */
export const abandonedCartRecovery = onSchedule({ region: REGION, schedule: 'every 30 minutes', secrets: EMAIL_SECRETS }, async () => {
  await runAbandonedCartRecovery();
});

export async function runAbandonedCartRecovery(now = Date.now()) {
  const settings = await getSettings();
  const threshold = now - settings.abandonedCartMinutes * 60000;
  const oldest = now - 7 * 86400000; // ignore carts idle for more than a week
  const snap = await db.collection('carts').where('updatedAt', '<=', threshold).where('updatedAt', '>=', oldest).limit(200).get();
  let sent = 0;
  for (const doc of snap.docs) {
    const cart = doc.data() as { items?: { productId: string; variantId: string; qty: number }[]; updatedAt: number; recoverySentAt?: number; convertedAt?: number };
    if (!cart.items?.length) continue;
    if (cart.recoverySentAt && cart.recoverySentAt >= cart.updatedAt) continue; // already reminded for this activity
    if (cart.convertedAt && cart.convertedAt >= cart.updatedAt) continue;
    const user = await db.collection('users').doc(doc.id).get();
    const u = user.data() as { email?: string; marketingConsent?: boolean; name?: string } | undefined;
    if (!u?.email || !u.marketingConsent) continue;
    // stop if the customer placed an order after the cart was last touched
    const recentOrder = await db.collection('orders').where('userId', '==', doc.id).where('createdAt', '>=', cart.updatedAt).limit(1).get();
    if (!recentOrder.empty) continue;
    const products = await db.getAll(...cart.items.slice(0, 6).map((i) => db.collection('products').doc(i.productId)));
    const rows = products.filter((p) => p.exists).map((p) => {
      const d = p.data() as Product;
      return `<tr><td style="padding:6px 0">${d.images[0] ? `<img src="${esc(absUrl(d.images[0].url))}" width="64" alt="" style="display:block"/>` : ''}</td><td style="padding-left:12px;font-size:13px">${esc(d.name)}<br/><span style="color:#777">${formatINR(d.salePrice ?? d.price)}</span></td></tr>`;
    }).join('');
    const link = `${cfg(SITE_URL)}/cart?utm_source=email&utm_campaign=abandoned_cart`;
    const unsub = await unsubscribeUrl(doc.id);
    const res = await sendMessage({
      to: u.email, userId: doc.id, template: 'abandoned_cart', unsubscribeUrl: unsub, dedupeKey: `cart_${doc.id}_${cart.updatedAt}`,
      subject: 'Still thinking it over?',
      html: layout('Your bag is waiting', `<p style="font-size:14px">Hi ${esc(u.name?.split(' ')[0] || 'there')}, the pieces you chose are still in your bag — while stock lasts.</p><table>${rows}</table><p style="margin-top:20px"><a href="${link}" style="background:#0b0b0b;color:#fff;padding:12px 22px;text-decoration:none;font-size:13px">RETURN TO BAG</a></p><p style="font-size:11px;color:#888">You received this because you opted in to DATES emails. <a href="${unsub}" style="color:#888">Unsubscribe</a> · <a href="${cfg(SITE_URL)}/account/profile" style="color:#888">Email preferences</a></p>`),
    });
    await doc.ref.update({ recoverySentAt: now });
    await db.collection('abandonedCarts').doc(`${doc.id}_${cart.updatedAt}`).set({ userId: doc.id, items: cart.items, cartUpdatedAt: cart.updatedAt, emailStatus: res.status, at: now });
    if (res.status === 'sent') sent++;
  }
  return sent;
}

/** Daily low-stock digest to the store team. */
export const lowStockDigest = onSchedule({ region: REGION, schedule: 'every day 09:00', timeZone: 'Asia/Kolkata', secrets: EMAIL_SECRETS }, async () => {
  const to = cfg(ADMIN_ALERT_EMAIL);
  if (!to) return;
  const settings = await getSettings();
  const snap = await db.collection('productVariants').where('stock', '<=', settings.lowStockThreshold).orderBy('stock').limit(100).get();
  if (snap.empty) return;
  const rows = snap.docs.map((d) => `<tr><td style="font-size:12px;padding:4px 8px">${esc(String(d.data().sku))}</td><td style="font-size:12px;padding:4px 8px">${esc(`${d.data().colour} / ${d.data().size}`)}</td><td style="font-size:12px;padding:4px 8px"><b>${d.data().stock}</b></td></tr>`).join('');
  await sendMessage({
    to, template: 'low_stock', dedupeKey: `lowstock_${new Date().toISOString().slice(0, 10)}`,
    subject: `Low stock: ${snap.size} variants`,
    html: layout('Low stock report', `<table>${rows}</table><p><a href="${cfg(SITE_URL)}/admin/inventory">Open inventory →</a></p>`),
  });
});

/**
 * Spark local backend only (devTools?job=notify, polled by `npm run backend:local`): Firestore triggers do not run
 * there, so this sends the emails onOrderWritten and onRefundWritten would have sent, for orders and refunds changed
 * since `since`. The dedupe keys make repeated polls send nothing new.
 */
export async function notifyChangesSince(since: number) {
  const orders = await db.collection('orders').where('updatedAt', '>=', since).get();
  for (const d of orders.docs) {
    try { await orderEmails({ ...(d.data() as Order), id: d.id }, null); } catch (e) { logger.error('order emails failed', { orderId: d.id, error: (e as Error).message }); }
  }
  const [created, updated] = await Promise.all([
    db.collection('refunds').where('createdAt', '>=', since).get(),
    db.collection('refunds').where('updatedAt', '>=', since).get(),
  ]);
  const refunds = new Map([...created.docs, ...updated.docs].map((d) => [d.id, d.data() as RefundDoc]));
  for (const [id, r] of refunds) {
    try { await refundEmail(id, r); } catch (e) { logger.error('refund email failed', { refundId: id, error: (e as Error).message }); }
  }
  return { orders: orders.size, refunds: refunds.size };
}
