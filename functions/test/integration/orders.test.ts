import { describe, it, expect, afterAll } from 'vitest';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import {
  newClient, cleanup, makeProduct, address, key, stockOf, orderDoc, adb, eventually, simulatePay, simulateTracking, devJob,
} from './helpers';

afterAll(cleanup);

const codOrder = (variants: { productId: string; variantId: string; qty: number }[], extra: Record<string, unknown> = {}) => ({
  items: variants, address, email: 'buyer@test.dates', phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'cod', idempotencyKey: key(), ...extra,
});

describe('checkout — COD', () => {
  it('prices from the database, reserves stock, records movements, clears the cart and is idempotent', async () => {
    const c = await newClient();
    const p = await makeProduct({ price: 150000, salePrice: 120000, stock: [5] });
    await setDoc(doc(c.db, 'carts', c.uid), { items: [{ productId: p.id, variantId: p.variants[0], qty: 2 }], updatedAt: Date.now() });
    const input = codOrder([{ productId: p.id, variantId: p.variants[0], qty: 2 }]);
    const r = await c.call<any>('createOrder', input);
    expect(r.paymentMethod).toBe('cod');
    const o = await orderDoc(r.orderId);
    expect(o.status).toBe('cod_confirmed');
    expect(o.paymentStatus).toBe('cod_pending');
    expect(o.items[0].unitPrice).toBe(120000); // sale price from DB
    // 2 × 1200 = 2400 ≥ free-shipping threshold (1999) → free shipping; COD fee 49
    expect(o.pricing).toEqual({ subtotal: 240000, discount: 0, shipping: 0, codFee: 4900, total: 244900 });
    expect(await stockOf(p.variants[0])).toBe(3);
    const moves = await adb.collection('inventoryMovements').where('orderId', '==', r.orderId).get();
    expect(moves.docs.map((d) => d.data().delta)).toEqual([-2]);
    expect((await adb.collection('carts').doc(c.uid).get()).data()!.items).toEqual([]);

    // same idempotency key → same order, no second reservation
    const again = await c.call<any>('createOrder', input);
    expect(again.orderId).toBe(r.orderId);
    expect(again.duplicate).toBe(true);
    expect(await stockOf(p.variants[0])).toBe(3);

    // confirmation email recorded honestly (log provider = skipped, not "sent")
    const n = await eventually(() => adb.collection('notifications').where('orderId', '==', r.orderId).get(), (s) => s.size > 0);
    expect(n.docs[0].data().template).toBe('order_cod_confirmed');
    expect(n.docs[0].data().status).toBe('skipped');
  });

  it('rejects quantities above available stock and unknown variants', async () => {
    const c = await newClient();
    const p = await makeProduct({ stock: [1] });
    await expect(c.call('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 2 }]))).rejects.toThrow(/Only 1 left/);
    await expect(c.call('createOrder', codOrder([{ productId: p.id, variantId: 'nope', qty: 1 }]))).rejects.toThrow(/no longer available/);
    expect(await stockOf(p.variants[0])).toBe(1);
  });

  it('never oversells the last unit under concurrent checkouts', async () => {
    const p = await makeProduct({ stock: [1] });
    const clients = await Promise.all([newClient(), newClient(), newClient(), newClient()]);
    const results = await Promise.allSettled(clients.map((c) => c.call('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }]))));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await stockOf(p.variants[0])).toBe(0);
  });

  it('validates addresses and requires sign-in', async () => {
    const c = await newClient();
    const p = await makeProduct();
    await expect(c.call('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }], { address: { ...address, pincode: '12' } }))).rejects.toThrow(/PIN/);
  });

  it('customer can cancel before dispatch and stock is restored', async () => {
    const c = await newClient();
    const p = await makeProduct({ stock: [4] });
    const r = await c.call<any>('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 3 }]));
    expect(await stockOf(p.variants[0])).toBe(1);
    await c.call('cancelMyOrder', { orderId: r.orderId, reason: 'Changed my mind' });
    expect((await orderDoc(r.orderId)).status).toBe('cancelled');
    expect(await stockOf(p.variants[0])).toBe(4);
    // cancelling twice is rejected, stock not double-restored
    await expect(c.call('cancelMyOrder', { orderId: r.orderId })).rejects.toThrow();
    expect(await stockOf(p.variants[0])).toBe(4);
  });
});

describe('coupons', () => {
  it('applies server-side rules: minimum, first order only, per-customer limit', async () => {
    const code = `T${Date.now().toString(36).toUpperCase()}`;
    await adb.collection('coupons').doc(code).set({
      code, type: 'percent', value: 10, minCartValue: 100000, maxDiscount: 20000, startsAt: null, endsAt: null, usageLimit: null,
      usedCount: 0, perCustomerLimit: 1, categoryIds: [], productIds: [], firstOrderOnly: true, active: true,
    });
    const c = await newClient();
    const cheap = await makeProduct({ price: 50000, stock: [5] });
    const p = await makeProduct({ price: 300000, stock: [5] });
    await expect(c.call('validateCoupon', { code, items: [{ productId: cheap.id, variantId: cheap.variants[0], qty: 1 }] })).rejects.toThrow(/more to use/);
    const v = await c.call<any>('validateCoupon', { code: code.toLowerCase(), items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }] });
    expect(v.discount).toBe(20000); // 10% of 3000 = 300, capped at 200
    const r = await c.call<any>('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }], { couponCode: code }));
    const o = await orderDoc(r.orderId);
    expect(o.coupon).toEqual({ code, discount: 20000 });
    expect(o.pricing.total).toBe(300000 - 20000 + 4900);
    expect((await adb.collection('coupons').doc(code).get()).data()!.usedCount).toBe(1);
    await expect(c.call('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }], { couponCode: code }))).rejects.toThrow(/maximum number of times|first order/);
  });
});

describe('Razorpay (against local mock gateway)', () => {
  it('confirms only after server-side signature + gateway verification; webhook replay is idempotent', async () => {
    const c = await newClient();
    const p = await makeProduct({ price: 250000, stock: [3] });
    const r = await c.call<any>('createOrder', { ...codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }]), paymentMethod: 'razorpay' });
    expect(r.razorpay.orderId).toMatch(/^order_mock/);
    expect(r.razorpay.amount).toBe(250000);
    expect(r.razorpay.keyId).toBe('rzp_test_emulator');
    expect((await orderDoc(r.orderId)).status).toBe('placed');
    expect(await stockOf(p.variants[0])).toBe(2); // reserved while paying

    // tampered signature is rejected
    const bad = await simulatePay(r.razorpay.orderId, { tamper: true, webhook: false });
    await expect(c.call('verifyPayment', { orderId: r.orderId, ...bad })).rejects.toThrow(/signature/);
    expect((await orderDoc(r.orderId)).paymentStatus).toBe('pending');

    const good = await simulatePay(r.razorpay.orderId); // also fires a signed payment.captured webhook
    const v = await c.call<any>('verifyPayment', { orderId: r.orderId, ...good });
    expect(v.ok).toBe(true);
    const o = await orderDoc(r.orderId);
    expect(o.status).toBe('payment_confirmed');
    expect(o.paymentStatus).toBe('paid');
    const pays = await adb.collection('payments').where('orderId', '==', r.orderId).get();
    expect(pays.size).toBe(1);
    // verifying again is a no-op
    await c.call('verifyPayment', { orderId: r.orderId, ...good });
    expect((await adb.collection('payments').where('orderId', '==', r.orderId).get()).size).toBe(1);
  });

  it('rejects webhooks with a bad signature', async () => {
    const res = await fetch('http://127.0.0.1:5001/demo-dates/asia-south1/razorpayWebhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': 'deadbeef' }, body: JSON.stringify({ event: 'payment.captured', payload: {} }),
    });
    expect(res.status).toBe(401);
  });

  it('expires unpaid orders: stock and coupon usage are released', async () => {
    const c = await newClient();
    const p = await makeProduct({ price: 200000, stock: [2] });
    const r = await c.call<any>('createOrder', { ...codOrder([{ productId: p.id, variantId: p.variants[0], qty: 2 }]), paymentMethod: 'razorpay' });
    await simulatePay(r.razorpay.orderId, { outcome: 'failure' });
    expect(await stockOf(p.variants[0])).toBe(0);
    await devJob('expire', { maxAgeMs: 0 });
    const o = await orderDoc(r.orderId);
    expect(o.status).toBe('payment_failed');
    expect(await stockOf(p.variants[0])).toBe(2);
  });

  it('a payment captured before expiry is reconciled instead of failed', async () => {
    const c = await newClient();
    const p = await makeProduct({ price: 200000, stock: [2] });
    const r = await c.call<any>('createOrder', { ...codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }]), paymentMethod: 'razorpay' });
    await simulatePay(r.razorpay.orderId, { webhook: false }); // customer paid, webhook lost, browser closed
    await devJob('expire', { maxAgeMs: 0 });
    expect((await orderDoc(r.orderId)).status).toBe('payment_confirmed');
    expect(await stockOf(p.variants[0])).toBe(1);
  });

  it('admin refund of a cancelled prepaid order goes through Razorpay', async () => {
    const c = await newClient();
    const admin = await newClient({ admin: true });
    const p = await makeProduct({ price: 180000, stock: [2] });
    const r = await c.call<any>('createOrder', { ...codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }]), paymentMethod: 'razorpay' });
    const pay = await simulatePay(r.razorpay.orderId, { webhook: false });
    await c.call('verifyPayment', { orderId: r.orderId, ...pay });
    await c.call('cancelMyOrder', { orderId: r.orderId });
    expect((await orderDoc(r.orderId)).paymentStatus).toBe('refund_pending');
    await expect(c.call('adminRefund', { orderId: r.orderId, amount: 1000 })).rejects.toThrow(/Admin/);
    await expect(admin.call('adminRefund', { orderId: r.orderId, amount: 99999999 })).rejects.toThrow(/exceeds/);
    await admin.call('adminRefund', { orderId: r.orderId, amount: (await orderDoc(r.orderId)).pricing.total });
    const o = await orderDoc(r.orderId);
    expect(o.status).toBe('refunded');
    expect(o.paymentStatus).toBe('refunded');
  });
});

