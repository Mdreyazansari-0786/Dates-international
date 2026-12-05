import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  REGION, SHIPPING_SECRETS, EMAIL_SECRETS, SHIPROCKET_WEBHOOK_TOKEN, SHIPROCKET_PICKUP_LOCATION, SHIPROCKET_PICKUP_PINCODE,
  cfg, db, logger, parse, requireAdmin, FieldValue,
} from './lib/core';
import { getShippingProvider, estimateParcel, type CourierOption, type ShippingProvider } from './lib/shipping';
import { getOrder, transitionOrder, ordersCol, releaseOrderStockTx } from './lib/orders';
import { mapShiprocketStatus, shiprocketException, SHIPMENT_TERMINAL, type Order, type ReturnRequest } from '../../../shared';
import { sendMessage, layout, esc } from './lib/email';

const shipmentRef = (orderId: string) => db.collection('shipments').doc(orderId);
const SHIPPABLE: Order['status'][] = ['payment_confirmed', 'cod_confirmed', 'processing', 'packed'];

function requireProvider() {
  const sp = getShippingProvider();
  if (!sp.configured())
    throw new HttpsError('failed-precondition', 'Shiprocket is not configured. Add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD secrets.', { code: 'shipping-not-configured' });
  return sp;
}

/** Turn a courier API failure into a readable admin error instead of a generic "internal". */
async function courier<T>(what: string, fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (e instanceof HttpsError) throw e;
    logger.error(`Shiprocket ${what} failed`, e);
    throw new HttpsError('unavailable', `Shiprocket could not ${what}: ${(e as Error).message.replace(/^Shiprocket \w+ \S+ failed: /, '')}`);
  }
}

type Choice = { courier: CourierOption | null; eligible: CourierOption[]; warning: string | null };

/**
 * Pick a courier the order can actually use: COD orders need a COD courier; express orders need a courier that
 * confirms next-day delivery (we never promise it otherwise). An admin may pick a specific eligible courier.
 */
function chooseCourier(order: Order, couriers: CourierOption[], recommendedId: number | null, requestedId?: number | null): Choice {
  const eligible = couriers.filter((c) => (order.paymentMethod === 'cod' ? c.cod : true));
  const express = order.shippingMethod === 'express';
  const fast = eligible.filter((c) => c.etdDays != null && c.etdDays <= 1);
  if (!eligible.length) return { courier: null, eligible, warning: order.paymentMethod === 'cod' ? 'No courier offers COD to this PIN code right now.' : 'No courier serves this PIN code right now.' };
  if (requestedId) {
    const c = eligible.find((x) => x.courierId === requestedId) ?? null;
    if (!c) return { courier: null, eligible, warning: 'That courier is not available for this order (PIN code or COD).' };
    const warning = express && !(c.etdDays != null && c.etdDays <= 1) ? 'This courier does not confirm next-day delivery, but the customer paid for express.' : null;
    return { courier: c, eligible, warning };
  }
  const byFastThenCheap = (a: CourierOption, b: CourierOption) => (a.etdDays ?? 99) - (b.etdDays ?? 99) || a.rate - b.rate;
  if (express) {
    if (!fast.length) return { courier: null, eligible, warning: 'No courier confirms next-day delivery for this PIN code now. Choose a courier yourself and refund the express fee, or contact the customer.' };
    return { courier: [...fast].sort(byFastThenCheap)[0], eligible, warning: null };
  }
  const rec = eligible.find((c) => c.courierId === recommendedId);
  return { courier: rec ?? [...eligible].sort((a, b) => a.rate - b.rate)[0], eligible, warning: null };
}

async function quoteFor(sp: ShippingProvider, order: Order, weightKg?: number | null) {
  const parcel = estimateParcel(order.items);
  if (weightKg) parcel.weightKg = weightKg;
  const s = await courier('check courier availability', () => sp.serviceability(order.shippingAddress.pincode, parcel.weightKg, order.paymentMethod === 'cod'));
  return { parcel, s };
}

