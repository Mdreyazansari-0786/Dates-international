#!/usr/bin/env node
/**
 * Order placement and lifecycle, end to end in a real browser against the local emulators, the dummy Razorpay and
 * the dummy Shiprocket (the "Test Journey A / B / C" list of the functional audit).
 *
 *   needs: `npm run emulators:fresh`, `npm run mocks`, `npm run seed`, `npm run dev` (port 5173)
 *   run:   npm run e2e:orders        (add --headed to watch)
 *
 * It creates its own two products, coupon and customer, so stock and totals are known exactly. Everything runs on
 * the emulator only and is removed afterwards.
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
const FUNCTIONS = 'http://127.0.0.1:5001/demo-dates/asia-south1';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
initializeApp({ projectId: 'demo-dates' });
const db = getFirestore();
const auth = getAuth();

const stamp = Date.now().toString(36);
const P1 = { id: `flow1-${stamp}`, slug: `e2e-flow-jacket-${stamp}`, name: `E2E Flow Jacket ${stamp}`, price: 120000 };
const P2 = { id: `flow2-${stamp}`, slug: `e2e-flow-tee-${stamp}`, name: `E2E Flow Tee ${stamp}`, price: 90000 };
const V1 = `${P1.id}-M`, V2 = `${P2.id}-M`;
const COUPON = `FLOW${stamp}`.toUpperCase().slice(0, 20);
const EMAIL = `e2e-flow-${stamp}@dates.test`;
const PASSWORD = 'e2e-password-123';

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
const stockOf = async (vid) => (await db.collection('productVariants').doc(vid).get()).data().stock;
const getOrder = async (id) => ({ id, ...(await db.collection('orders').doc(id).get()).data() });
const ordersOf = async (uid) => (await db.collection('orders').where('userId', '==', uid).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const poll = async (fn, ok, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (ok(v)) return v; if (Date.now() > end) return v; await new Promise((r) => setTimeout(r, 300)); }
};
const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`;

async function setup() {
  const product = (p, categoryId, stock) => Promise.all([
    db.collection('products').doc(p.id).set({
      slug: p.slug, sku: p.id.toUpperCase(), name: p.name, description: 'Automated test product. Not for sale.',
      gender: 'men', categoryId, price: p.price, salePrice: null,
      images: [{ url: '/images/men/men-parka-flat.jpg', alt: p.name, colour: 'Black' }], videoUrl: null,
      sizes: ['M'], colours: [{ key: 'black', name: 'Black', hex: '#111111' }], material: 'Test', specifications: [], care: [],
      tags: ['men'], featured: false, newArrival: false, bestSeller: false, published: true, isDemo: true,
      ratingAvg: 0, ratingCount: 0, totalStock: stock, soldCount: 0, createdAt: Date.now(), updatedAt: Date.now(),
    }),
    db.collection('productVariants').doc(`${p.id}-M`).set({ productId: p.id, sku: `${p.id}-M`.toUpperCase(), size: 'M', colour: 'Black', stock, active: true, isDemo: true }),
  ]);
  await product(P1, 'men-jackets', 5);
  await product(P2, 'men-hoodies', 3);
  await db.collection('coupons').doc(COUPON).set({
    code: COUPON, type: 'fixed', value: 10000, description: '₹100 off (automated test)', minCartValue: 0, maxDiscount: null,
    startsAt: null, endsAt: null, usageLimit: null, usedCount: 0, perCustomerLimit: 5, categoryIds: [], productIds: [],
    firstOrderOnly: false, active: true, isDemo: true,
  });
  const user = await auth.createUser({ email: EMAIL, password: PASSWORD, displayName: 'E2E Flow Shopper', emailVerified: true });
  return user.uid;
}

async function teardown(uid) {
  const batch = db.batch();
  for (const p of [P1, P2]) { batch.delete(db.collection('products').doc(p.id)); batch.delete(db.collection('productVariants').doc(`${p.id}-M`)); }
  batch.delete(db.collection('coupons').doc(COUPON));
  await batch.commit().catch(() => {});
  if (uid) {
    await auth.deleteUser(uid).catch(() => {});
    await db.collection('users').doc(uid).delete().catch(() => {});
    await db.collection('carts').doc(uid).delete().catch(() => {});
  }
}

async function main() {
  const uid = await setup();
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  shotPage = page;
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  const sizeBtn = (s) => page.locator('fieldset').filter({ hasText: 'Size' }).getByRole('button', { name: new RegExp(`^${s}( —|$)`) });
  const line = (name) => page.locator('li').filter({ hasText: name });
  const subtotal = () => page.getByLabel('Order summary').locator('div', { hasText: /^Subtotal/ }).first();
  const addToBag = async (p, qty = 1) => {
    await page.goto(`${BASE}/product/${p.slug}`);
    await sizeBtn('M').click();
    await page.getByText(/In stock|Only \d+ left/).first().waitFor();
    for (let i = 1; i < qty; i++) await page.getByRole('button', { name: 'Increase quantity' }).first().click();
    await page.getByRole('button', { name: 'Add to bag' }).click();
    await page.getByText(/added to your bag/).waitFor();
    await page.keyboard.press('Escape');
  };
  const fillAddress = async (pin) => {
    await page.fill('#co-phone', '9876543210');
    await page.fill('#co-addr-name', 'E2E Flow Shopper');
    await page.fill('#co-addr-phone', '9876543210');
    await page.fill('#co-addr-line1', '12 Model Town');
    await page.fill('#co-addr-city', 'Ludhiana');
    await page.selectOption('#co-addr-state', 'Punjab');
    await page.fill('#co-addr-pincode', pin);
  };
  const orderButton = () => page.getByRole('button', { name: /^(Place order|Pay)\b/ });

  try {
    console.log('Bag: several products and quantities (guest)');
    await step('two products, one of them twice, are added from their product pages', async () => {
      await addToBag(P1, 2);
      await addToBag(P2, 1);
      await page.goto(`${BASE}/cart`);
      await line(P1.name).getByLabel('Quantity 2').waitFor();
      await line(P2.name).getByLabel('Quantity 1').waitFor();
      await subtotal().getByText(rupees(2 * P1.price + P2.price)).waitFor();
    });
    await step('quantity up and down, remove and add again keep the subtotal right', async () => {
      await line(P2.name).getByRole('button', { name: 'Increase quantity' }).click();
      await subtotal().getByText(rupees(2 * P1.price + 2 * P2.price)).waitFor();
      await line(P2.name).getByRole('button', { name: 'Decrease quantity' }).click();
      await subtotal().getByText(rupees(2 * P1.price + P2.price)).waitFor();
      await line(P2.name).getByRole('button', { name: 'Remove' }).click();
      await subtotal().getByText(rupees(2 * P1.price)).waitFor();
      await addToBag(P2, 1);
      await page.goto(`${BASE}/cart`);
      await subtotal().getByText(rupees(2 * P1.price + P2.price)).waitFor();
      expectEq(await page.locator('li').filter({ hasText: /E2E Flow/ }).count(), 2, 'bag lines (no duplicates)');
    });

    console.log('Sign in and checkout');
    await step('signing in at checkout keeps the whole bag (2 lines, 3 pieces) on the account', async () => {
      await page.goto(`${BASE}/login?next=/checkout`);
      await page.fill('#li-email', EMAIL);
      await page.fill('#li-pass', PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL(/\/checkout$/);
      const items = await poll(() => db.collection('carts').doc(uid).get().then((s) => s.data()?.items ?? []), (i) => i.length === 2);
      expectEq(items.map((i) => `${i.variantId}:${i.qty}`).sort().join(','), [`${V1}:2`, `${V2}:1`].sort().join(','), 'saved bag');
    });
    await step('a PIN code no courier serves blocks the order', async () => {
      await fillAddress('990001');
      await page.getByText('Sorry, we do not deliver to this PIN code yet.').waitFor();
      if (!(await orderButton().isDisabled())) throw new Error('order button enabled for an unserviceable PIN code');
    });
    await step('a PIN code without cash collection turns Cash on Delivery off', async () => {
      await page.fill('#co-addr-pincode', '980001');
      await page.getByText('✓ We deliver to 980001').waitFor();
      const cod = page.getByRole('radio', { name: /Cash on Delivery/ });
      if (!(await poll(() => cod.isDisabled(), (d) => d, 10000))) throw new Error('Cash on Delivery stays available');
      await page.getByText('Not available for this PIN code').first().waitFor();
    });
    await step('a serviceable PIN code is confirmed by the courier check', async () => {
      await page.fill('#co-addr-pincode', '141002');
      await page.getByText('✓ We deliver to 141002').waitFor();
    });
    await step('a failed price check says so, keeps the order button off, and "Try again" recovers', async () => {
      await page.route('**/quoteOrder', (r) => r.abort('failed'));
      await page.getByText('Cash on Delivery', { exact: true }).click();
      const alert = page.getByRole('alert').filter({ hasText: /Try again/ });
      await alert.waitFor();
      if (!(await orderButton().isDisabled())) throw new Error('order button enabled while the total is not confirmed');
      await page.unroute('**/quoteOrder');
      await alert.getByRole('button', { name: 'Try again' }).click();
      await page.getByRole('button', { name: `Place order · ${rupees(2 * P1.price + P2.price + 4900)}` }).waitFor();
    });
    await step('a valid coupon is priced by the server', async () => {
      await page.fill('#co-coupon', COUPON.toLowerCase());
      await page.locator('#co-coupon').press('Enter');
      await page.getByText(`✓ ${COUPON} applied`).waitFor();
      await page.getByRole('button', { name: `Place order · ${rupees(2 * P1.price + P2.price - 10000 + 4900)}` }).waitFor();
    });
    await step('reloading the checkout keeps the bag and the coupon', async () => {
      await page.reload();
      await page.getByText(`✓ ${COUPON} applied`).waitFor();
      await fillAddress('141002');
      await page.getByText('✓ We deliver to 141002').waitFor();
      await page.getByText('Cash on Delivery', { exact: true }).click();
      await page.getByRole('button', { name: `Place order · ${rupees(2 * P1.price + P2.price - 10000 + 4900)}` }).waitFor();
    });

    let codId;
    await step('a double click on "Place order" creates exactly one COD order', async () => {
      await orderButton().dblclick();
      await page.waitForURL(/\/order\/[^/]+\/confirmation/);
      codId = page.url().match(/order\/([^/]+)\/confirmation/)[1];
      await new Promise((r) => setTimeout(r, 1500)); // a second create would have landed by now
      expectEq((await ordersOf(uid)).length, 1, 'orders for this customer');
    });
    await step('the order is saved with database prices, the discount, the COD fee and reserved stock', async () => {
      const o = await getOrder(codId);
      expectEq(o.items.map((i) => `${i.variantId}:${i.qty}:${i.unitPrice}`).sort().join(','), [`${V1}:2:${P1.price}`, `${V2}:1:${P2.price}`].sort().join(','), 'items');
      expectEq(o.pricing.subtotal, 2 * P1.price + P2.price, 'subtotal');
      expectEq(o.pricing.discount, 10000, 'discount');
      expectEq(o.pricing.shipping, 0, 'shipping (over the free-shipping threshold)');
      expectEq(o.pricing.codFee, 4900, 'COD fee');
      expectEq(o.pricing.total, 2 * P1.price + P2.price - 10000 + 4900, 'total');
      expectEq(`${o.paymentMethod}/${o.paymentStatus}/${o.status}`, 'cod/cod_pending/cod_confirmed', 'payment and status');
      expectEq(o.shippingAddress?.pincode, '141002', 'delivery PIN code');
      expectEq(o.coupon?.code, COUPON, 'coupon');
      expectEq(`${await stockOf(V1)}/${await stockOf(V2)}`, '3/2', 'stock after the order');
      expectEq((await db.collection('coupons').doc(COUPON).get()).data().usedCount, 1, 'coupon use counted');
    });
    await step('the confirmation shows the order number and the total', async () => {
      const o = await getOrder(codId);
      await page.getByRole('heading', { name: 'Thank you for your order' }).waitFor();
      await page.getByText(o.orderNumber).first().waitFor();
      await page.getByText(rupees(o.pricing.total)).first().waitFor();
    });
    await step('the order is listed under Account → Orders', async () => {
      const o = await getOrder(codId);
      await page.goto(`${BASE}/account/orders`);
      await page.getByText(o.orderNumber).first().waitFor();
    });

    console.log('Admin');
    const admin = await ctx.browser().newContext({ viewport: { width: 1280, height: 900 } }).then((c) => c.newPage());
    admin.setDefaultTimeout(20000);
    await step('the store owner sees the new order in the admin order list', async () => {
      const o = await getOrder(codId);
      await admin.goto(`${BASE}/admin`);
      await admin.fill('#li-email', 'owner@dates.test');
      await admin.fill('#li-pass', 'dates-owner-123');
      await admin.getByRole('button', { name: 'Sign in', exact: true }).click();
      await admin.getByRole('heading', { name: 'Dashboard' }).waitFor();
      await admin.goto(`${BASE}/admin/orders`);
      await admin.getByText(o.orderNumber).first().waitFor();
    });
    await step('the owner moves it to Processing', async () => {
      await admin.goto(`${BASE}/admin/orders/${codId}`);
      await admin.getByLabel('New status').selectOption('processing');
      await admin.getByRole('button', { name: 'Update', exact: true }).click();
      await admin.getByText('Status set to Processing').waitFor();
      expectEq((await poll(() => getOrder(codId), (o) => o.status === 'processing')).status, 'processing', 'status');
    });
    await step('the customer sees "Processing" on the order page', async () => {
      await page.goto(`${BASE}/account/orders/${codId}`);
      await page.getByText('Processing').first().waitFor();
    });
    await admin.context().close();

    console.log('Customer cancellation');
    await step('the customer cancels the order; its stock and the coupon use come back', async () => {
      await page.getByRole('button', { name: 'Cancel order' }).click();
      await page.fill('#cx-reason', 'Ordered by mistake (automated test)');
      await page.getByRole('button', { name: 'Yes, cancel order' }).click();
      await page.getByText('Order cancelled').first().waitFor();
      expectEq((await poll(() => getOrder(codId), (o) => o.status === 'cancelled')).status, 'cancelled', 'status');
      expectEq(`${await stockOf(V1)}/${await stockOf(V2)}`, '5/3', 'stock after cancelling');
      expectEq((await db.collection('coupons').doc(COUPON).get()).data().usedCount, 0, 'coupon use returned');
    });

    console.log('Prepaid (dummy Razorpay)');
    const payNow = async () => {
      await addToBag(P1, 1);
      await page.goto(`${BASE}/checkout`);
      await page.getByText('12 Model Town').first().waitFor(); // the address saved at the first checkout
      await page.getByRole('button', { name: `Pay ${rupees(P1.price + 9900)}` }).click();
      await page.getByRole('dialog', { name: 'Local payment simulator' }).waitFor();
    };
    let paidId;
    await step('closing the payment window leaves the order unpaid with its stock reserved', async () => {
      await payNow();
      await page.getByRole('button', { name: 'Close without paying' }).click();
      await page.waitForURL(/payment=dismissed/);
      paidId = new URL(page.url()).pathname.split('/').pop();
      const o = await getOrder(paidId);
      expectEq(`${o.paymentMethod}/${o.status}`, 'razorpay/placed', 'order after closing the window');
      if (o.paymentStatus === 'paid') throw new Error('marked paid without a payment');
      expectEq(await stockOf(V1), 4, 'stock reserved');
    });
    await step('a failed retry still leaves it unpaid', async () => {
      await page.getByRole('button', { name: 'Retry payment' }).click();
      await page.getByRole('button', { name: 'Simulate failed payment' }).click();
      await page.getByRole('dialog', { name: 'Local payment simulator' }).waitFor({ state: 'detached' });
      const o = await getOrder(paidId);
      if (o.paymentStatus === 'paid') throw new Error('failed payment marked paid');
      expectEq(o.status, 'placed', 'status after a failed retry');
    });
    await step('a successful retry is verified by the server; one order, stock taken once', async () => {
      await page.goto(`${BASE}/account/orders/${paidId}`);
      await page.getByRole('button', { name: 'Complete payment' }).click();
      await page.getByRole('button', { name: 'Simulate successful payment' }).click();
      await page.getByText('Payment confirmed').first().waitFor();
      const o = await poll(() => getOrder(paidId), (d) => d.paymentStatus === 'paid');
      expectEq(`${o.paymentStatus}/${o.status}`, 'paid/payment_confirmed', 'payment and status');
      if (!o.razorpayPaymentId) throw new Error('no verified payment id');
      expectEq((await ordersOf(uid)).filter((x) => x.paymentMethod === 'razorpay').length, 1, 'prepaid orders');
      expectEq(await stockOf(V1), 4, 'stock taken once');
    });
    await step('an abandoned online order is cancelled by the 30-minute clean-up and its stock released', async () => {
      await payNow();
      await page.getByRole('button', { name: 'Close without paying' }).click();
      await page.waitForURL(/payment=dismissed/);
      const id = new URL(page.url()).pathname.split('/').pop();
      expectEq(await stockOf(V1), 3, 'stock reserved by the unpaid order');
      const res = await fetch(`${FUNCTIONS}/devTools?job=expire&maxAgeMs=0`).then((r) => r.json());
      if (!(res.expired >= 1)) throw new Error(`clean-up expired ${res.expired} orders`);
      const o = await getOrder(id);
      expectEq(o.status, 'payment_failed', 'status after the clean-up');
      expectEq(await stockOf(V1), 4, 'stock released');
    });

    console.log('Session');
    await step('after signing out, checkout asks to sign in and no order can be placed', async () => {
      const before = (await ordersOf(uid)).length;
      await page.goto(`${BASE}/account`);
      await page.getByRole('button', { name: 'Sign out' }).click();
      await page.goto(`${BASE}/checkout`);
      await page.getByRole('heading', { name: /Sign in to check out|Your bag is empty/ }).waitFor();
      expectEq((await ordersOf(uid)).length, before, 'orders after signing out');
    });

    await step('no page errors or unexpected console errors', async () => {
      if (pageErrors.length) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
      // The deliberately aborted price check logs one failed request; anything else is unexpected.
      const unexpected = consoleErrors.filter((t) => !/net::ERR_FAILED|Failed to load resource/.test(t));
      if (unexpected.length) throw new Error(`console errors: ${unexpected.slice(0, 5).join(' | ')}`);
    });
    console.log(`\n${passed} checks passed`);
  } finally {
    await browser.close();
    await teardown(uid);
  }
}

main().then(() => process.exit(0), () => { console.error(`\nE2E order flow failed after ${passed} passing checks`); process.exit(1); });
