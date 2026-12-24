// Phase 8 — admin panel server functions: resolving flags, the media library and cleanup, homepage link rules,
// and payment records carrying the order number for the Payments page.
import { describe, it, expect, afterAll } from 'vitest';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { getStorage } from 'firebase-admin/storage';
import { newClient, cleanup, makeProduct, address, key, orderDoc, adb, simulatePay } from './helpers';

process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
afterAll(cleanup);

const BUCKET = 'demo-dates.appspot.com';
const bucket = () => getStorage().bucket(BUCKET);
const urlOf = (path: string) => `http://127.0.0.1:9199/v0/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media`;

describe('Phase 8 · flags can be resolved with a note', () => {
  it('admin clears needsAttention; the flag and the resolution are logged; customers cannot', async () => {
    const c = await newClient();
    const a = await newClient({ admin: true });
    const p = await makeProduct({ stock: [2] });
    const r = await c.call<any>('createOrder', { items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }], address, email: 'b@test.dates', phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'cod', idempotencyKey: key() });
    await adb.collection('orders').doc(r.orderId).update({ needsAttention: 'Courier could not pick up the parcel — reschedule the pickup.' });
    await expect(c.call('adminResolveAttention', { orderId: r.orderId, note: 'Rescheduled' })).rejects.toThrow(/Admin/);
    await expect(a.call('adminResolveAttention', { orderId: r.orderId, note: '' })).rejects.toThrow();
    await a.call('adminResolveAttention', { orderId: r.orderId, note: 'Pickup rescheduled for tomorrow' });
    const o = await orderDoc(r.orderId);
    expect(o.needsAttention).toBeUndefined();
    expect(o.attentionLog[0]).toMatchObject({ flag: expect.stringMatching(/pick up/), resolution: 'Pickup rescheduled for tomorrow', by: a.email });
    await expect(a.call('adminResolveAttention', { orderId: r.orderId, note: 'again' })).rejects.toThrow(/nothing to resolve/);
  });
});

describe('Phase 8 · payment records for the Payments page', () => {
  it('payments and failed attempts carry the order number', async () => {
    const c = await newClient();
    const p = await makeProduct({ stock: [3] });
    const r = await c.call<any>('createOrder', { items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }], address, email: 'b@test.dates', phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'razorpay', idempotencyKey: key() });
    const failed = await simulatePay(r.razorpay.orderId, { outcome: 'failure', method: 'card' });
    const att = (await adb.collection('paymentAttempts').doc(failed.payment_id).get()).data()!;
    expect(att).toMatchObject({ orderNumber: r.orderNumber, method: 'card', amount: expect.any(Number) });
    const pay = await simulatePay(r.razorpay.orderId);
    expect((await adb.collection('payments').doc(pay.razorpay_payment_id).get()).data()!.orderNumber).toBe(r.orderNumber);
  });
});

describe('Phase 8 · homepage links are validated by the rules', () => {
  it('admin may set site or https links, never javascript: or protocol-relative ones', async () => {
    const a = await newClient({ admin: true });
    const ref = doc(a.db, 'settings', 'site');
    const current = (await adb.doc('settings/site').get()).data() ?? {};
    const hero = { eyebrow: 'DATES', title: 'Define your style.', subtitle: 'x', ctaLabel: 'Shop now', ctaHref: '/collections/new', videoUrl: '', mobileVideoUrl: '', posterUrl: '' };
    await setDoc(ref, { ...current, hero });
    await updateDoc(ref, { 'hero.ctaHref': 'https://dates.example/sale' });
    for (const bad of ['javascript:alert(1)', '//evil.example', 'http://insecure.example'])
      await expect(updateDoc(ref, { 'hero.ctaHref': bad })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(ref, { 'promo.href': 'javascript:void(0)' })).rejects.toMatchObject({ code: 'permission-denied' });
    await setDoc(ref, { ...current, hero: { ...hero, ctaHref: '/collections/new' } });
  });
});

