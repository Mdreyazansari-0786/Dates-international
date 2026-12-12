// Phase 7 — Shiprocket, against the local test double (backend/scripts/mock-gateways.mjs).
// Simulated PINs: 141xxx local (incl. a next-day prepaid-only courier), 98xxxx no COD, 99xxxx not serviceable, 97xxxx courier API down.
// Real-account checks are in docs/TESTING.md § Shiprocket.
import { describe, it, expect, afterAll } from 'vitest';
import {
  newClient, cleanup, makeProduct, address, key, stockOf, orderDoc, adb, simulatePay, simulateTracking, devJob,
  shiprocketStats, shiprocketOrder, setCourierTracking, courierEvent,
} from './helpers';

afterAll(cleanup);

const at = (pincode: string) => ({ ...address, pincode, city: 'Test City', state: 'Maharashtra' });
const shipDoc = async (orderId: string) => (await adb.collection('shipments').doc(orderId).get()).data()!;

async function order(opts: { pay?: 'cod' | 'razorpay'; pincode?: string; express?: boolean; stock?: number; qty?: number } = {}) {
  const c = await newClient();
  const p = await makeProduct({ price: 150000, stock: [opts.stock ?? 5] });
  const r = await c.call<any>('createOrder', {
    items: [{ productId: p.id, variantId: p.variants[0], qty: opts.qty ?? 1 }], address: at(opts.pincode ?? '400001'), email: 'buyer@test.dates', phone: '9876543210',
    shippingMethod: opts.express ? 'express' : 'standard', paymentMethod: opts.pay ?? 'cod', idempotencyKey: key(),
  });
  if (opts.pay === 'razorpay') await simulatePay(r.razorpay.orderId); // webhook confirms the payment
  return { c, p, orderId: r.orderId as string, orderNumber: r.orderNumber as string };
}

let adminP: ReturnType<typeof newClient> | null = null;
const admin = () => (adminP ??= newClient({ admin: true }));

describe('Phase 7 · authentication and pickup address', () => {
  it('logs in to Shiprocket and finds the Ludhiana 141008 pickup address; admin only', async () => {
    const a = await admin();
    const s = await a.call<any>('adminShippingSetup');
    expect(s).toMatchObject({ configured: true, found: true, pinMatches: true, pickup: { name: 'Ludhiana Warehouse', pincode: '141008' } });
    const customer = await newClient();
    await expect(customer.call('adminShippingSetup')).rejects.toThrow(/Admin/);
    // the courier login token is cached server-side, never readable by browsers
    expect((await adb.doc('system/shiprocketToken').get()).exists).toBe(true);
  });

  it('a cached token from another API address or user is not reused (switching dummy → real account logs in again)', async () => {
    const ref = adb.doc('system/shiprocketToken');
    await ref.set({ token: 'token-from-the-dummy-or-another-user', expiresAt: Date.now() + 86_400_000, account: 'another-account' });
    const a = await admin();
    expect(await a.call<any>('adminShippingSetup')).toMatchObject({ configured: true, found: true });
    const d = (await ref.get()).data()!;
    expect(d.token).toBe('mock-shiprocket-token');
    expect(d.account).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(d)).not.toMatch(/@/); // only a hash of the API user is stored, never the email
  });

  it('backend:local connection check (emulator only) signs in and finds the pickup address, without contact details', async () => {
    const r = await devJob('shiprocket');
    expect(r).toMatchObject({ configured: true, dummy: true, signedIn: true, found: true, pinMatches: true, pickup: { name: 'Ludhiana Warehouse', pincode: '141008' } });
    expect(r.locations[0]).toEqual({ name: expect.any(String), city: expect.any(String), pincode: expect.any(String) });
  });
});

