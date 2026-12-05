// Phase 6 — the five Razorpay cases from the master plan, run against the local mock gateway.
// The mock signs checkout responses and webhooks exactly as Razorpay does (HMAC-SHA256), so these tests exercise
// the real verification code. They do not prove the real Razorpay account works: see docs/TESTING.md §Razorpay test mode.
import { describe, it, expect, afterAll } from 'vitest';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  newClient, cleanup, makeProduct, address, key, stockOf, orderDoc, adb, simulatePay, simulateWebhook, mockPayment, devJob, eventually,
} from './helpers';

afterAll(cleanup);

// The key secret the emulated functions use (backend/functions/.secret.local); the mock gateway signs with the same one.
const EMULATOR_KEY_SECRET = (() => {
  try {
    const line = readFileSync(new URL('../../.secret.local', import.meta.url), 'utf8').split(/\r?\n/).find((l) => l.startsWith('RAZORPAY_KEY_SECRET='));
    const v = line?.slice('RAZORPAY_KEY_SECRET='.length).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (v) return v;
  } catch { /* fall through to the default mock value */ }
  return 'emulator_key_secret';
})();

async function prepaidOrder(price = 150000, stock = 3) {
  const c = await newClient();
  const p = await makeProduct({ price, stock: [stock] });
  const r = await c.call<any>('createOrder', {
    items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }], address, email: 'buyer@test.dates', phone: '9876543210',
    shippingMethod: 'standard', paymentMethod: 'razorpay', idempotencyKey: key(),
  });
  return { c, p, r, rzpOrderId: r.razorpay.orderId as string, orderId: r.orderId as string };
}
const paymentsFor = async (orderId: string) => (await adb.collection('payments').where('orderId', '==', orderId).get()).docs.map((d) => d.data());
const confirmations = (o: any) => o.statusHistory.filter((e: any) => e.status === 'payment_confirmed').length;
const eventDoc = async (eventId: string) => (await adb.collection('webhookEvents').doc(`rzp_${eventId}`).get()).data();

describe('Phase 6 · 1 — successful payment', () => {
  it('browser verify + both webhooks confirm the order exactly once', async () => {
    const { c, p, orderId, rzpOrderId } = await prepaidOrder();
    expect((await orderDoc(orderId)).paymentStatus).toBe('pending'); // nothing is paid on creation
    const pay = await simulatePay(rzpOrderId); // payment.captured + order.paid webhooks, then the checkout handler
    expect(pay.webhooks.map((w: any) => w.status)).toEqual([200, 200]);
    const v = await c.call<any>('verifyPayment', { orderId, ...pay });
    expect(v).toMatchObject({ ok: true, late: false });
    const o = await orderDoc(orderId);
    expect(o).toMatchObject({ status: 'payment_confirmed', paymentStatus: 'paid', razorpayPaymentId: pay.razorpay_payment_id });
    expect(o.needsAttention ?? null).toBeNull();
    expect(confirmations(o)).toBe(1);
    const pays = await paymentsFor(orderId);
    expect(pays).toHaveLength(1);
    expect(pays[0]).toMatchObject({ amount: o.pricing.total, status: 'captured', razorpayOrderId: rzpOrderId });
    expect(await stockOf(p.variants[0])).toBe(2);
    for (const w of pay.webhooks) expect((await eventDoc(w.eventId))?.status).toBe('done');
  });

  it('browser-only success (no webhook) is verified with the gateway and confirmed', async () => {
    const { c, orderId, rzpOrderId } = await prepaidOrder();
    const pay = await simulatePay(rzpOrderId, { webhook: false });
    await c.call('verifyPayment', { orderId, ...pay });
    expect((await orderDoc(orderId)).status).toBe('payment_confirmed');
    expect((await paymentsFor(orderId))[0].source).toBe('checkout');
  });

  it('a tampered checkout signature is refused and nothing is marked paid', async () => {
    const { c, orderId, rzpOrderId } = await prepaidOrder();
    const bad = await simulatePay(rzpOrderId, { tamper: true, webhook: false });
    await expect(c.call('verifyPayment', { orderId, ...bad })).rejects.toThrow(/signature/);
    // another customer cannot verify someone else's order either
    const other = await newClient();
    const good = await simulatePay(rzpOrderId, { webhook: false });
    await expect(other.call('verifyPayment', { orderId, ...good })).rejects.toThrow(/Not your order/);
    expect((await orderDoc(orderId)).paymentStatus).toBe('pending');
    expect(await paymentsFor(orderId)).toHaveLength(0);
  });
});

