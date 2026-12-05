// Phase 9 — additional e-commerce features: notifications (admin alert, refunds, support), return pickups,
// abandoned-cart unsubscribe, sitemap/robots and settings rules for social links and analytics.
import { describe, it, expect, afterAll } from 'vitest';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { newClient, cleanup, makeProduct, address, key, orderDoc, adb, simulatePay, simulateTracking, stockOf, eventually, devJob, FN_BASE } from './helpers';

afterAll(cleanup);

const notes = (where: [string, string][]) => {
  let q: FirebaseFirestore.Query = adb.collection('notifications');
  for (const [k, v] of where) q = q.where(k, '==', v);
  return q.get();
};

async function codOrder(c: Awaited<ReturnType<typeof newClient>>, qty = 1, stock = [5]) {
  const p = await makeProduct({ stock });
  const r = await c.call<any>('createOrder', { items: [{ productId: p.id, variantId: p.variants[0], qty }], address, email: c.email, phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'cod', idempotencyKey: key() });
  return { p, ...r };
}

/** Mark an order delivered (as the courier webhook would) so the customer can request a return. */
async function deliver(orderId: string) {
  await adb.collection('orders').doc(orderId).update({ status: 'delivered', paymentStatus: 'cod_collected', statusHistory: [{ status: 'delivered', at: Date.now(), by: 'shiprocket' }] });
}

describe('Phase 9 · email notifications', () => {
  it('order confirmation goes to the customer and a new-order alert to the store team, once each', async () => {
    const c = await newClient();
    const o = await codOrder(c);
    const mine = await eventually(() => notes([['orderId', o.orderId], ['template', 'order_cod_confirmed']]), (s) => s.size === 1);
    expect(mine.docs[0].data()).toMatchObject({ to: c.email, subject: expect.stringMatching(/confirmed/) });
    const team = await eventually(() => notes([['orderId', o.orderId], ['template', 'admin_new_order']]), (s) => s.size === 1);
    expect(team.docs[0].data()).toMatchObject({ to: 'ops@dates.example', subject: expect.stringMatching(new RegExp(`${o.orderNumber}.*COD`)) });
  });

  it('every refund is emailed with its amount, including a partial refund that does not change the order status', async () => {
    const c = await newClient();
    const a = await newClient({ admin: true });
    const p = await makeProduct({ stock: [3] });
    const r = await c.call<any>('createOrder', { items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }], address, email: c.email, phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'razorpay', idempotencyKey: key() });
    await simulatePay(r.razorpay.orderId);
    await eventually(() => orderDoc(r.orderId), (o) => o.paymentStatus === 'paid');
    await a.call('adminRefund', { orderId: r.orderId, amount: 25000, note: 'Goodwill' });
    expect((await orderDoc(r.orderId)).status).toBe('payment_confirmed'); // a partial goodwill refund leaves the order as it is
    const mail = await eventually(() => adb.collection('notifications').where('orderId', '==', r.orderId).where('template', 'in', ['refund_pending', 'refund_processed']).get(), (s) => s.size >= 1);
    expect(mail.docs[0].data().subject).toMatch(/Refund of ₹250/);
    expect(mail.docs[0].data().to).toBe(c.email);
  });

  it('a support message is confirmed to the customer and sent to the store team', async () => {
    const c = await newClient();
    const r = await c.call<any>('contactSupport', { name: 'Riya Kapoor', email: c.email, message: 'My parcel shows delivered but I have not received it.' });
    expect(r.reference).toMatch(/^[A-Z0-9]{6}$/);
    const ack = await notes([['template', 'support_received'], ['to', c.email]]);
    expect(ack.size).toBe(1);
    expect(ack.docs[0].data().subject).toContain(r.reference);
    const team = await notes([['template', 'admin_support'], ['to', 'ops@dates.example']]);
    expect(team.docs.some((d) => d.data().subject.includes(r.reference))).toBe(true);
  });
});

describe('Phase 9 · returns: courier pickup', () => {
  it('admin books a reverse pickup for an approved return; the courier scan moves the return, not the delivery', async () => {
    const c = await newClient();
    const a = await newClient({ admin: true });
    const o = await codOrder(c, 2);
    await deliver(o.orderId);
    const ret = await c.call<any>('requestReturn', { orderId: o.orderId, items: [{ variantId: o.p.variants[0], qty: 1 }], reason: 'Too big' });

    await expect(a.call('adminCreateReturnPickup', { returnId: ret.returnId })).rejects.toThrow(/Approve the return/);
    await expect(c.call('adminCreateReturnPickup', { returnId: ret.returnId })).rejects.toThrow(/Admin/);
    await a.call('adminUpdateReturn', { returnId: ret.returnId, status: 'approved' });
    const booked = await a.call<any>('adminCreateReturnPickup', { returnId: ret.returnId });
    expect(booked.awb).toMatch(/^MOCKRET\d+/);
    await expect(a.call('adminCreateReturnPickup', { returnId: ret.returnId })).rejects.toThrow(/already booked/);

    const rd = (await adb.collection('returns').doc(ret.returnId).get()).data()!;
    expect(rd.pickup).toMatchObject({ status: 'booked', awb: booked.awb, channelOrderId: `${o.orderNumber}-RET` });
    expect((await notes([['template', 'return_pickup'], ['orderId', o.orderId]])).size).toBe(1);

    expect((await simulateTracking(booked.awb, 'PICKED UP')).webhookStatus).toBe(200);
    const after = await eventually(async () => (await adb.collection('returns').doc(ret.returnId).get()).data()!, (d) => d.status === 'picked_up');
    expect(after.pickup.lastStatus).toBe('PICKED UP');
    expect((await orderDoc(o.orderId)).status).toBe('return_picked_up');
  });

  it('marking a return received twice at the same moment restocks only once', async () => {
    const c = await newClient();
    const a = await newClient({ admin: true });
    const o = await codOrder(c, 2, [4]);
    await deliver(o.orderId);
    const before = await stockOf(o.p.variants[0]);
    const ret = await c.call<any>('requestReturn', { orderId: o.orderId, items: [{ variantId: o.p.variants[0], qty: 2 }], reason: 'Changed my mind' });
    await a.call('adminUpdateReturn', { returnId: ret.returnId, status: 'approved' });
    const results = await Promise.allSettled([1, 2, 3].map(() => a.call('adminUpdateReturn', { returnId: ret.returnId, status: 'received' })));
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await stockOf(o.p.variants[0])).toBe(before + 2);
  });
});

