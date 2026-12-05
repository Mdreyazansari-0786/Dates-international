import { describe, it, expect, afterAll } from 'vitest';
import { doc, getDoc, setDoc, updateDoc, collection, getDocs, query, where, addDoc } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, ref, uploadBytes } from 'firebase/storage';
import { newClient, cleanup, makeProduct, address, key, adb, aauth } from './helpers';

afterAll(cleanup);

describe('Firestore security rules', () => {
  it('customers cannot create or edit orders, payments or stock', async () => {
    const c = await newClient();
    const p = await makeProduct();
    await expect(setDoc(doc(c.db, 'orders', 'fake'), { userId: c.uid, status: 'payment_confirmed', paymentStatus: 'paid' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(addDoc(collection(c.db, 'payments'), { orderId: 'x' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(c.db, 'productVariants', p.variants[0]), { stock: 999 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(c.db, 'products', p.id), { price: 1 })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('customers can read only their own orders', async () => {
    const a = await newClient();
    const b = await newClient();
    const p = await makeProduct();
    const r = await a.call<any>('createOrder', { items: [{ productId: p.id, variantId: p.variants[0], qty: 1 }], address, email: a.email, phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'cod', idempotencyKey: key() });
    expect((await getDoc(doc(a.db, 'orders', r.orderId))).exists()).toBe(true);
    await expect(getDoc(doc(b.db, 'orders', r.orderId))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(a.db, 'orders', r.orderId), { status: 'delivered' })).rejects.toMatchObject({ code: 'permission-denied' });
    const mine = await getDocs(query(collection(a.db, 'orders'), where('userId', '==', a.uid)));
    expect(mine.size).toBe(1);
    await expect(getDocs(collection(b.db, 'orders'))).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('coupons are hidden from customers; carts are private and timestamped', async () => {
    const a = await newClient();
    const b = await newClient();
    await expect(getDocs(collection(a.db, 'coupons'))).rejects.toMatchObject({ code: 'permission-denied' });
    await setDoc(doc(a.db, 'carts', a.uid), { items: [], updatedAt: Date.now() });
    await expect(getDoc(doc(b.db, 'carts', a.uid))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(a.db, 'carts', a.uid), { items: [], updatedAt: 1 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(a.db, 'carts', a.uid), { items: [], updatedAt: Date.now(), recoverySentAt: 0 }, { merge: true })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('customers can keep using their bag after the server marks it converted or reminded', async () => {
    const a = await newClient();
    await adb.collection('carts').doc(a.uid).set({ items: [], convertedAt: Date.now(), recoverySentAt: Date.now(), updatedAt: Date.now() });
    // This is exactly how the storefront writes the bag (merge keeps server-owned fields untouched).
    await setDoc(doc(a.db, 'carts', a.uid), { items: [{ productId: 'p', variantId: 'v', qty: 1 }], updatedAt: Date.now() }, { merge: true });
    expect((await getDoc(doc(a.db, 'carts', a.uid))).data()!.items).toHaveLength(1);
    // A full overwrite would drop server-owned fields and is refused.
    await expect(setDoc(doc(a.db, 'carts', a.uid), { items: [], updatedAt: Date.now() })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('the bag may record which guest bags were merged into it (a short list only)', async () => {
    const a = await newClient();
    await setDoc(doc(a.db, 'carts', a.uid), { items: [], updatedAt: Date.now(), mergedGuests: ['g1'] }, { merge: true });
    await setDoc(doc(a.db, 'carts', a.uid), { items: [], updatedAt: Date.now(), mergedGuests: ['g1', 'g2'] }, { merge: true });
    expect((await getDoc(doc(a.db, 'carts', a.uid))).data()!.mergedGuests).toEqual(['g1', 'g2']);
    const tooMany = Array.from({ length: 21 }, (_, i) => `g${i}`);
    await expect(setDoc(doc(a.db, 'carts', a.uid), { items: [], updatedAt: Date.now(), mergedGuests: tooMany }, { merge: true })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(a.db, 'carts', a.uid), { items: [], updatedAt: Date.now(), mergedGuests: 'g1' }, { merge: true })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('admins manage catalogue but stock still goes through the audited function', async () => {
    const admin = await newClient({ admin: true });
    const p = await makeProduct({ stock: [3] });
    await updateDoc(doc(admin.db, 'products', p.id), { price: 199900, updatedAt: Date.now() });
    await expect(updateDoc(doc(admin.db, 'productVariants', p.variants[0]), { stock: 50 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(admin.db, 'products', p.id), { ratingAvg: 5 })).rejects.toMatchObject({ code: 'permission-denied' });
    const r = await admin.call<any>('adminAdjustStock', { variantId: p.variants[0], mode: 'delta', value: 7, note: 'restock' });
    expect(r.stock).toBe(10);
    const moves = await getDocs(query(collection(admin.db, 'inventoryMovements'), where('variantId', '==', p.variants[0])));
    expect(moves.docs.some((d) => d.data().type === 'adjust' && d.data().delta === 7)).toBe(true);
    await expect(admin.call('adminAdjustStock', { variantId: p.variants[0], mode: 'set', value: -1 })).rejects.toThrow();
  });

  it('unpublished products are invisible to the public; reviews need approval to be public', async () => {
    const c = await newClient();
    const p = await makeProduct();
    await adb.collection('products').doc(p.id).update({ published: false });
    await expect(getDoc(doc(c.db, 'products', p.id))).rejects.toMatchObject({ code: 'permission-denied' });
    await adb.collection('reviews').doc(`r-${p.id}`).set({ productId: p.id, userId: 'someone', status: 'pending', rating: 5 });
    await expect(getDoc(doc(c.db, 'reviews', `r-${p.id}`))).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('only the owner can grant admin access', async () => {
    const admin = await newClient({ admin: true });
    const owner = await newClient({ owner: true });
    const target = await newClient();
    await expect(admin.call('setAdminRole', { email: target.email, admin: true })).rejects.toThrow(/owner/);
    await owner.call('setAdminRole', { email: target.email, admin: true });
    await target.auth.currentUser!.getIdToken(true);
    expect((await target.auth.currentUser!.getIdTokenResult()).claims.admin).toBe(true);
  });

  it('removing an admin takes effect at once, even while their token still says admin', async () => {
    const a = await newClient({ admin: true });
    expect((await getDocs(collection(a.db, 'coupons'))).size).toBeGreaterThanOrEqual(0);
    await a.call('adminDashboard');
    // claim still in the token, but the registry entry is gone (what setAdminRole does on removal)
    await adb.collection('adminUsers').doc(a.uid).delete();
    expect((await a.auth.currentUser!.getIdTokenResult()).claims.admin).toBe(true);
    await expect(getDocs(collection(a.db, 'coupons'))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(a.db, 'settings', 'site'), { announcement: 'x' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(a.call('adminDashboard')).rejects.toThrow(/removed/);
  });

  it('owner removing an admin deletes the registry entry and blocks admin functions', async () => {
    const owner = await newClient({ owner: true });
    const target = await newClient();
    await owner.call('setAdminRole', { email: target.email, admin: true });
    await target.auth.currentUser!.getIdToken(true);
    await target.call('adminDashboard');
    await owner.call('setAdminRole', { email: target.email, admin: false });
    expect((await adb.collection('adminUsers').doc(target.uid).get()).exists).toBe(false);
    expect((await aauth.getUser(target.uid)).customClaims?.admin).toBe(false);
    await expect(target.call('adminDashboard')).rejects.toThrow();
  });

  it('admin product edits must keep a valid slug, name and published flag', async () => {
    const a = await newClient({ admin: true });
    const p = await makeProduct();
    await updateDoc(doc(a.db, 'products', p.id), { name: 'Renamed', updatedAt: Date.now() });
    await expect(updateDoc(doc(a.db, 'products', p.id), { slug: 'Bad Slug!' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(a.db, 'products', p.id), { published: 'yes' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(a.db, 'products', p.id), { name: '' })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('customer callables are rate limited', async () => {
    const c = await newClient();
    for (let i = 0; i < 10; i++) await expect(c.call('cancelMyOrder', { orderId: 'does-not-exist' })).rejects.toThrow(/not found/i);
    await expect(c.call('cancelMyOrder', { orderId: 'does-not-exist' })).rejects.toThrow(/Too many requests/);
  });
});

describe('Storage security rules', () => {
  const storageOf = (c: Awaited<ReturnType<typeof newClient>>) => { const st = getStorage(c.app, 'demo-dates.appspot.com'); connectStorageEmulator(st, '127.0.0.1', 9199); return st; };
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  it('only current admins upload, and only raster images or MP4/WebM video', async () => {
    const admin = await newClient({ admin: true });
    const customer = await newClient();
    const sa = storageOf(admin);
    await uploadBytes(ref(sa, `content/rules-test-${Date.now()}.png`), png, { contentType: 'image/png' });
    await expect(uploadBytes(ref(sa, `content/rules-test-${Date.now()}.svg`), new TextEncoder().encode('<svg/>'), { contentType: 'image/svg+xml' })).rejects.toMatchObject({ code: 'storage/unauthorized' });
    await expect(uploadBytes(ref(sa, `products/x/clip-${Date.now()}.mov`), png, { contentType: 'video/quicktime' })).rejects.toMatchObject({ code: 'storage/unauthorized' });
    await expect(uploadBytes(ref(storageOf(customer), `content/rules-test-${Date.now()}.png`), png, { contentType: 'image/png' })).rejects.toMatchObject({ code: 'storage/unauthorized' });
    await adb.collection('adminUsers').doc(admin.uid).delete();
    await expect(uploadBytes(ref(sa, `content/rules-test-${Date.now()}.png`), png, { contentType: 'image/png' })).rejects.toMatchObject({ code: 'storage/unauthorized' });
  });
});
