import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { REGION, SHIPPING_SECRETS, SHIPROCKET_WEBHOOK_TOKEN, cfg, db, logger, parse, requireAdmin, FieldValue } from './lib/core';
import { getShippingProvider, estimateParcel } from './lib/shipping';
import { getOrder, transitionOrder, ordersCol, releaseOrderStockTx } from './lib/orders';
import { mapShiprocketStatus, type Order } from '../../shared';

const shipmentRef = (orderId: string) => db.collection('shipments').doc(orderId);

function requireProvider() {
  const sp = getShippingProvider();
  if (!sp.configured())
    throw new HttpsError('failed-precondition', 'Shiprocket is not configured. Add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD secrets.', { code: 'shipping-not-configured' });
  return sp;
}

/** Admin: create the Shiprocket order + shipment and assign an AWB. */
export const adminCreateShipment = onCall({ region: REGION, secrets: SHIPPING_SECRETS }, async (req) => {
  await requireAdmin(req);
  const { orderId, courierId, weightKg } = parse(z.object({
    orderId: z.string().min(1).max(64),
    courierId: z.number().int().positive().nullish(),
    weightKg: z.number().min(0.1).max(30).nullish(),
  }), req.data);
  const sp = requireProvider();
  const order = await getOrder(orderId);
  if (!['payment_confirmed', 'cod_confirmed', 'processing', 'packed'].includes(order.status))
    throw new HttpsError('failed-precondition', `Order status ${order.status} is not ready for shipping.`);
  const existing = (await shipmentRef(orderId).get()).data();
  if (existing?.awb) return { ok: true, awb: existing.awb, already: true };

  const parcel = estimateParcel(order.items);
  if (weightKg) parcel.weightKg = weightKg;
  let shipmentId = existing?.shipmentId as string | undefined;
  let providerOrderId = existing?.providerOrderId as string | undefined;
  if (!shipmentId) {
    const created = await sp.createShipment(order, parcel);
    shipmentId = created.shipmentId; providerOrderId = created.providerOrderId;
    await shipmentRef(orderId).set({
      orderId, orderNumber: order.orderNumber, provider: sp.name, providerOrderId, shipmentId, parcel,
      status: 'created', events: [], createdAt: Date.now(), updatedAt: Date.now(),
    }, { merge: true });
  }
  const awb = await sp.assignAwb(shipmentId, courierId);
  await shipmentRef(orderId).set({ awb: awb.awb, courierName: awb.courierName, courierId: awb.courierId, status: 'awb_assigned', updatedAt: Date.now() }, { merge: true });
  await ordersCol().doc(orderId).update({
    shipment: { provider: sp.name, awb: awb.awb, courierName: awb.courierName, trackingUrl: `https://shiprocket.co/tracking/${awb.awb}`, status: 'awb_assigned' },
    updatedAt: Date.now(),
  });
  return { ok: true, awb: awb.awb, courierName: awb.courierName };
});

/** Admin: label / manifest / pickup / track / cancel for an existing shipment. */
export const adminShipmentAction = onCall({ region: REGION, secrets: SHIPPING_SECRETS }, async (req) => {
  await requireAdmin(req);
  const { orderId, action } = parse(z.object({ orderId: z.string().min(1).max(64), action: z.enum(['label', 'manifest', 'pickup', 'track', 'cancel']) }), req.data);
  const sp = requireProvider();
  const snap = await shipmentRef(orderId).get();
  if (!snap.exists) throw new HttpsError('not-found', 'No shipment for this order yet.');
  const s = snap.data() as { shipmentId: string; providerOrderId: string; awb?: string };
  switch (action) {
    case 'label': {
      const url = await sp.generateLabel(s.shipmentId);
      await snap.ref.update({ labelUrl: url, updatedAt: Date.now() });
      return { url };
    }
    case 'manifest': {
      const url = await sp.generateManifest(s.shipmentId);
      await snap.ref.update({ manifestUrl: url, updatedAt: Date.now() });
      return { url };
    }
    case 'pickup':
      await sp.schedulePickup(s.shipmentId);
      await snap.ref.update({ pickupRequestedAt: Date.now(), status: 'pickup_scheduled', updatedAt: Date.now() });
      return { ok: true };
    case 'track': {
      if (!s.awb) throw new HttpsError('failed-precondition', 'No AWB assigned yet.');
      const t = await sp.track(s.awb);
      await applyTrackingStatus(orderId, t.status, t.events, t.trackingUrl);
      return t;
    }
    case 'cancel':
      await sp.cancel(s.providerOrderId);
      await snap.ref.update({ status: 'cancelled', cancelledAt: Date.now(), updatedAt: Date.now() });
      await ordersCol().doc(orderId).update({ 'shipment.status': 'cancelled', updatedAt: Date.now() });
      return { ok: true };
  }
});

