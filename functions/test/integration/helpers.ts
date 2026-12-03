import { initializeApp as initClient, deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';

import { initializeApp as initAdmin, getApps } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { getAuth as adminAuthFn } from 'firebase-admin/auth';

export const PROJECT = 'demo-dates';
export const FN_BASE = `http://127.0.0.1:5001/${PROJECT}/asia-south1`;
if (!getApps().length) initAdmin({ projectId: PROJECT });
export const adb = adminFirestore();
export const aauth = adminAuthFn();

let n = 0;
const apps: FirebaseApp[] = [];

export interface Client {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  uid: string;
  email: string;
  call: <T = any>(name: string, data?: unknown) => Promise<T>;
}

export async function newClient(opts: { admin?: boolean; owner?: boolean; consent?: boolean } = {}): Promise<Client> {
  const app = initClient({ projectId: PROJECT, apiKey: 'demo-key', authDomain: 'demo-dates.firebaseapp.com' }, `c${Date.now()}_${n++}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const fns = getFunctions(app, 'asia-south1');
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const email = `t${Date.now()}${n}${Math.random().toString(36).slice(2, 6)}@test.dates`;
  const cred = await createUserWithEmailAndPassword(auth, email, 'password-123');
  const uid = cred.user.uid;
  if (opts.admin || opts.owner) {
    await aauth.setCustomUserClaims(uid, { admin: true, ...(opts.owner ? { owner: true } : {}) });
    await adb.collection('adminUsers').doc(uid).set({ email, role: opts.owner ? 'owner' : 'admin', createdAt: Date.now() });
    await cred.user.getIdToken(true);
  }
  await adb.collection('users').doc(uid).set({ name: 'Test Customer', email, phone: null, addresses: [], marketingConsent: opts.consent ?? false, createdAt: Date.now(), updatedAt: Date.now() });
  const call = async <T,>(name: string, data?: unknown) => (await httpsCallable(fns, name)(data ?? {})).data as T;
  return { app, auth, db, uid, email, call };
}

const madeProducts: string[] = [];

/** Signs clients out and deletes the products this test file created, so they never show up in the dev storefront. */
export async function cleanup() {
  await Promise.all(apps.splice(0).map((a) => deleteApp(a)));
  for (const id of madeProducts.splice(0)) {
    const vs = await adb.collection('productVariants').where('productId', '==', id).get();
    await Promise.all([...vs.docs.map((d) => d.ref.delete()), adb.collection('products').doc(id).delete()]);
  }
}

/** Creates an isolated product with one or more variants so tests never depend on seed data. */
export async function makeProduct(opts: { price?: number; salePrice?: number | null; stock?: number[]; categoryId?: string } = {}) {
  const id = `test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const stock = opts.stock ?? [5];
  madeProducts.push(id);
  await adb.collection('products').doc(id).set({
    slug: id, sku: id.toUpperCase(), name: `Test Tee ${id.slice(-5)}`, description: 'Test product', gender: 'men',
    categoryId: opts.categoryId ?? 'men-t-shirts', price: opts.price ?? 150000, salePrice: opts.salePrice ?? null,
    images: [{ url: '/images/products/x.webp', alt: 'x', colour: 'Black' }], sizes: ['M'], colours: [{ key: 'black', name: 'Black', hex: '#000' }],
    material: 'Cotton', specifications: [], care: [], tags: ['men', 't-shirts', 'testtag'], featured: false, newArrival: false, bestSeller: false,
    published: true, ratingAvg: 0, ratingCount: 0, totalStock: stock.reduce((a, b) => a + b, 0), soldCount: 0, createdAt: Date.now(), updatedAt: Date.now(),
  });
  const variants = await Promise.all(stock.map(async (s, i) => {
    const vid = `${id}-V${i}`;
    await adb.collection('productVariants').doc(vid).set({ productId: id, sku: `${id}-V${i}`, size: ['S', 'M', 'L', 'XL'][i] ?? 'M', colour: 'Black', stock: s, active: true });
    return vid;
  }));
  return { id, variants };
}

export const address = {
  name: 'Aarav Sharma', phone: '9876543210', line1: '12 Model Town', line2: '', landmark: '', city: 'Ludhiana', state: 'Punjab', pincode: '141002', country: 'IN',
};

export const key = () => `k-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export async function stockOf(variantId: string) {
  return (await adb.collection('productVariants').doc(variantId).get()).data()!.stock as number;
}
export async function orderDoc(orderId: string) {
  return (await adb.collection('orders').doc(orderId).get()).data()!;
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Poll until a predicate holds (triggers run asynchronously in the emulator). */
export async function eventually<T>(fn: () => Promise<T>, ok: (v: T) => boolean, timeoutMs = 15000): Promise<T> {
  const start = Date.now();
  let last: T;
  do {
    last = await fn();
    if (ok(last)) return last;
    await sleep(300);
  } while (Date.now() - start < timeoutMs);
  return last!;
}

export async function simulatePay(rzpOrderId: string, body: Record<string, unknown> = {}) {
  const r = await fetch('http://127.0.0.1:7071/simulate/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: rzpOrderId, ...body }) });
  return r.json() as Promise<any>;
}
export async function simulateTracking(awb: string, status: string, token?: string) {
  const r = await fetch('http://127.0.0.1:7072/simulate/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ awb, status, ...(token ? { token } : {}) }) });
  return r.json() as Promise<{ webhookStatus: number }>;
}
export async function devJob(job: string, params: Record<string, string | number> = {}) {
  const q = new URLSearchParams({ job, ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
  const r = await fetch(`${FN_BASE}/devTools?${q}`);
  return r.json() as Promise<any>;
}

/** Deliver one signed Razorpay webhook through the mock (same eventId = an exact replay). */
export async function simulateWebhook(event: string, payload: unknown, opts: { eventId?: string; badSignature?: boolean } = {}) {
  const r = await fetch('http://127.0.0.1:7071/simulate/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, payload, ...opts }) });
  return r.json() as Promise<{ status: number; text: string; eventId: string }>;
}
export async function mockPayment(paymentId: string) {
  return (await fetch(`http://127.0.0.1:7071/simulate/payments/${paymentId}`)).json() as Promise<any>;
}

const SR_MOCK = 'http://127.0.0.1:7072';
export async function shiprocketStats() { return (await fetch(`${SR_MOCK}/simulate/stats`)).json() as Promise<{ created: number; cancelled: number; awb: number }>; }
export async function shiprocketOrder(channelOrderId: string) { return (await fetch(`${SR_MOCK}/simulate/orders/${encodeURIComponent(channelOrderId)}`)).json() as Promise<any>; }
export async function setCourierTracking(awb: string, status: string) {
  await fetch(`${SR_MOCK}/simulate/set-track/${awb}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
}
/** Push a raw courier webhook (lets tests send an old AWB, a return shipment, etc.). */
export async function courierEvent(body: Record<string, unknown>) {
  const r = await fetch(`${SR_MOCK}/simulate/track`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json() as Promise<{ webhookStatus: number; text: string }>;
}