/** Admin: couriers, rates and delivery estimates for this order, with the courier we would pick. */
export const adminShippingQuote = onCall({ region: REGION, secrets: SHIPPING_SECRETS }, async (req) => {
  await requireAdmin(req);
  const { orderId, weightKg } = parse(z.object({ orderId: z.string().min(1).max(64), weightKg: z.number().min(0.1).max(30).nullish() }), req.data);
  const sp = requireProvider();
  const order = await getOrder(orderId);
  const { parcel, s } = await quoteFor(sp, order, weightKg);
  const choice = chooseCourier(order, s.couriers, s.recommendedCourierId);
  return {
    parcel,
    couriers: choice.eligible.map((c) => ({ ...c, recommended: c.courierId === s.recommendedCourierId })),
    suggestedCourierId: choice.courier?.courierId ?? null,
    warning: choice.warning,
  };
});

/** Admin: check that Shiprocket login works and the configured pickup address (Ludhiana 141008) exists. */
export const adminShippingSetup = onCall({ region: REGION, secrets: SHIPPING_SECRETS }, async (req) => {
  await requireAdmin(req);
  const sp = getShippingProvider();
  const wanted = { name: cfg(SHIPROCKET_PICKUP_LOCATION), pincode: cfg(SHIPROCKET_PICKUP_PINCODE) || '141008' };
  if (!sp.configured()) return { configured: false, pickup: wanted, locations: [], found: false, pinMatches: false };
  const locations = await courier('list pickup addresses', () => sp.pickupLocations());
  const match = locations.find((l) => l.name === wanted.name);
  return { configured: true, pickup: wanted, locations, found: Boolean(match), pinMatches: match?.pincode === wanted.pincode, active: match?.active ?? false };
});