describe('Phase 7 · serviceability, couriers and rates', () => {
  it('refuses orders to PIN codes no courier serves, and COD where no courier collects cash (server-side)', async () => {
    const c = await newClient();
    const noCod = await c.call<any>('checkServiceability', { pincode: '980001', cod: true });
    expect(noCod).toMatchObject({ serviceable: true, codAvailable: false });
    await expect(order({ pincode: '990001' })).rejects.toThrow(/do not deliver/);
    await expect(order({ pincode: '980001', pay: 'cod' })).rejects.toThrow(/Cash on Delivery is not available/);
    const prepaid = await order({ pincode: '980001', pay: 'razorpay' });
    expect((await orderDoc(prepaid.orderId)).paymentStatus).toBe('paid');
  });

  it('a courier outage does not lose the sale: the order is taken as standard and flagged', async () => {
    const c = await newClient();
    const svc = await c.call<any>('checkServiceability', { pincode: '970001' });
    expect(svc.serviceable).toBeNull();
    expect(svc.message).toMatch(/could not check/);
    const o = await order({ pincode: '970001' });
    expect((await orderDoc(o.orderId)).needsAttention).toMatch(/could not be checked/);
  });

  it('shows the admin only usable couriers with rates and delivery estimates', async () => {
    const a = await admin();
    const cod = await order({ pay: 'cod' });
    const q = await a.call<any>('adminShippingQuote', { orderId: cod.orderId });
    expect(q.couriers.map((c: any) => c.courierId).sort()).toEqual([10, 20]);
    expect(q.couriers.every((c: any) => c.cod && c.rate > 0 && c.etdDays > 0)).toBe(true);
    expect(q.suggestedCourierId).toBe(20); // Shiprocket's recommendation
    expect(q.parcel.weightKg).toBe(0.5); // typical 500 g parcel
    const local = await order({ pay: 'razorpay', pincode: '141002' });
    const q2 = await a.call<any>('adminShippingQuote', { orderId: local.orderId, weightKg: 1 });
    expect(q2.couriers.map((c: any) => c.courierId)).toContain(30); // prepaid can use the next-day courier
    expect(q2.parcel.weightKg).toBe(1);
  });

  it('express is only sold when a courier confirms next-day delivery, and ships with that courier', async () => {
    await expect(order({ express: true, pincode: '400001', pay: 'razorpay' })).rejects.toThrow(/Express/);
    await expect(order({ express: true, pincode: '141002', pay: 'cod' })).rejects.toThrow(/Express/); // next-day courier has no COD
    const a = await admin();
    const o = await order({ express: true, pincode: '141002', pay: 'razorpay' });
    const s = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    expect(s.courierName).toBe('Local Same Day');
    // choosing a slower courier for an express order needs an explicit override and flags a refund
    const o2 = await order({ express: true, pincode: '141002', pay: 'razorpay' });
    await expect(a.call('adminCreateShipment', { orderId: o2.orderId, courierId: 10 })).rejects.toThrow(/next-day/);
    await a.call('adminCreateShipment', { orderId: o2.orderId, courierId: 10, allowSlowerExpress: true });
    expect((await orderDoc(o2.orderId)).needsAttention).toMatch(/refund the express fee/);
  });
});