describe('Phase 8 · media library', () => {
  it('lists uploads with what uses them, reports photo problems, and deletes only unused files', async () => {
    const a = await newClient({ admin: true });
    const stamp = Date.now();
    const usedPath = `products/media-${stamp}/used.jpg`;
    const unusedPath = `products/media-${stamp}/old.jpg`;
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    await bucket().file(usedPath).save(jpeg, { contentType: 'image/jpeg' });
    await bucket().file(unusedPath).save(jpeg, { contentType: 'image/jpeg' });
    const p = await makeProduct({ stock: [1] });
    await adb.collection('products').doc(p.id).update({
      images: [{ url: urlOf(usedPath), alt: '', colour: 'Black' }, { url: urlOf(`products/media-${stamp}/gone.jpg`), alt: 'x', colour: 'Black' }],
      colours: [{ key: 'black', name: 'Black', hex: '#000' }, { key: 'red', name: 'Red', hex: '#f00' }],
    });

    const customer = await newClient();
    await expect(customer.call('adminMediaAudit')).rejects.toThrow(/Admin/);
    const r = await a.call<any>('adminMediaAudit');
    const used = r.files.find((f: any) => f.path === usedPath);
    expect(used.usedBy[0]).toMatchObject({ type: 'product', id: p.id, field: 'main image' });
    expect(r.files.find((f: any) => f.path === unusedPath).usedBy).toEqual([]);
    const texts = r.issues.map((i: any) => i.text).join('\n');
    expect(texts).toMatch(/without alt text/);
    expect(texts).toMatch(/no photo tagged Red/);
    expect(texts).toMatch(/no longer exists/);

    await expect(a.call('adminMediaDelete', { paths: [usedPath] })).rejects.toThrow(/Still in use/);
    await expect(a.call('adminMediaDelete', { paths: ['users/secret.txt'] })).rejects.toThrow(/Only uploaded/);
    expect((await a.call<any>('adminMediaDelete', { paths: [unusedPath] })).deleted).toBe(1);
    expect((await bucket().file(unusedPath).exists())[0]).toBe(false);
    expect((await bucket().file(usedPath).exists())[0]).toBe(true);
    await bucket().file(usedPath).delete();
  });
});

describe('Homepage campaigns edited in Settings', () => {
  const look = (src: string) => ({ slug: 'x', name: 'X', image: { src, alt: 'Model in a jacket', position: '50% 28%' } });
  const campaign = (id: string, href = '/shop/men') => ({
    id, active: true, collection: 'Men', headline: 'Built for the city.', text: 'x',
    cta: { label: 'Shop', href }, secondary: { label: 'More', href: '/collections/new' }, looks: [look('/images/a.jpg'), look('/images/b.jpg')],
  });
  const layers = (href = '/collections/winter') => ({ active: true, kicker: 'Winter', headline: 'Layer up.', text: '', looks: [{ ...look('/images/c.jpg'), shop: { label: 'Shop', href } }] });

  it('the rules accept site and https links in campaigns and refuse javascript:, protocol-relative and http ones', async () => {
    const a = await newClient({ admin: true });
    const ref = doc(a.db, 'settings', 'site');
    const current = (await adb.doc('settings/site').get()).data() ?? {};
    await setDoc(ref, { ...current, campaigns: { hero: [campaign('signature'), campaign('men', 'https://dates.example/men')], layers: layers() } });
    for (const bad of ['javascript:alert(1)', '//evil.example', 'http://insecure.example']) {
      await expect(updateDoc(ref, { campaigns: { hero: [campaign('men', bad)], layers: layers() } })).rejects.toMatchObject({ code: 'permission-denied' });
      const second = { ...campaign('men'), secondary: { label: 'More', href: bad } };
      await expect(updateDoc(ref, { campaigns: { hero: [campaign('signature'), second], layers: layers() } })).rejects.toMatchObject({ code: 'permission-denied' });
      await expect(updateDoc(ref, { campaigns: { hero: [], layers: layers(bad) } })).rejects.toMatchObject({ code: 'permission-denied' });
    }
    // no more campaigns or banner photos than the homepage has room for, and the right shapes
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => campaign(id));
    await expect(updateDoc(ref, { campaigns: { hero: six, layers: layers() } })).rejects.toMatchObject({ code: 'permission-denied' });
    const four = { ...layers(), looks: [1, 2, 3, 4].map(() => layers().looks[0]) };
    await expect(updateDoc(ref, { campaigns: { hero: [], layers: four } })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(ref, { campaigns: 'none' })).rejects.toMatchObject({ code: 'permission-denied' });
    // customers cannot change them at all
    const c = await newClient();
    await expect(updateDoc(doc(c.db, 'settings', 'site'), { campaigns: { hero: [campaign('men')], layers: layers() } })).rejects.toMatchObject({ code: 'permission-denied' });
    await setDoc(ref, current);
  });

  it('a photo used by a campaign is listed as in use and cannot be deleted', async () => {
    const a = await newClient({ admin: true });
    const path = `content/campaign-${Date.now()}.jpg`;
    await bucket().file(path).save(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' });
    const current = (await adb.doc('settings/site').get()).data() ?? {};
    const banner = { ...layers(), looks: [{ ...layers().looks[0], image: { src: urlOf(path), alt: 'Coat', position: '50% 50%' } }] };
    await adb.doc('settings/site').set({ ...current, campaigns: { hero: [campaign('men')], layers: banner } });
    const r = await a.call<any>('adminMediaAudit');
    expect(r.files.find((f: any) => f.path === path).usedBy[0]).toMatchObject({ type: 'settings', label: 'Homepage campaigns', field: 'Winter Layers photo 1' });
    await expect(a.call('adminMediaDelete', { paths: [path] })).rejects.toThrow(/Still in use/);
    await adb.doc('settings/site').set(current); // back to the built-in campaigns: the photo is no longer used
    expect((await a.call<any>('adminMediaDelete', { paths: [path] })).deleted).toBe(1);
  });
});