describe('Phase 6 · 2 — failed payment', () => {
  it('is recorded, keeps the order open for a retry, and a validly signed failed payment is still refused', async () => {
    const { c, p, orderId, rzpOrderId } = await prepaidOrder();
    const failed = await simulatePay(rzpOrderId, { outcome: 'failure' });
    expect(failed.failed).toBe(true);
    expect(failed.webhook).toBe(200);
    const attempt = (await adb.collection('paymentAttempts').doc(failed.payment_id).get()).data();
    expect(attempt).toMatchObject({ orderId, status: 'failed', reason: expect.stringMatching(/declined/) });
    let o = await orderDoc(orderId);
    expect(o).toMatchObject({ status: 'placed', paymentStatus: 'pending' });
    expect(await stockOf(p.variants[0])).toBe(2); // still reserved while the customer can retry

    // Even with a correct signature, the gateway says "failed", so the server refuses it.
    const sig = createHmac('sha256', EMULATOR_KEY_SECRET).update(`${rzpOrderId}|${failed.payment_id}`).digest('hex');
    await expect(c.call('verifyPayment', { orderId, razorpay_order_id: rzpOrderId, razorpay_payment_id: failed.payment_id, razorpay_signature: sig }))
      .rejects.toThrow(/failed/);
    expect((await orderDoc(orderId)).paymentStatus).toBe('pending');

    // Retry reuses the same Razorpay order, then succeeds.
    const retry = await c.call<any>('retryPayment', { orderId });
    expect(retry.razorpay.orderId).toBe(rzpOrderId);
    const pay = await simulatePay(rzpOrderId, { webhook: false });
    await c.call('verifyPayment', { orderId, ...pay });
    o = await orderDoc(orderId);
    expect(o).toMatchObject({ status: 'payment_confirmed', paymentStatus: 'paid' });
    expect(await paymentsFor(orderId)).toHaveLength(1); // the failed attempt is not a payment
  });
});

describe('Phase 6 · 3 — cancelled payment (checkout closed)', () => {
  it('leaves the order pending, retry reuses the Razorpay order, expiry releases stock, a late payment is flagged', async () => {
    const { c, p, orderId, rzpOrderId } = await prepaidOrder(120000, 1);
    // The customer closes the Razorpay window: no payment exists, the browser calls nothing.
    expect((await orderDoc(orderId)).status).toBe('placed');
    expect(await stockOf(p.variants[0])).toBe(0);
    const retry = await c.call<any>('retryPayment', { orderId });
    expect(retry.razorpay.orderId).toBe(rzpOrderId);
    expect(retry.razorpay.amount).toBe((await orderDoc(orderId)).pricing.total);

    await devJob('expire', { maxAgeMs: 0 }); // nothing paid → expired, stock back
    let o = await orderDoc(orderId);
    expect(o.status).toBe('payment_failed');
    expect(await stockOf(p.variants[0])).toBe(1);
    await expect(c.call('retryPayment', { orderId })).rejects.toThrow();

    // The customer had actually paid in another tab; Razorpay's webhook arrives after expiry.
    const late = await simulatePay(rzpOrderId);
    expect(late.webhooks[0].status).toBe(200);
    o = await orderDoc(orderId);
    expect(o.paymentStatus).toBe('paid'); // money is traceable…
    expect(o.status).toBe('payment_failed'); // …but the order is not silently revived without stock
    expect(o.needsAttention).toMatch(/after order expired/);
    expect(await stockOf(p.variants[0])).toBe(1);
  });

  it('a customer can cancel an unpaid order themselves; stock is released', async () => {
    const { c, p, orderId } = await prepaidOrder(120000, 1);
    await c.call('cancelMyOrder', { orderId, reason: 'Changed my mind' });
    const o = await orderDoc(orderId);
    expect(o.status).toBe('cancelled');
    expect(o.paymentStatus).toBe('pending');
    expect(await stockOf(p.variants[0])).toBe(1);
  });
});