/** Admin: create the Shiprocket order + shipment and assign an AWB. Safe to retry and to double-click. */
export const adminCreateShipment = onCall({ region: REGION, secrets: SHIPPING_SECRETS }, async (req) => {
  await requireAdmin(req);
  const { orderId, courierId, weightKg, allowSlowerExpress } = parse(z.object({
    orderId: z.string().min(1).max(64),
    courierId: z.number().int().positive().nullish(),
    weightKg: z.number().min(0.1).max(30).nullish(),
    allowSlowerExpress: z.boolean().nullish(),
  }), req.data);
  const sp = requireProvider();
  const order = await getOrder(orderId);
  if (!SHIPPABLE.includes(order.status)) throw new HttpsError('failed-precondition', `Order status ${order.status} is not ready for shipping.`);

  // Lock the shipment record so two clicks never create two courier orders.
  const ref = shipmentRef(orderId);
  const lock = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (d?.awb && d.status !== 'cancelled') return { already: d };
    if (d?.lockUntil && d.lockUntil > Date.now()) throw new HttpsError('aborted', 'A shipment is already being created for this order. Try again in a minute.');
    const restart = d?.status === 'cancelled';
    const attempt = restart ? ((d!.attempt as number) ?? 1) + 1 : ((d?.attempt as number) ?? 1);
    tx.set(ref, {
      orderId, orderNumber: order.orderNumber, provider: sp.name, attempt, lockUntil: Date.now() + 60_000, updatedAt: Date.now(),
      ...(restart ? {
        history: FieldValue.arrayUnion({ awb: d!.awb ?? null, courierName: d!.courierName ?? null, shipmentId: d!.shipmentId ?? null, cancelledAt: d!.cancelledAt ?? null }),
        shipmentId: FieldValue.delete(), providerOrderId: FieldValue.delete(), awb: FieldValue.delete(), courierName: FieldValue.delete(), courierId: FieldValue.delete(),
        labelUrl: FieldValue.delete(), manifestUrl: FieldValue.delete(), lastStatus: FieldValue.delete(), events: [], status: 'creating', active: false,
      } : {}),
      ...(d ? {} : { status: 'creating', events: [], createdAt: Date.now(), active: false }),
    }, { merge: true });
    return { attempt, shipmentId: restart ? undefined : (d?.shipmentId as string | undefined), providerOrderId: restart ? undefined : (d?.providerOrderId as string | undefined) };
  });
  if ('already' in lock) return { ok: true, awb: lock.already!.awb, courierName: lock.already!.courierName, already: true };

  try {
    const { parcel, s } = await quoteFor(sp, order, weightKg);
    const choice = chooseCourier(order, s.couriers, s.recommendedCourierId, courierId);
    if (!choice.courier) throw new HttpsError('failed-precondition', choice.warning ?? 'No courier available.');
    if (choice.warning && !allowSlowerExpress) throw new HttpsError('failed-precondition', choice.warning, { code: 'express-not-confirmed' });

    let { shipmentId, providerOrderId } = lock;
    if (!shipmentId) {
      // A re-created shipment needs a new reference at the courier: DT…-R2, -R3…
      const channelOrderId = lock.attempt > 1 ? `${order.orderNumber}-R${lock.attempt}` : order.orderNumber;
      const created = await courier('create the shipment', () => sp.createShipment(order, parcel, channelOrderId));
      shipmentId = created.shipmentId; providerOrderId = created.providerOrderId;
      await ref.set({ providerOrderId, shipmentId, channelOrderId, parcel, status: 'created', updatedAt: Date.now() }, { merge: true });
    }
    const awb = await courier('assign an AWB', () => sp.assignAwb(shipmentId!, choice.courier!.courierId));
    const trackingUrl = `https://shiprocket.co/tracking/${awb.awb}`;
    await ref.set({
      awb: awb.awb, courierName: awb.courierName, courierId: awb.courierId, rate: choice.courier.rate, etdDays: choice.courier.etdDays,
      trackingUrl, status: 'awb_assigned', active: true, lockUntil: FieldValue.delete(), updatedAt: Date.now(),
    }, { merge: true });
    await ordersCol().doc(orderId).update({
      shipment: { provider: sp.name, awb: awb.awb, courierName: awb.courierName, trackingUrl, status: 'awb_assigned' },
      ...(choice.warning ? { needsAttention: `${choice.warning} Shipped with ${awb.courierName}; refund the express fee.` } : {}),
      updatedAt: Date.now(),
    });
    if (order.status === 'payment_confirmed' || order.status === 'cod_confirmed')
      await transitionOrder(orderId, 'processing', 'admin', { note: `Shipment created · AWB ${awb.awb}` });
    return { ok: true, awb: awb.awb, courierName: awb.courierName, warning: choice.warning };
  } catch (e) {
    await ref.update({ lockUntil: FieldValue.delete(), lastError: (e as Error).message, updatedAt: Date.now() }).catch(() => {});
    throw e;
  }
});

/**
 * Cancel the courier shipment for an order, if there is one that has not been handed over yet.
 * Called before an order is cancelled so a cancelled order is never picked up. Throws if it cannot be cancelled.
 */
export async function cancelShipmentForOrder(orderId: string, by: string) {
  const snap = await shipmentRef(orderId).get();
  const s = snap.data();
  if (!s || !s.providerOrderId || s.status === 'cancelled') return false;
  if (s.lastStatus && mapShiprocketStatus(String(s.lastStatus)))
    throw new HttpsError('failed-precondition', 'The parcel is already with the courier and cannot be cancelled. Ask for a return after delivery, or an RTO.');
  const sp = getShippingProvider();
  if (!sp.configured()) throw new HttpsError('failed-precondition', 'A courier shipment exists but Shiprocket is not configured, so it cannot be cancelled.');
  await courier('cancel the shipment', () => sp.cancel(String(s.providerOrderId)));
  await snap.ref.update({ status: 'cancelled', active: false, cancelledAt: Date.now(), cancelledBy: by, updatedAt: Date.now() });
  await ordersCol().doc(orderId).update({ 'shipment.status': 'cancelled', updatedAt: Date.now() });
  return true;
}