describe('Phase 7 · shipment creation, AWB, label, manifest, pickup', () => {
  it('creates one courier order even on a double click; COD vs prepaid is sent correctly', async () => {
    const a = await admin();
    const o = await order({ pay: 'cod' });
    const before = await shiprocketStats();
    const both = await Promise.allSettled([a.call<any>('adminCreateShipment', { orderId: o.orderId }), a.call<any>('adminCreateShipment', { orderId: o.orderId })]);
    expect(both.some((r) => r.status === 'fulfilled')).toBe(true);
    const after = await shiprocketStats();
    expect(after.created - before.created).toBe(1);
    const again = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    expect(again.already).toBe(true);
    const sr = await shiprocketOrder(o.orderNumber);
    expect(sr.payload).toMatchObject({ payment_method: 'COD', pickup_location: 'Ludhiana Warehouse', billing_pincode: '400001', weight: 0.5 });
    const ord = await orderDoc(o.orderId);
    expect(ord.status).toBe('processing');
    expect(ord.shipment.awb).toMatch(/^MOCKAWB/);

    const pre = await order({ pay: 'razorpay' });
    await a.call('adminCreateShipment', { orderId: pre.orderId });
    expect((await shiprocketOrder(pre.orderNumber)).payload.payment_method).toBe('Prepaid');
  });

  it('label, manifest and pickup are stored; unpaid orders cannot be shipped', async () => {
    const a = await admin();
    const o = await order();
    await expect(a.call('adminShipmentAction', { orderId: o.orderId, action: 'label' })).rejects.toThrow(/No shipment/);
    await a.call('adminCreateShipment', { orderId: o.orderId });
    expect((await a.call<any>('adminShipmentAction', { orderId: o.orderId, action: 'label' })).url).toMatch(/label\.pdf/);
    expect((await a.call<any>('adminShipmentAction', { orderId: o.orderId, action: 'manifest' })).url).toMatch(/manifest\.pdf/);
    await a.call('adminShipmentAction', { orderId: o.orderId, action: 'pickup' });
    expect(await shipDoc(o.orderId)).toMatchObject({ status: 'pickup_scheduled', labelUrl: expect.any(String), manifestUrl: expect.any(String) });

    const c = await newClient();
    const p = await makeProduct({ stock: [2] });
    const unpaid = await c.call<any>('createOrder', { items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }], address: at('400001'), email: 'b@test.dates', phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'razorpay', idempotencyKey: key() });
    await expect(a.call('adminCreateShipment', { orderId: unpaid.orderId })).rejects.toThrow(/not ready/);
  });
});

describe('Phase 7 · tracking, webhooks and delivery status', () => {
  it('scheduled sync picks up a status whose webhook was missed', async () => {
    const a = await admin();
    const o = await order();
    const s = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    await setCourierTracking(s.awb, 'OUT FOR DELIVERY');
    await devJob('syncShipments', { staleMs: 0 });
    const ord = await orderDoc(o.orderId);
    expect(ord.status).toBe('out_for_delivery');
    expect((await shipDoc(o.orderId)).active).toBe(true);
    await setCourierTracking(s.awb, 'DELIVERED');
    await devJob('syncShipments', { staleMs: 0 });
    expect((await orderDoc(o.orderId)).paymentStatus).toBe('cod_collected');
    expect((await shipDoc(o.orderId)).active).toBe(false); // no more polling after delivery
  });

  it('failed delivery attempts are flagged without moving the order backwards; duplicates are ignored', async () => {
    const a = await admin();
    const o = await order();
    const s = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    await simulateTracking(s.awb, 'PICKED UP');
    await simulateTracking(s.awb, 'IN TRANSIT-AT DESTINATION HUB');
    await simulateTracking(s.awb, 'IN TRANSIT');
    let ord = await orderDoc(o.orderId);
    expect(ord.status).toBe('shipped');
    expect(ord.statusHistory.filter((e: any) => e.status === 'shipped')).toHaveLength(1);
    await simulateTracking(s.awb, 'UNDELIVERED');
    ord = await orderDoc(o.orderId);
    expect(ord.status).toBe('shipped');
    expect(ord.needsAttention).toMatch(/Delivery attempt failed/);
  });

  it('a courier-side CANCELED update cancels the shipment, never the customer order', async () => {
    const a = await admin();
    const o = await order({ stock: 2 });
    const s = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    await simulateTracking(s.awb, 'CANCELED');
    const ord = await orderDoc(o.orderId);
    expect(ord.status).toBe('processing');
    expect(await stockOf(o.p.variants[0])).toBe(1);
    expect((await shipDoc(o.orderId)).status).toBe('cancelled');
  });
});