describe('Phase 6 · 4 — duplicate callbacks', () => {
  it('two simultaneous verifyPayment calls create one payment and one confirmation', async () => {
    const { c, orderId, rzpOrderId } = await prepaidOrder();
    const pay = await simulatePay(rzpOrderId, { webhook: false });
    const both = await Promise.all([c.call<any>('verifyPayment', { orderId, ...pay }), c.call<any>('verifyPayment', { orderId, ...pay })]);
    expect(both.every((r) => r.ok)).toBe(true);
    const o = await orderDoc(orderId);
    expect(confirmations(o)).toBe(1);
    expect(await paymentsFor(orderId)).toHaveLength(1);
    const q = () => adb.collection('notifications').where('orderId', '==', orderId).where('template', '==', 'order_payment_confirmed').get();
    await eventually(q, (s) => s.size > 0);
    await new Promise((r) => setTimeout(r, 1500));
    expect((await q()).size).toBe(1); // one confirmation email
  });

  it('the same webhook event delivered twice is processed once', async () => {
    const { orderId, rzpOrderId } = await prepaidOrder();
    const pay = await simulatePay(rzpOrderId, { webhook: false });
    const entity = await mockPayment(pay.razorpay_payment_id);
    const eventId = `evt_replay_${Date.now()}`;
    const first = await simulateWebhook('payment.captured', { payment: { entity } }, { eventId });
    const second = await simulateWebhook('payment.captured', { payment: { entity } }, { eventId });
    expect([first.status, first.text]).toEqual([200, 'ok']);
    expect([second.status, second.text]).toEqual([200, 'duplicate']);
    expect(await eventDoc(eventId)).toMatchObject({ status: 'done', note: 'confirmed' });
    const o = await orderDoc(orderId);
    expect(confirmations(o)).toBe(1);
    expect(await paymentsFor(orderId)).toHaveLength(1);
  });

  it('a second, different payment for an already-paid order is recorded and flagged for refund', async () => {
    const { c, orderId, rzpOrderId } = await prepaidOrder();
    const first = await simulatePay(rzpOrderId, { webhook: false });
    await c.call('verifyPayment', { orderId, ...first });
    const second = await simulatePay(rzpOrderId); // customer paid twice (two tabs)
    expect(second.webhooks.map((w: any) => w.status)).toEqual([200, 200]);
    const o = await orderDoc(orderId);
    expect(o.razorpayPaymentId).toBe(first.razorpay_payment_id); // the first payment stays the order's payment
    expect(o.status).toBe('payment_confirmed');
    expect(o.needsAttention).toMatch(new RegExp(`Second payment ${second.razorpay_payment_id}`));
    expect(confirmations(o)).toBe(1);
    const pays = await paymentsFor(orderId);
    expect(pays).toHaveLength(2);
    expect(pays.find((x) => x.razorpayPaymentId === second.razorpay_payment_id)!.flag).toBe('duplicate_payment');
  });

  it('a webhook that fails part-way is not remembered as handled, so Razorpay can retry it', async () => {
    const { orderId, rzpOrderId } = await prepaidOrder();
    const eventId = `evt_fail_${Date.now()}`;
    // A payment id the gateway does not know: looking it up fails, like a Razorpay API outage would.
    const r = await simulateWebhook('payment.captured', { payment: { entity: { id: 'pay_unknown', order_id: rzpOrderId, amount: 150000, status: 'captured' } } }, { eventId });
    expect(r.status).toBe(500);
    expect(await eventDoc(eventId)).toBeUndefined();
    expect((await orderDoc(orderId)).paymentStatus).toBe('pending');
  });
});