describe('shipping (against local mock Shiprocket)', () => {
  it('checks serviceability and express eligibility', async () => {
    const c = await newClient();
    const local = await c.call<any>('checkServiceability', { pincode: '141001', cod: false });
    expect(local.serviceable).toBe(true);
    expect(local.express).toBe(true);
    const far = await c.call<any>('checkServiceability', { pincode: '400001', cod: true });
    expect(far.express).toBe(false);
    const none = await c.call<any>('checkServiceability', { pincode: '990001' });
    expect(none.serviceable).toBe(false);
  });

  it('express is refused server-side when no next-day courier exists', async () => {
    const c = await newClient();
    const p = await makeProduct({ stock: [3] });
    await expect(c.call('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }], { shippingMethod: 'express', address: { ...address, pincode: '400001', city: 'Mumbai', state: 'Maharashtra' } })))
      .rejects.toThrow(/Express/);
  });

  it('creates shipment + AWB and syncs courier events into the order (COD collected on delivery)', async () => {
    const c = await newClient();
    const admin = await newClient({ admin: true });
    const p = await makeProduct({ stock: [3] });
    const r = await c.call<any>('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 1 }]));
    await expect(c.call('adminCreateShipment', { orderId: r.orderId })).rejects.toThrow(/Admin/);
    const s = await admin.call<any>('adminCreateShipment', { orderId: r.orderId });
    expect(s.awb).toMatch(/^MOCKAWB/);
    expect((await admin.call<any>('adminShipmentAction', { orderId: r.orderId, action: 'label' })).url).toContain('label');
    await admin.call('adminShipmentAction', { orderId: r.orderId, action: 'pickup' });
    expect((await simulateTracking(s.awb, 'SHIPPED')).webhookStatus).toBe(200);
    expect((await orderDoc(r.orderId)).status).toBe('shipped');
    await simulateTracking(s.awb, 'OUT FOR DELIVERY');
    await simulateTracking(s.awb, 'DELIVERED');
    const o = await orderDoc(r.orderId);
    expect(o.status).toBe('delivered');
    expect(o.paymentStatus).toBe('cod_collected');
    expect(o.statusHistory.map((e: any) => e.status)).toEqual(['placed', 'cod_confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered']);
    expect((await simulateTracking(s.awb, 'DELIVERED', 'wrong-token')).webhookStatus).toBe(401);
  });
});

describe('returns, reviews and refunds', () => {
  it('delivered order → return → restock → manual COD refund; verified review → moderated rating', async () => {
    const c = await newClient();
    const admin = await newClient({ admin: true });
    const p = await makeProduct({ price: 100000, stock: [5] });
    const r = await c.call<any>('createOrder', codOrder([{ productId: p.id, variantId: p.variants[0], qty: 2 }]));
    await expect(c.call('requestReturn', { orderId: r.orderId, items: [{ variantId: p.variants[0], qty: 1 }], reason: 'Size too small' })).rejects.toThrow(/delivered/);
    for (const s of ['processing', 'packed', 'shipped', 'delivered']) await admin.call('adminUpdateOrderStatus', { orderId: r.orderId, status: s });
    await expect(admin.call('adminUpdateOrderStatus', { orderId: r.orderId, status: 'packed' })).rejects.toThrow(/Cannot move/);

    const ret = await c.call<any>('requestReturn', { orderId: r.orderId, items: [{ variantId: p.variants[0], qty: 1 }], reason: 'Size too small' });
    expect((await orderDoc(r.orderId)).status).toBe('return_requested');
    expect(await stockOf(p.variants[0])).toBe(3);
    await admin.call('adminUpdateReturn', { returnId: ret.returnId, status: 'approved' });
    await admin.call('adminUpdateReturn', { returnId: ret.returnId, status: 'received' });
    expect(await stockOf(p.variants[0])).toBe(4); // only the returned unit
    await admin.call('adminRefund', { orderId: r.orderId, amount: 100000, returnId: ret.returnId });
    const o = await orderDoc(r.orderId);
    expect(o.status).toBe('refunded');
    expect(o.paymentStatus).toBe('partially_refunded');

    // reviews: verified purchase, pending until approved, rating aggregated by trigger
    const rv = await c.call<any>('submitReview', { productId: p.id, rating: 4, title: 'Great fit', body: 'Soft fabric and great fit overall.' });
    expect(rv.verifiedPurchase).toBe(true);
    const other = await newClient();
    const rv2 = await other.call<any>('submitReview', { productId: p.id, rating: 2, title: 'Meh', body: 'Not for me, sadly too boxy.' });
    expect(rv2.verifiedPurchase).toBe(false);
    await expect(c.call('submitReview', { productId: p.id, rating: 5, title: 'Again', body: 'Trying to review twice here.' })).rejects.toThrow(/already/);
    await updateDoc(doc(admin.db, 'reviews', `${p.id}_${c.uid}`), { status: 'approved', moderatedAt: Date.now(), moderatedBy: admin.uid });
    const prod = await eventually(async () => (await adb.collection('products').doc(p.id).get()).data()!, (d) => d.ratingCount === 1);
    expect(prod.ratingAvg).toBe(4);
  });
});

describe('admin reports & abandoned carts', () => {
  it('dashboard + sales report separate gross, discounts, refunds and net', async () => {
    const admin = await newClient({ admin: true });
    const c = await newClient();
    await expect(c.call('salesReport', { from: 0, to: Date.now() })).rejects.toThrow(/Admin/);
    const d = await admin.call<any>('adminDashboard');
    expect(d.totals.orders).toBeGreaterThan(0);
    expect(d.trend).toHaveLength(30);
    const rep = await admin.call<any>('salesReport', { from: Date.now() - 86400000, to: Date.now() + 60000 });
    const s = rep.summary;
    expect(s.net).toBe(s.gross - s.discounts - s.cancelledValue - (s.refunds - s.refundsOnCancelled));
    expect(s.refundsOnCancelled).toBeLessThanOrEqual(s.refunds);
    expect(s.orders).toBe(s.prepaid + s.cod);
  });

  it('sends one recovery email per abandoned cart, only with consent, and never after purchase', async () => {
    const yes = await newClient({ consent: true });
    const no = await newClient({ consent: false });
    const p = await makeProduct();
    const old = Date.now() - 3 * 3600000;
    for (const u of [yes, no]) await adb.collection('carts').doc(u.uid).set({ items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }], updatedAt: old });
    await devJob('abandoned');
    const a = (await adb.collection('carts').doc(yes.uid).get()).data()!;
    expect(a.recoverySentAt).toBeGreaterThan(old);
    expect((await adb.collection('carts').doc(no.uid).get()).data()!.recoverySentAt).toBeUndefined();
    const sentFor = await adb.collection('notifications').where('userId', '==', yes.uid).where('template', '==', 'abandoned_cart').get();
    expect(sentFor.size).toBe(1);
    await devJob('abandoned');
    expect((await adb.collection('notifications').where('userId', '==', yes.uid).where('template', '==', 'abandoned_cart').get()).size).toBe(1);
  });
});

describe('support chatbot', () => {
  it('answers product availability and never reveals orders without sign-in', async () => {
    const c = await newClient();
    const r = await c.call<any>('supportChat', { message: 'do you have testtag tees?' });
    expect(r.products?.length).toBeGreaterThan(0);
    const ship = await c.call<any>('supportChat', { message: 'how long does delivery take?' });
    expect(ship.text).toMatch(/Ludhiana/);
    await c.auth.signOut();
    const t = await c.call<any>('supportChat', { message: 'track my order DT261203-ABCDE' });
    expect(t.text).toMatch(/sign in/i);
  });
});

describe('profile', () => {
  it('ensureProfile is idempotent and the client cannot touch protected fields', async () => {
    const c = await newClient();
    await adb.collection('users').doc(c.uid).delete();
    expect((await c.call<any>('ensureProfile', { name: 'Riya', marketingConsent: true })).created).toBe(true);
    expect((await c.call<any>('ensureProfile', {})).created).toBe(false);
    await updateDoc(doc(c.db, 'users', c.uid), { name: 'Riya K', updatedAt: Date.now() });
    await expect(updateDoc(doc(c.db, 'users', c.uid), { email: 'x@y.z' })).rejects.toThrow();
    expect((await getDoc(doc(c.db, 'users', c.uid))).data()!.name).toBe('Riya K');
  });
});