/** Admin: label / manifest / pickup / track / cancel for an existing shipment. */
export const adminShipmentAction = onCall({ region: REGION, secrets: SHIPPING_SECRETS }, async (req) => {
  const a = await requireAdmin(req);
  const { orderId, action } = parse(z.object({ orderId: z.string().min(1).max(64), action: z.enum(['label', 'manifest', 'pickup', 'track', 'cancel']) }), req.data);
  const sp = requireProvider();
  const snap = await shipmentRef(orderId).get();
  if (!snap.exists || !snap.data()!.shipmentId) throw new HttpsError('not-found', 'No shipment for this order yet.');
  const s = snap.data() as { shipmentId: string; providerOrderId: string; awb?: string; status?: string };
  if (s.status === 'cancelled' && action !== 'track') throw new HttpsError('failed-precondition', 'This shipment was cancelled. Create a new one first.');
  if (!s.awb && action !== 'cancel') throw new HttpsError('failed-precondition', 'No AWB assigned yet. Create the shipment again to assign one.');
  switch (action) {
    case 'label': {
      const url = await courier('generate the label', () => sp.generateLabel(s.shipmentId));
      await snap.ref.update({ labelUrl: url, updatedAt: Date.now() });
      return { url };
    }
    case 'manifest': {
      const url = await courier('generate the manifest', () => sp.generateManifest(s.shipmentId));
      await snap.ref.update({ manifestUrl: url, updatedAt: Date.now() });
      return { url };
    }
    case 'pickup':
      await courier('schedule the pickup', () => sp.schedulePickup(s.shipmentId));
      await snap.ref.update({ pickupRequestedAt: Date.now(), status: 'pickup_scheduled', updatedAt: Date.now() });
      return { ok: true };
    case 'track': {
      const t = await courier('fetch tracking', () => sp.track(s.awb!));
      await applyTrackingStatus(orderId, t.status, t.events, t.trackingUrl);
      return t;
    }
    case 'cancel':
      await cancelShipmentForOrder(orderId, `admin:${a.uid}`);
      return { ok: true };
  }
});

