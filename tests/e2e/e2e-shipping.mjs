#!/usr/bin/env node
/**
 * End-to-end shipping (Phase 7) in a real browser: the admin checks the Shiprocket connection, picks a courier from
 * live rates, creates the shipment and AWB, opens the label, and courier updates reach the admin and the customer.
 *
 *   needs: `npm run emulators:fresh`, `npm run seed`, `npm run mocks`, `npm run dev` (port 5173)
 *   run:   npm run e2e:shipping        (add --headed to watch)
 *
 * Shiprocket is the local test double (backend/scripts/mock-gateways.mjs). The real account is checked with docs/TESTING.md § Shiprocket.
 */
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';
const PROJECT = 'demo-dates';
const FN = `http://127.0.0.1:5001/${PROJECT}/asia-south1`;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
initializeApp({ projectId: PROJECT });
const db = getFirestore();
const auth = getAuth();

const stamp = Date.now().toString(36);
const PID = `e2e-ship-${stamp}`;
const VID = `${PID}-m`;
const EMAIL = `ship-${stamp}@dates.test`;
const PASSWORD = 'ship-test-123';

let passed = 0;
let shotPage = null;
const step = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    console.error(`  ✗ ${name}\n    ${e.message.split('\n')[0]}`);
    if (shotPage) { await shotPage.screenshot({ path: 'e2e-failure.png', fullPage: true }).catch(() => {}); console.error(`    screenshot: e2e-failure.png (${shotPage.url()})`); }
    throw e;
  }
};
const expectEq = (a, b, what) => { if (a !== b) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const poll = async (fn, ok, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (ok(v)) return v; if (Date.now() > end) return v; await new Promise((r) => setTimeout(r, 300)); }
};