describe('Phase 6 · 5 — webhook processing', () => {
  it('confirms the order from the webhook alone when the browser never returns', async () => {
    const { orderId, rzpOrderId } = await prepaidOrder();
    const pay = await simulatePay(rzpOrderId); // webhooks fire; the customer closed the tab before verifyPayment
    const o = await orderDoc(orderId);
    expect(o).toMatchObject({ status: 'payment_confirmed', paymentStatus: 'paid', razorpayPaymentId: pay.razorpay_payment_id });
    expect((await paymentsFor(orderId))[0].source).toBe('webhook');
    expect(await eventDoc(pay.webhooks[0].eventId)).toMatchObject({ status: 'done', note: 'confirmed' });
    expect(await eventDoc(pay.webhooks[1].eventId)).toMatchObject({ status: 'done', note: 'already paid' });
  });

  it('refuses a correctly shaped event with a wrong signature', async () => {
    const { orderId, rzpOrderId } = await prepaidOrder();
    const pay = await simulatePay(rzpOrderId, { webhook: false });
    const entity = await mockPayment(pay.razorpay_payment_id);
    const r = await simulateWebhook('payment.captured', { payment: { entity } }, { badSignature: true });
    expect(r.status).toBe(401);
    expect(await eventDoc(r.eventId)).toBeUndefined();
    expect((await orderDoc(orderId)).paymentStatus).toBe('pending');
  });

  it('ignores order ids smuggled into payment notes', async () => {
    const victim = await prepaidOrder(500000);
    const attacker = await prepaidOrder(100);
    await simulatePay(attacker.rzpOrderId, { paymentNotes: { orderId: victim.orderId } });
    expect((await orderDoc(attacker.orderId)).paymentStatus).toBe('paid');
    const v = await orderDoc(victim.orderId);
    expect(v).toMatchObject({ status: 'placed', paymentStatus: 'pending' });
  });

  it('captures an authorized payment (manual-capture accounts) before confirming — webhook path', async () => {
    const { orderId, rzpOrderId } = await prepaidOrder();
    const pay = await simulatePay(rzpOrderId, { capture: false }); // only payment.authorized is sent
    expect(pay.webhooks).toHaveLength(1);
    expect((await mockPayment(pay.razorpay_payment_id)).status).toBe('captured'); // our server captured it
    expect((await orderDoc(orderId))).toMatchObject({ status: 'payment_confirmed', paymentStatus: 'paid' });
    expect((await paymentsFor(orderId))[0].status).toBe('captured');
  });

  it('captures an authorized payment — browser path, then a late payment.authorized event is harmless', async () => {
    const { c, orderId, rzpOrderId } = await prepaidOrder();
    const pay = await simulatePay(rzpOrderId, { capture: false, webhook: false });
    await c.call('verifyPayment', { orderId, ...pay });
    expect((await mockPayment(pay.razorpay_payment_id)).status).toBe('captured');
    // Razorpay's payment.authorized event arrives afterwards with the old "authorized" snapshot.
    const stale = { ...(await mockPayment(pay.razorpay_payment_id)), status: 'authorized', captured: false };
    const r = await simulateWebhook('payment.authorized', { payment: { entity: stale } });
    expect(r.status).toBe(200);
    expect(await eventDoc(r.eventId)).toMatchObject({ status: 'done', note: 'already paid' });
    expect(confirmations(await orderDoc(orderId))).toBe(1);
  });

  it('a captured amount that does not match the order is flagged, not confirmed, and not retried forever', async () => {
    const { c, orderId, rzpOrderId } = await prepaidOrder(150000);
    const pay = await simulatePay(rzpOrderId, { amount: 100 });
    expect(pay.webhooks.map((w: any) => w.status)).toEqual([200, 200]); // permanent problem → acknowledged, not 500
    const o = await orderDoc(orderId);
    expect(o).toMatchObject({ status: 'placed', paymentStatus: 'pending' });
    expect(o.needsAttention).toMatch(/does not match the order total/);
    const pays = await paymentsFor(orderId);
    expect(pays).toHaveLength(1);
    expect(pays[0].flag).toBe('amount_mismatch');
    await expect(c.call('verifyPayment', { orderId, ...pay })).rejects.toThrow(/does not match/);
    expect((await orderDoc(orderId)).paymentStatus).toBe('pending');
  });

  it('records refund.processed for a refund issued by an admin', async () => {
    const { c, orderId, rzpOrderId } = await prepaidOrder();
    const admin = await newClient({ admin: true });
    const pay = await simulatePay(rzpOrderId, { webhook: false });
    await c.call('verifyPayment', { orderId, ...pay });
    await c.call('cancelMyOrder', { orderId });
    await admin.call('adminRefund', { orderId, amount: (await orderDoc(orderId)).pricing.total });
    const refund = (await adb.collection('refunds').where('orderId', '==', orderId).get()).docs[0].data();
    const r = await simulateWebhook('refund.processed', { refund: { entity: { id: refund.providerRefundId, status: 'processed' } } });
    expect(r.status).toBe(200);
    expect((await orderDoc(orderId)).paymentStatus).toBe('refunded');
  });
});