async function applyTrackingStatus(orderId: string, raw: string | null, events: { status: string; at: number; location?: string }[] = [], trackingUrl?: string | null) {
  const upper = (raw ?? '').trim().toUpperCase();
  const update: Record<string, unknown> = { lastStatus: raw, lastCheckedAt: Date.now(), updatedAt: Date.now() };
  if (events.length) update.events = [...events].sort((x, y) => y.at - x.at).slice(0, 50);
  if (trackingUrl) update.trackingUrl = trackingUrl;
  if (SHIPMENT_TERMINAL.includes(upper)) update.active = false;
  if (upper === 'CANCELED' || upper === 'CANCELLED') update.status = 'cancelled';
  await shipmentRef(orderId).set(update, { merge: true });
  if (!raw) return;
  const order = await getOrder(orderId);
  const orderUpdate: Record<string, unknown> = { 'shipment.status': raw, updatedAt: Date.now() };
  if (trackingUrl) orderUpdate['shipment.trackingUrl'] = trackingUrl;
  const problem = shiprocketException(raw);
  if (problem) orderUpdate.needsAttention = `${raw}: ${problem}`;
  if (upper.startsWith('RTO') && order.status !== 'rto')
    orderUpdate.needsAttention = order.paymentStatus === 'paid'
      ? 'Parcel is returning to origin (RTO). Refund the customer once it is back and checked.'
      : 'Parcel is returning to origin (RTO). COD was not collected; stock returns when it reaches the warehouse.';
  await ordersCol().doc(orderId).update(orderUpdate);

  const to = mapShiprocketStatus(raw);
  if (!to) return; // informational, exception or courier-side cancellation: never changes the customer's order
  // Walk through intermediate steps so the timeline stays consistent (packed -> shipped -> ...).
  const path: Record<string, Order['status'][]> = {
    shipped: ['shipped'],
    out_for_delivery: ['shipped', 'out_for_delivery'],
    delivered: ['shipped', 'delivered'],
    rto: ['shipped', 'rto'],
  };
  // Only walk forward: skip steps the order has already passed (e.g. DELIVERED after OUT FOR DELIVERY
  // must not step back through "shipped"). A plain "shipped" after out_for_delivery is a failed
  // delivery attempt and is applied as-is.
  const rank: Partial<Record<Order['status'], number>> = { packed: 1, shipped: 2, out_for_delivery: 3, delivered: 4, rto: 4 };
  const current = rank[order.status] ?? 0;
  if (current === 0 && !SHIPPABLE.includes(order.status)) {
    logger.warn('tracking update for an order that is not being shipped', { orderId, status: order.status, raw });
    return;
  }
  const steps = to === 'shipped' ? ['shipped' as const] : (path[to] ?? [to]).filter((st) => (rank[st] ?? 99) > current);
  if (to === 'shipped' && current >= 2 && order.status !== 'out_for_delivery') return; // duplicate / late scan
  if (to === 'shipped' && current >= 4) return; // late/out-of-order event after delivery or RTO
  if (['payment_confirmed', 'cod_confirmed', 'processing'].includes(order.status)) {
    await transitionOrder(orderId, order.status === 'processing' ? 'packed' : 'processing', 'shiprocket');
    if (order.status !== 'processing') await transitionOrder(orderId, 'packed', 'shiprocket');
  }
  for (const st of steps) {
    await transitionOrder(orderId, st, 'shiprocket', {
      note: raw,
      extra: st === 'delivered' && order.paymentMethod === 'cod' ? { paymentStatus: 'cod_collected' } : {},
    });
  }
  if (upper === 'RTO DELIVERED') {
    // Parcel is back at the warehouse: return stock once.
    await db.runTransaction(async (tx) => {
      const o = await getOrder(orderId);
      await releaseOrderStockTx(tx, o, 'rto', 'RTO delivered to warehouse');
    });
    await ordersCol().doc(orderId).update({
      needsAttention: order.paymentStatus === 'paid' ? 'RTO parcel is back at the warehouse and stock is restored — refund the customer.' : 'RTO parcel is back at the warehouse and stock is restored.',
    });
  }
}