async function signInToken(email, password) {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  return (await r.json()).idToken;
}
async function callFn(name, data, token) {
  const r = await fetch(`${FN}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ data }) });
  const j = await r.json();
  if (j.error) throw new Error(`${name}: ${j.error.message}`);
  return j.result;
}

async function setup() {
  await db.collection('products').doc(PID).set({
    slug: PID, sku: PID.toUpperCase(), name: `E2E Shipping Tee ${stamp}`, description: 'Automated test product. Not for sale.',
    gender: 'men', categoryId: 'men-t-shirts', price: 129900, salePrice: null,
    images: [{ url: '/images/men/men-parka-flat.jpg', alt: 'Test', colour: 'Black' }], videoUrl: null,
    sizes: ['M'], colours: [{ key: 'black', name: 'Black', hex: '#111111' }], material: 'Test', specifications: [], care: [],
    tags: ['men'], featured: false, newArrival: false, bestSeller: false, published: true, isDemo: true,
    ratingAvg: 0, ratingCount: 0, totalStock: 3, soldCount: 0, createdAt: Date.now(), updatedAt: Date.now(),
  });
  await db.collection('productVariants').doc(VID).set({ productId: PID, sku: VID.toUpperCase(), size: 'M', colour: 'Black', stock: 3, active: true, isDemo: true });
  const user = await auth.createUser({ email: EMAIL, password: PASSWORD, displayName: 'E2E Shipper', emailVerified: true });
  const token = await signInToken(EMAIL, PASSWORD);
  await callFn('ensureProfile', { name: 'E2E Shipper' }, token);
  const order = await callFn('createOrder', {
    items: [{ productId: PID, variantId: VID, qty: 1 }],
    address: { name: 'Riya Kapoor', phone: '9876543210', line1: '21 Marine Drive', line2: '', landmark: '', city: 'Mumbai', state: 'Maharashtra', pincode: '400001', country: 'IN' },
    email: EMAIL, phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'cod', idempotencyKey: `e2e-${stamp}`,
  }, token);
  return { uid: user.uid, orderId: order.orderId, orderNumber: order.orderNumber };
}

async function teardown(ctx) {
  await db.collection('products').doc(PID).delete().catch(() => {});
  await db.collection('productVariants').doc(VID).delete().catch(() => {});
  if (!ctx) return;
  await auth.deleteUser(ctx.uid).catch(() => {});
  for (const c of ['users', 'carts']) await db.collection(c).doc(ctx.uid).delete().catch(() => {});
  await db.collection('orders').doc(ctx.orderId).delete().catch(() => {});
  await db.collection('shipments').doc(ctx.orderId).delete().catch(() => {});
}

async function main() {
  let ctx = null;
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
  try {
    ctx = await setup();
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    shotPage = page;

    console.log('Admin');
    await page.goto(`${BASE}/login?next=/admin/settings`);
    await page.fill('#li-email', 'owner@dates.test');
    await page.fill('#li-pass', 'dates-owner-123');
    await page.getByRole('button', { name: /sign in/i }).first().click();
    await page.waitForURL(/\/admin\/settings$/);

    await step('settings: the Shiprocket connection check finds the Ludhiana 141008 pickup address', async () => {
      await page.getByRole('button', { name: 'Check Shiprocket setup' }).click();
      await page.getByText(/Signed in\. Pickup “Ludhiana Warehouse” found at PIN 141008/).waitFor();
    });

    await page.goto(`${BASE}/admin/orders/${ctx.orderId}`);
    await step('order: live couriers with rates and delivery days; only COD couriers for a COD order', async () => {
      await page.getByRole('button', { name: 'See couriers & rates' }).click();
      const radios = page.getByRole('radio');
      await radios.first().waitFor();
      expectEq(await radios.count(), 2, 'courier options');
      await page.getByText('Delhivery Surface').waitFor();
      await page.getByText('Xpressbees').waitFor();
      await page.getByText('recommended').waitFor();
      if (!(await page.getByText(/₹\s?\d+/).first().isVisible())) throw new Error('no rate shown');
    });

    await step('order: the chosen courier is used for the shipment and the AWB appears', async () => {
      await page.getByRole('radio').first().check(); // Delhivery Surface
      await page.getByRole('button', { name: 'Create shipment & AWB' }).click();
      await page.getByText(/Delhivery Surface · AWB MOCKAWB\d+/).waitFor();
      const s = await poll(() => db.collection('shipments').doc(ctx.orderId).get().then((d) => d.data()), (d) => Boolean(d?.awb));
      expectEq(s.courierName, 'Delhivery Surface', 'courier');
      expectEq((await db.collection('orders').doc(ctx.orderId).get()).data().status, 'processing', 'order status');
    });

    await step('order: the label opens from Shiprocket', async () => {
      const [popup] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Label' }).click()]);
      if (!popup.url().includes('label.pdf')) throw new Error(`label url ${popup.url()}`);
      await popup.close();
    });

    await step('order: courier tracking updates reach the admin screen', async () => {
      const awb = (await db.collection('shipments').doc(ctx.orderId).get()).data().awb;
      const r = await fetch('http://127.0.0.1:7072/simulate/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ awb, status: 'IN TRANSIT' }) }).then((x) => x.json());
      expectEq(r.webhookStatus, 200, 'webhook');
      await page.getByText(/· IN TRANSIT/).first().waitFor();
    });

    console.log('Customer');
    const cctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const cp = await cctx.newPage();
    cp.setDefaultTimeout(20000);
    shotPage = cp;
    await cp.goto(`${BASE}/login?next=/account/orders/${ctx.orderId}`);
    await cp.fill('#li-email', EMAIL);
    await cp.fill('#li-pass', PASSWORD);
    await cp.getByRole('button', { name: /sign in/i }).first().click();
    await step('customer (mobile): sees the courier, AWB, tracking link and latest scan', async () => {
      await cp.waitForURL(new RegExp(`/account/orders/${ctx.orderId}$`));
      await cp.getByText(/Delhivery Surface · AWB/).waitFor();
      await cp.getByRole('link', { name: /Track on courier website/ }).waitFor();
      await cp.getByText('IN TRANSIT').first().waitFor();
    });
    await cctx.close();
    console.log(`\n${passed} checks passed`);
  } finally {
    await browser.close();
    await teardown(ctx);
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