describe('Phase 7 · cancellation', () => {
  it('admin cancels a shipment and re-creates it with a new courier reference; the old AWB no longer moves the order', async () => {
    const a = await admin();
    const o = await order();
    const first = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    const before = await shiprocketStats();
    await a.call('adminShipmentAction', { orderId: o.orderId, action: 'cancel' });
    expect((await shiprocketStats()).cancelled - before.cancelled).toBe(1);
    await expect(a.call('adminShipmentAction', { orderId: o.orderId, action: 'label' })).rejects.toThrow(/cancelled/);
    const second = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    expect(second.awb).not.toBe(first.awb);
    const sd = await shipDoc(o.orderId);
    expect(sd.channelOrderId).toBe(`${o.orderNumber}-R2`);
    expect(sd.history[0].awb).toBe(first.awb);
    const r = await courierEvent({ awb: first.awb, status: 'DELIVERED', orderNumber: o.orderNumber });
    expect(r.text).toBe('recorded');
    expect((await orderDoc(o.orderId)).status).toBe('processing');
  });

  it('cancelling an order cancels its courier shipment; once with the courier, cancellation is refused', async () => {
    const a = await admin();
    const o = await order({ stock: 2 });
    await a.call('adminCreateShipment', { orderId: o.orderId });
    const before = await shiprocketStats();
    await o.c.call('cancelMyOrder', { orderId: o.orderId });
    expect((await shiprocketStats()).cancelled - before.cancelled).toBe(1);
    expect((await orderDoc(o.orderId)).status).toBe('cancelled');
    expect(await stockOf(o.p.variants[0])).toBe(2);

    const o2 = await order({ stock: 2 });
    const s2 = await a.call<any>('adminCreateShipment', { orderId: o2.orderId });
    await simulateTracking(s2.awb, 'PICKED UP');
    await expect(a.call('adminUpdateOrderStatus', { orderId: o2.orderId, status: 'cancelled' })).rejects.toThrow();
    await expect(o2.c.call('cancelMyOrder', { orderId: o2.orderId })).rejects.toThrow();
    expect((await orderDoc(o2.orderId)).status).toBe('shipped');
  });
});

describe('Phase 7 · RTO', () => {
  it('a returned-to-origin prepaid parcel restocks once and asks for a refund', async () => {
    const a = await admin();
    const o = await order({ pay: 'razorpay', stock: 3 });
    const s = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    expect(await stockOf(o.p.variants[0])).toBe(2);
    await simulateTracking(s.awb, 'IN TRANSIT');
    await simulateTracking(s.awb, 'RTO INITIATED');
    let ord = await orderDoc(o.orderId);
    expect(ord.status).toBe('rto');
    expect(ord.needsAttention).toMatch(/Refund the customer/);
    expect(await stockOf(o.p.variants[0])).toBe(2); // still on its way back
    await simulateTracking(s.awb, 'RTO IN TRANSIT');
    await simulateTracking(s.awb, 'RTO DELIVERED');
    await simulateTracking(s.awb, 'RTO DELIVERED'); // duplicate webhook
    ord = await orderDoc(o.orderId);
    expect(await stockOf(o.p.variants[0])).toBe(3); // restocked exactly once
    expect(ord.needsAttention).toMatch(/refund the customer/);
    const moves = await adb.collection('inventoryMovements').where('orderId', '==', o.orderId).where('type', '==', 'rto').get();
    expect(moves.size).toBe(1);
  });

  it('an RTO on a COD order restocks and records that no cash was collected', async () => {
    const a = await admin();
    const o = await order({ stock: 1 });
    const s = await a.call<any>('adminCreateShipment', { orderId: o.orderId });
    await simulateTracking(s.awb, 'RTO INITIATED');
    expect((await orderDoc(o.orderId)).needsAttention).toMatch(/COD was not collected/);
    await simulateTracking(s.awb, 'RTO DELIVERED');
    const ord = await orderDoc(o.orderId);
    expect(ord.status).toBe('rto');
    expect(ord.paymentStatus).toBe('cod_pending');
    expect(await stockOf(o.p.variants[0])).toBe(1);
  });
});