async function applyTrackingStatus(orderId: string, raw: string | null, events: { status: string; at: number; location?: string }[] = [], trackingUrl?: string | null) {
  const update: Record<string, unknown> = { lastStatus: raw, updatedAt: Date.now() };
  if (events.length) update.events = events.slice(0, 50);
  if (trackingUrl) update.trackingUrl = trackingUrl;
  await shipmentRef(orderId).set(update, { merge: true });
  if (!raw) return;
  await ordersCol().doc(orderId).update({ 'shipment.status': raw, ...(trackingUrl ? { 'shipment.trackingUrl': trackingUrl } : {}), updatedAt: Date.now() });
  const to = mapShiprocketStatus(raw);
  if (!to) return;
  const order = await getOrder(orderId);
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
  const steps = to === 'shipped' ? ['shipped' as const] : (path[to] ?? [to]).filter((st) => (rank[st] ?? 99) > current);
  if (steps.length === 1 && steps[0] === order.status) return; // duplicate event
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
  if (raw.toUpperCase() === 'RTO DELIVERED') {
    // Parcel is back at the warehouse: return stock once.
    await db.runTransaction(async (tx) => {
      const o = await getOrder(orderId);
      await releaseOrderStockTx(tx, o, 'rto', 'RTO delivered to warehouse');
    });
  }
}

/** Shiprocket tracking webhook. Configure the URL and token in Shiprocket → Settings → API → Webhooks. */
export const shiprocketWebhook = onRequest({ region: REGION, secrets: [SHIPROCKET_WEBHOOK_TOKEN] }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }
  const token = cfg(SHIPROCKET_WEBHOOK_TOKEN);
  if (!token || req.get('x-api-key') !== token) { res.status(401).send('unauthorised'); return; }
  const b = req.body as { awb?: string; current_status?: string; shipment_status?: string; order_id?: string; sr_order_id?: number; scans?: Array<{ date: string; activity: string; location: string; 'sr-status-label'?: string }> };
  try {
    let orderId: string | null = null;
    if (b.awb) {
      const q = await db.collection('shipments').where('awb', '==', String(b.awb)).limit(1).get();
      if (!q.empty) orderId = q.docs[0].id;
    }
    if (!orderId && b.order_id) {
      const q = await ordersCol().where('orderNumber', '==', String(b.order_id)).limit(1).get();
      if (!q.empty) orderId = q.docs[0].id;
    }
    if (!orderId) { res.status(200).send('unknown shipment'); return; }
    await shipmentRef(orderId).set({ webhookEvents: FieldValue.arrayUnion({ status: b.current_status ?? b.shipment_status ?? '', at: Date.now() }) }, { merge: true });
    const events = (b.scans ?? []).map((e) => ({ status: e['sr-status-label'] || e.activity, location: e.location, at: Date.parse(e.date.replace(' ', 'T') + '+05:30') || Date.now() }));
    await applyTrackingStatus(orderId, b.current_status ?? b.shipment_status ?? null, events);
    res.status(200).send('ok');
  } catch (e) {
    logger.error('shiprocket webhook failed', e);
    res.status(500).send('error');
  }
});

export { applyTrackingStatus };