function tokenOk(given: string, expected: string) {
  const a = Buffer.from(given), b = Buffer.from(expected);
  return Boolean(expected) && a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Courier tracking webhook (Shiprocket → Settings → API → Webhooks). Named without "shiprocket"/"sr"/"kr" because
 * Shiprocket refuses webhook URLs containing those words. Authenticated by the x-api-key token.
 */
export const courierWebhook = onRequest({ region: REGION, secrets: [SHIPROCKET_WEBHOOK_TOKEN] }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }
  if (!tokenOk(String(req.get('x-api-key') ?? ''), cfg(SHIPROCKET_WEBHOOK_TOKEN))) { res.status(401).send('unauthorised'); return; }
  const b = req.body as { awb?: string | number; current_status?: string; shipment_status?: string; order_id?: string; is_return?: number | boolean; scans?: Array<{ date: string; activity: string; location: string; 'sr-status-label'?: string }> };
  try {
    let orderId: string | null = null;
    if (b.awb) {
      const q = await db.collection('shipments').where('awb', '==', String(b.awb)).limit(1).get();
      if (!q.empty) orderId = q.docs[0].id;
    }
    if (!orderId && b.order_id) {
      // Our reference at the courier is the order number, or "<order number>-R<n>" for a re-created shipment.
      const q = await db.collection('shipments').where('channelOrderId', '==', String(b.order_id)).limit(1).get();
      if (!q.empty) orderId = q.docs[0].id;
      else {
        const o = await ordersCol().where('orderNumber', '==', String(b.order_id)).limit(1).get();
        if (!o.empty) orderId = o.docs[0].id;
      }
    }
    const status = b.current_status ?? b.shipment_status ?? '';
    if (!orderId && b.awb) {
      // A reverse pickup (customer return) moves the return, never the order's delivery status.
      const r = await db.collection('returns').where('pickup.awb', '==', String(b.awb)).limit(1).get();
      if (!r.empty) { await applyReturnTracking(r.docs[0].id, status); res.status(200).send('ok'); return; }
    }
    if (!orderId) { res.status(200).send('unknown shipment'); return; }
    await shipmentRef(orderId).set({ webhookEvents: FieldValue.arrayUnion({ status, awb: String(b.awb ?? ''), at: Date.now() }) }, { merge: true });
    const s = (await shipmentRef(orderId).get()).data();
    // Updates for an old (cancelled) AWB or for a reverse pickup must not move the order.
    if (b.is_return === true || b.is_return === 1 || (b.awb && s?.awb && String(b.awb) !== s.awb)) { res.status(200).send('recorded'); return; }
    const events = (b.scans ?? []).map((e) => ({ status: e['sr-status-label'] || e.activity, location: e.location, at: Date.parse(e.date.replace(' ', 'T') + '+05:30') || Date.now() }));
    await applyTrackingStatus(orderId, status || null, events);
    res.status(200).send('ok');
  } catch (e) {
    logger.error('courier webhook failed', e);
    res.status(500).send('error');
  }
});

/**
 * Admin: book a courier reverse pickup for an approved return. The courier collects the items from the customer's
 * address and brings them to our pickup address (Ludhiana). Locked against double clicks; a failed booking can be retried.
 */
export const adminCreateReturnPickup = onCall({ region: REGION, secrets: [...SHIPPING_SECRETS, ...EMAIL_SECRETS] }, async (req) => {
  await requireAdmin(req);
  const { returnId } = parse(z.object({ returnId: z.string().min(1).max(64) }), req.data);
  const sp = requireProvider();
  const ref = db.collection('returns').doc(returnId);
  const now = Date.now();
  const ret = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw new HttpsError('not-found', 'Return not found.');
    const r = { id: s.id, ...(s.data() as Omit<ReturnRequest, 'id'>) } as ReturnRequest;
    if (r.status !== 'approved') throw new HttpsError('failed-precondition', 'Approve the return before booking a pickup.');
    if (r.pickup?.status === 'booked') throw new HttpsError('already-exists', `Pickup already booked (AWB ${r.pickup.awb}).`);
    if (r.pickup?.status === 'creating' && now - r.pickup.updatedAt < 60000) throw new HttpsError('aborted', 'A pickup is already being booked. Wait a moment and refresh.');
    tx.update(ref, { 'pickup.status': 'creating', 'pickup.updatedAt': now, 'pickup.createdAt': r.pickup?.createdAt ?? now });
    return r;
  });
  try {
    const order = await getOrder(ret.orderId);
    const locations = await courier('list pickup addresses', () => sp.pickupLocations());
    const warehouse = locations.find((l) => l.name === cfg(SHIPROCKET_PICKUP_LOCATION));
    if (!warehouse) throw new HttpsError('failed-precondition', `Pickup address “${cfg(SHIPROCKET_PICKUP_LOCATION)}” not found in Shiprocket. Check Admin → Settings → Check Shiprocket setup.`);
    const attempt = (ret.history.filter((h) => h.note === 'pickup-failed').length) + 1;
    const channelOrderId = `${order.orderNumber}-RET${attempt > 1 ? attempt : ''}`;
    const units = ret.items.map((i) => ({ qty: i.qty }));
    const created = await courier('create the return pickup', () => sp.createReturn(order, ret.items, warehouse, estimateParcel(units), channelOrderId));
    const awb = await courier('assign a courier to the return', () => sp.assignAwb(created.shipmentId, null, true));
    await ref.update({
      pickup: { provider: sp.name, channelOrderId, providerOrderId: created.providerOrderId, shipmentId: created.shipmentId, awb: awb.awb, courierName: awb.courierName, status: 'booked', lastStatus: null, events: [], error: null, createdAt: ret.pickup?.createdAt ?? now, updatedAt: Date.now() },
      history: FieldValue.arrayUnion({ status: 'approved', at: Date.now(), note: `Pickup booked: ${awb.courierName} AWB ${awb.awb}` }),
    });
    await sendMessage({
      to: order.email, userId: order.userId, orderId: order.id, template: 'return_pickup', dedupeKey: `return_pickup_${returnId}_${awb.awb}`,
      subject: `Return pickup booked · ${order.orderNumber}`,
      html: layout('Your return pickup is booked', `<p style="font-size:14px;line-height:1.6">${esc(awb.courierName || 'Our courier partner')} will collect your return from the delivery address in the next 1–3 working days. Please keep the items packed with their tags.</p><p style="font-size:13px">Return AWB <b>${esc(awb.awb)}</b> · Order ${esc(order.orderNumber)}</p>`),
    }).catch((e) => logger.warn('return pickup email failed', e));
    return { ok: true, awb: awb.awb, courierName: awb.courierName };
  } catch (e) {
    await ref.update({ 'pickup.status': 'failed', 'pickup.error': (e as Error).message.slice(0, 300), 'pickup.updatedAt': Date.now(), history: FieldValue.arrayUnion({ status: 'approved', at: Date.now(), note: 'pickup-failed' }) });
    throw e;
  }
});

