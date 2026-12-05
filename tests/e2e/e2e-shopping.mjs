#!/usr/bin/env node
/**
 * End-to-end customer shopping flow (Phase 4), run in a real browser against the local emulators.
 *
 *   needs: `npm run emulators:fresh`, `npm run mocks`, `npm run seed`, `npm run dev` (port 5173)
 *   run:   npm run e2e            (add --headed to watch)
 *   needs Playwright: `npm i -D playwright && npx playwright install chromium` if it is not installed globally
 *
 * It creates its own test product (one size sold out, one size disabled, one size with 2 in stock) and its own
 * customer, so the stock edge cases do not depend on the demo catalogue. Everything runs on the emulator only.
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
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
initializeApp({ projectId: 'demo-dates' });
const db = getFirestore();
const auth = getAuth();

const stamp = Date.now().toString(36);
const PID = `e2e-${stamp}`;
const SLUG = `e2e-stock-test-${stamp}`;
const V = { S: `${PID}-S`, M: `${PID}-M`, L: `${PID}-L` };
const EMAIL = `e2e-${stamp}@dates.test`;
const PASSWORD = 'e2e-password-123';
const PRICE = 200000; // ₹2,000: above the ₹1,999 free-shipping threshold

let passed = 0;
let shotPage = null; // the page to screenshot when a step fails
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
const setStock = (vid, stock) => db.collection('productVariants').doc(vid).update({ stock });
const poll = async (fn, ok, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (ok(v)) return v; if (Date.now() > end) return v; await new Promise((r) => setTimeout(r, 300)); }
};

async function setup() {
  await db.collection('products').doc(PID).set({
    slug: SLUG, sku: `E2E-${stamp}`.toUpperCase(), name: `E2E Stock Test Jacket ${stamp}`, description: 'Automated test product. Not for sale.',
    gender: 'men', categoryId: 'men-jackets', price: PRICE, salePrice: null,
    images: [{ url: '/images/men/men-parka-flat.jpg', alt: 'Test jacket', colour: 'Black' }], videoUrl: null,
    sizes: ['S', 'M', 'L'], colours: [{ key: 'black', name: 'Black', hex: '#111111' }], material: 'Test', specifications: [], care: [],
    tags: ['men', 'jackets'], featured: false, newArrival: false, bestSeller: false, published: true, isDemo: true,
    ratingAvg: 0, ratingCount: 0, totalStock: 2, soldCount: 0, createdAt: Date.now(), updatedAt: Date.now(),
  });
  const variant = (size, stock, active = true) => db.collection('productVariants').doc(V[size]).set({ productId: PID, sku: V[size].toUpperCase(), size, colour: 'Black', stock, active, isDemo: true });
  await Promise.all([variant('S', 0), variant('M', 2), variant('L', 5, false)]);
  const user = await auth.createUser({ email: EMAIL, password: PASSWORD, displayName: 'E2E Shopper', emailVerified: true });
  return user.uid;
}

async function teardown(uid) {
  const batch = db.batch();
  batch.delete(db.collection('products').doc(PID));
  Object.values(V).forEach((id) => batch.delete(db.collection('productVariants').doc(id)));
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(20000);
  shotPage = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const sizeBtn = (s) => page.locator('fieldset').filter({ hasText: 'Size' }).getByRole('button', { name: new RegExp(`^${s}( —|$)`) });
  const qtyText = (n) => page.getByLabel(`Quantity ${n}`).first();

  try {
    console.log('Product page (guest)');
    await page.goto(`${BASE}/product/${SLUG}`);
    await step('sold-out and disabled sizes are marked sold out', async () => {
      await page.getByText('Select a size to see availability').waitFor(); // stock loaded
      expectEq(await sizeBtn('S').getAttribute('aria-label'), 'S — sold out', 'S label');
      expectEq(await sizeBtn('L').getAttribute('aria-label'), 'L — sold out', 'L label (inactive variant)');
      expectEq(await sizeBtn('M').getAttribute('aria-label'), 'M — only 2 left', 'M label');
    });
    await step('a sold-out size cannot be added', async () => {
      await sizeBtn('S').click();
      await page.getByText('Sold out in S').waitFor();
      if (!(await page.getByRole('button', { name: 'Sold out', exact: true }).isDisabled())) throw new Error('Add to bag is enabled for a sold-out size');
      await sizeBtn('L').click();
      if (!(await page.getByRole('button', { name: 'Sold out', exact: true }).isDisabled())) throw new Error('Add to bag is enabled for a disabled size');
    });
    await step('quantity is capped at live stock', async () => {
      await sizeBtn('M').click();
      await page.getByText('Only 2 left').waitFor();
      const inc = page.getByRole('button', { name: 'Increase quantity' }).first();
      await inc.click();
      await qtyText(2).waitFor();
      if (!(await inc.isDisabled())) throw new Error('can increase past stock');
    });
    await step('add to bag, then the product page refuses more than stock', async () => {
      await page.getByRole('button', { name: 'Add to bag' }).click();
      await page.getByText(/added to your bag/).waitFor();
      await page.keyboard.press('Escape');
      await page.getByText('All 2 available in M are in your bag').waitFor();
      if (!(await page.getByRole('button', { name: 'In your bag' }).isDisabled())) throw new Error('can add beyond stock');
    });

    console.log('Bag');
    await page.goto(`${BASE}/cart`);
    await step('bag line cannot exceed stock or switch to a sold-out size', async () => {
      await qtyText(2).waitFor();
      if (!(await page.getByRole('button', { name: 'Increase quantity' }).first().isDisabled())) throw new Error('bag qty can exceed stock');
      // wait for sizes to load, then: S (sold out) and L (disabled) cannot be chosen; the current size M stays selectable
      const opts = await page.waitForFunction(() => {
        const o = [...document.querySelectorAll('option')].filter((x) => ['S', 'M', 'L'].includes(x.value));
        return o.length === 3 && o.find((x) => x.value === 'S').disabled ? o.map((x) => `${x.value}:${x.disabled}`).join(',') : null;
      }).then((h) => h.jsonValue());
      expectEq(opts, 'S:true,M:false,L:true', 'bag size options');
    });
    await step('stock drops while in the bag: checkout is blocked until fixed', async () => {
      await setStock(V.M, 1);
      await page.reload();
      await page.getByText('Only 1 left').first().waitFor();
      if (!(await page.getByRole('button', { name: 'Proceed to checkout' }).isDisabled())) throw new Error('checkout allowed with too many in bag');
      await page.getByRole('button', { name: 'Decrease quantity' }).first().click();
      await qtyText(1).waitFor();
      await page.waitForFunction(() => ![...document.querySelectorAll('button')].find((b) => b.textContent === 'Proceed to checkout')?.disabled);
    });

    console.log('Sign in and checkout (COD)');
    await step('signing in keeps the bag and saves it to the account', async () => {
      await page.goto(`${BASE}/login?next=/checkout`);
      await page.fill('#li-email', EMAIL);
      await page.fill('#li-pass', PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL(/\/checkout$/);
      const cart = await poll(() => db.collection('carts').doc(uid).get().then((s) => s.data()?.items ?? []), (i) => i.length === 1);
      expectEq(cart.length === 1 && cart[0].variantId === V.M && cart[0].qty === 1, true, 'saved cart');
    });
    await step('an invalid coupon is rejected by the server', async () => {
      await page.fill('#co-coupon', 'NOTACODE');
      await page.locator('#co-coupon').press('Enter');
      await page.getByText('That code is not valid.').waitFor();
      await page.getByRole('button', { name: 'Remove code' }).click();
      await page.getByText('That code is not valid.').waitFor({ state: 'detached' });
    });
    await step('server totals are shown (free shipping over ₹1,999, ₹49 COD fee)', async () => {
      await page.fill('#co-phone', '9876543210');
      await page.fill('#co-addr-name', 'E2E Shopper');
      await page.fill('#co-addr-phone', '9876543210');
      await page.fill('#co-addr-line1', '12 Model Town');
      await page.fill('#co-addr-pincode', '141002');
      await page.fill('#co-addr-city', 'Ludhiana');
      await page.selectOption('#co-addr-state', 'Punjab');
      await page.getByText('Cash on Delivery', { exact: true }).click();
      await page.getByRole('button', { name: 'Place order · ₹2,049' }).waitFor();
    });
    let codOrderId;
    await step('placing a COD order reserves stock and prices from the database', async () => {
      await page.getByRole('button', { name: /^Place order/ }).click();
      await page.waitForURL(/\/order\/[^/]+\/confirmation/);
      await page.getByRole('heading', { name: 'Thank you for your order' }).waitFor();
      codOrderId = page.url().match(/order\/([^/]+)\/confirmation/)[1];
      const o = (await db.collection('orders').doc(codOrderId).get()).data();
      expectEq(o.items[0].unitPrice, PRICE, 'unit price');
      expectEq(o.pricing.total, PRICE + 4900, 'total');
      expectEq(o.paymentStatus, 'cod_pending', 'payment status');
      expectEq(o.status, 'cod_confirmed', 'order status');
      expectEq(await stockOf(V.M), 0, 'stock after order');
    });

    console.log('Prepaid (Razorpay test double)');
    const buyNow = async () => {
      await page.goto(`${BASE}/product/${SLUG}`);
      await sizeBtn('M').click();
      await page.getByText(/In stock|Only 1 left/).waitFor();
      await page.getByRole('button', { name: 'Buy now' }).click();
      await page.waitForURL(/\/checkout$/);
      await page.getByRole('button', { name: 'Pay ₹2,000' }).click();
    };
    await step('the checkout address was saved to the account', async () => {
      const prof = (await db.collection('users').doc(uid).get()).data();
      expectEq(prof?.addresses?.length, 1, 'saved addresses');
      expectEq(prof.addresses[0].pincode, '141002', 'saved PIN code');
    });
    await step('a failed payment never marks the order paid', async () => {
      await setStock(V.M, 1);
      await buyNow();
      await page.getByRole('button', { name: 'Simulate failed payment' }).click();
      await page.waitForURL(/payment=failed/);
      const id = new URL(page.url()).pathname.split('/').pop();
      const o = (await db.collection('orders').doc(id).get()).data();
      if (o.paymentStatus === 'paid') throw new Error('failed payment marked paid');
    });
    await step('a successful payment is confirmed by the server, not the browser', async () => {
      await setStock(V.M, 1);
      await buyNow();
      await page.getByRole('button', { name: 'Simulate successful payment' }).click();
      await page.waitForURL(/\/order\/[^/]+\/confirmation/);
      const id = page.url().match(/order\/([^/]+)\/confirmation/)[1];
      const o = await poll(() => db.collection('orders').doc(id).get().then((s) => s.data()), (d) => d.paymentStatus === 'paid');
      expectEq(o.paymentStatus, 'paid', 'payment status');
      expectEq(o.pricing.total, PRICE, 'prepaid total (no COD fee)');
      if (!o.razorpayPaymentId) throw new Error('no payment id recorded');
    });

    if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
    console.log(`\n${passed} checks passed`);
  } finally {
    await browser.close();
    await teardown(uid);
  }
}

main().then(() => process.exit(0), () => { console.error(`\nE2E failed after ${passed} passing checks`); process.exit(1); });