describe('Phase 9 · optional fields left empty in a form', () => {
  // The web SDK sends an undefined field as null. Leaving "Details (optional)" empty used to block a return request.
  it('return details, cancel reason, contact order number and admin notes may be null', async () => {
    const c = await newClient();
    const a = await newClient({ admin: true });
    const o = await codOrder(c, 2);
    await deliver(o.orderId);
    const ret = await c.call<any>('requestReturn', { orderId: o.orderId, items: [{ variantId: o.p.variants[0], qty: 1 }], reason: 'Too big', comment: null });
    expect((await adb.collection('returns').doc(ret.returnId).get()).data()!.comment).toBe('');
    await a.call('adminUpdateReturn', { returnId: ret.returnId, status: 'approved', note: null });

    const o2 = await codOrder(c);
    await c.call('cancelMyOrder', { orderId: o2.orderId, reason: null });
    expect((await orderDoc(o2.orderId)).status).toBe('cancelled');

    const s = await c.call<any>('contactSupport', { name: 'Riya Kapoor', email: c.email, orderNumber: null, message: 'Where is my parcel?', transcript: null });
    expect(s.reference).toMatch(/^[A-Z0-9]{6}$/);
    await a.call('adminAdjustStock', { variantId: o.p.variants[0], mode: 'delta', value: 1, note: null });
  });
});

describe('Phase 9 · abandoned-cart email can be unsubscribed in one click', () => {
  it('the reminder carries a personal unsubscribe link that turns marketing off', async () => {
    const c = await newClient({ consent: true });
    const p = await makeProduct();
    await adb.collection('products').doc(p.id).update({ images: [{ url: 'https://firebasestorage.googleapis.com/v0/b/x/o/products%2Fa.jpg?alt=media', alt: 'a', colour: null }] });
    await adb.collection('carts').doc(c.uid).set({ items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }], updatedAt: Date.now() - 3 * 3600000 });
    await devJob('abandoned');
    expect((await notes([['userId', c.uid], ['template', 'abandoned_cart']])).size).toBe(1);
    const tok = await adb.collection('unsubscribeTokens').where('uid', '==', c.uid).get();
    expect(tok.size).toBe(1);
    const url = `${FN_BASE}/unsubscribe?t=${tok.docs[0].id}`;

    const page = await fetch(url);
    expect(page.status).toBe(200);
    expect(await page.text()).toMatch(/Unsubscribe from DATES emails\?/);
    expect((await adb.collection('users').doc(c.uid).get()).data()!.marketingConsent).toBe(true); // GET alone changes nothing

    const done = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
    expect(done.status).toBe(200);
    expect((await adb.collection('users').doc(c.uid).get()).data()!.marketingConsent).toBe(false);
    expect((await fetch(`${FN_BASE}/unsubscribe?t=not-a-real-token-123456789`, { method: 'POST' })).status).toBe(404);
  });
});

describe('Phase 9 · sitemap and robots', () => {
  it('sitemap lists products, categories, collections and help pages, with no broken /contact link', async () => {
    const p = await makeProduct();
    const xml = await (await fetch(`${FN_BASE}/sitemap`)).text();
    const slug = (await adb.collection('products').doc(p.id).get()).data()!.slug;
    expect(xml).toContain(`/product/${slug}</loc>`);
    expect(xml).toContain('/collections/new</loc>');
    expect(xml).toContain('/help/contact</loc>');
    expect(xml).toContain('/help/privacy</loc>');
    expect(xml).not.toMatch(/localhost:5173\/contact</);
    const robots = await (await fetch(`${FN_BASE}/robots`)).text();
    expect(robots).toMatch(/Disallow: \/admin/);
    expect(robots).toMatch(/Disallow: \/unsubscribe/);
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
  });
});

describe('Phase 9 · settings rules for social links and analytics', () => {
  it('social links must be https and the analytics id must look like G-XXXX', async () => {
    const a = await newClient({ admin: true });
    const ref = doc(a.db, 'settings', 'site');
    const current = (await adb.doc('settings/site').get()).data() ?? {};
    await setDoc(ref, { ...current, social: { instagram: 'https://instagram.com/dates', facebook: '', youtube: '' }, analyticsId: 'G-TEST1234' });
    await expect(updateDoc(ref, { 'social.instagram': 'http://instagram.com/dates' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(ref, { 'social.facebook': 'javascript:alert(1)' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(ref, { analyticsId: '<script>' })).rejects.toMatchObject({ code: 'permission-denied' });
    await setDoc(ref, { ...current, social: { instagram: '', facebook: '', youtube: '' }, analyticsId: '' });
  });
});