/** Courier updates for a return parcel: once the courier has it, the return (and order) move to "picked up". */
export async function applyReturnTracking(returnId: string, status: string) {
  const ref = db.collection('returns').doc(returnId);
  const now = Date.now();
  const s = status.toUpperCase();
  const pickedUp = /PICKED UP|IN TRANSIT|OUT FOR DELIVERY|DELIVERED|REACHED/.test(s) && !/NOT PICKED|PICKUP EXCEPTION|CANCEL/.test(s);
  const moved = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const r = snap.data() as ReturnRequest | undefined;
    if (!r) return null;
    const upd: Record<string, unknown> = { 'pickup.lastStatus': status, 'pickup.updatedAt': now, 'pickup.events': FieldValue.arrayUnion({ status, at: now }) };
    if (pickedUp && r.status === 'approved') { upd.status = 'picked_up'; upd.history = FieldValue.arrayUnion({ status: 'picked_up', at: now, note: `Courier: ${status}` }); }
    tx.update(ref, upd);
    return upd.status ? r.orderId : null;
  });
  if (moved) await transitionOrder(moved, 'return_picked_up', 'shiprocket', { note: 'Return collected by courier' });
}

/** Safety net for missed webhooks: refresh tracking for active shipments not updated in the last 3 hours. */
export const syncShipments = onSchedule({ region: REGION, schedule: 'every 3 hours', secrets: SHIPPING_SECRETS }, async () => {
  await syncShipmentsNow();
});

export async function syncShipmentsNow(staleMs = 3 * 3600 * 1000) {
  const sp = getShippingProvider();
  if (!sp.configured()) return { checked: 0 };
  const q = await db.collection('shipments').where('active', '==', true).limit(200).get();
  let checked = 0;
  for (const d of q.docs) {
    const s = d.data();
    if (!s.awb || (s.lastCheckedAt ?? 0) > Date.now() - staleMs) continue;
    try {
      const t = await sp.track(s.awb);
      await applyTrackingStatus(d.id, t.status, t.events, t.trackingUrl);
      checked++;
    } catch (e) {
      logger.warn('tracking refresh failed', { orderId: d.id, error: (e as Error).message });
    }
  }
  return { checked };
}

export { applyTrackingStatus };
