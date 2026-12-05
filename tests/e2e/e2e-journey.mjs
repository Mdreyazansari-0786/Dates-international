#!/usr/bin/env node
/**
 * Phase 10 acceptance: the plan's customer test list as one journey on a phone-sized screen (390 × 844).
 * Register → browse a category → filter and sort → search → pick colour and size → bag → valid coupon →
 * COD checkout → confirmation → track the order in the account. Prepaid (Razorpay), returns, wishlist and
 * reviews are covered by `npm run e2e` and `npm run e2e:extras`.
 *
 *   needs: `npm run emulators:fresh`, `npm run seed`, `npm run mocks`, `npm run dev` (port 5173)
 *   run:   npm run e2e:journey        (add --headed to watch)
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
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
initializeApp({ projectId: PROJECT });
const db = getFirestore();
const auth = getAuth();

const stamp = Date.now().toString(36);
const PID = `e2e-journey-${stamp}`;
const NAME = `Journey Hoodie ${stamp}`;
const EMAIL = `journey-${stamp}@dates.test`;
const PASSWORD = 'journey-test-123';
const PRICE = 250000; // ₹2,500
const V = { blackM: `${PID}-black-m`, blackL: `${PID}-black-l`, emeraldM: `${PID}-emerald-m`, emeraldL: `${PID}-emerald-l` };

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
const stockOf = async (id) => (await db.collection('productVariants').doc(id).get()).data().stock;

async function setup() {
  await db.collection('products').doc(PID).set({
    slug: PID, sku: PID.toUpperCase(), name: NAME, description: 'Automated test product. Not for sale.',
    gender: 'men', categoryId: 'men-hoodies', price: PRICE, salePrice: null,
    images: [{ url: '/images/men/men-parka-flat.jpg', alt: 'Test black', colour: 'Black' }, { url: '/images/men/men-parka-flat.jpg', alt: 'Test emerald', colour: 'Emerald' }], videoUrl: null,
    sizes: ['M', 'L'], colours: [{ key: 'black', name: 'Black', hex: '#111111' }, { key: 'emerald', name: 'Emerald', hex: '#0b3d2e' }],
    material: 'Test', specifications: [], care: [], tags: ['men'], featured: false, newArrival: true, bestSeller: false, published: true, isDemo: true,
    ratingAvg: 0, ratingCount: 0, totalStock: 5, soldCount: 0, createdAt: Date.now(), updatedAt: Date.now(),
  });
  // Black comes in M only; Emerald in L only — choosing a colour must change which sizes can be bought.
  const variants = [[V.blackM, 'Black', 'M', 3], [V.blackL, 'Black', 'L', 0], [V.emeraldM, 'Emerald', 'M', 0], [V.emeraldL, 'Emerald', 'L', 2]];
  for (const [id, colour, size, stock] of variants) await db.collection('productVariants').doc(id).set({ productId: PID, sku: id.toUpperCase(), size, colour, stock, active: true, isDemo: true });
}

async function teardown() {
  await db.collection('products').doc(PID).delete().catch(() => {});
  for (const id of Object.values(V)) await db.collection('productVariants').doc(id).delete().catch(() => {});
  const u = await auth.getUserByEmail(EMAIL).catch(() => null);
  if (!u) return;
  await auth.deleteUser(u.uid).catch(() => {});
  for (const c of ['users', 'carts', 'wishlists']) await db.collection(c).doc(u.uid).delete().catch(() => {});
  const orders = await db.collection('orders').where('userId', '==', u.uid).get();
  await Promise.all(orders.docs.map((d) => d.ref.delete()));
  const usage = await db.collection('couponUsage').where('userId', '==', u.uid).get().catch(() => ({ docs: [] }));
  await Promise.all(usage.docs.map((d) => d.ref.delete()));
}

async function main() {
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
  try {
    await setup();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    shotPage = page;
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    console.log('Account');
    await step('register a new account from the phone', async () => {
      await page.goto(`${BASE}/login?mode=register`);
      await page.fill('#rg-name', 'Journey Tester');
      await page.fill('#rg-email', EMAIL);
      await page.fill('#rg-pass', PASSWORD);
      await page.getByRole('button', { name: 'Create account' }).click();
      await page.waitForURL(/\/account$/);
      const u = await auth.getUserByEmail(EMAIL);
      expectEq((await poll(() => db.collection('users').doc(u.uid).get().then((s) => s.data()), (d) => Boolean(d)))?.name, 'Journey Tester', 'profile');
    });
    await step('sign out, then sign in again', async () => {
      await page.getByRole('navigation', { name: 'Account' }).getByRole('button', { name: 'Sign out' }).click();
      await page.waitForURL(/\/login/);
      await page.goto(`${BASE}/login?next=/account`);
      await page.fill('#li-email', EMAIL);
      await page.fill('#li-pass', PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL((u) => u.pathname === '/account');
      await page.getByRole('heading', { name: /Hello, Journey/ }).waitFor();
    });

    console.log('Browse and search');
    await step('browse: Men → Hoodies lists the new piece', async () => {
      await page.goto(`${BASE}/shop/men`);
      await page.getByRole('navigation', { name: 'Men categories' }).getByRole('link', { name: 'Hoodies', exact: true }).click();
      await page.waitForURL(/\/shop\/men\/hoodies$/);
      await page.getByRole('link', { name: NAME }).first().waitFor();
    });
    await step('filter: Emerald keeps it, "On sale" hides it, clearing brings it back', async () => {
      await page.getByRole('button', { name: /^Filter/ }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: /Emerald/ }).click();
      await dialog.getByRole('button', { name: /^Show \d+ products$/ }).click();
      await page.waitForURL(/colour=Emerald/);
      await page.getByRole('link', { name: NAME }).first().waitFor();
      await page.getByRole('button', { name: /^Filter/ }).click();
      await page.getByRole('dialog').getByText('On sale', { exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: /^Show \d+ products$/ }).click();
      await page.getByRole('link', { name: NAME }).first().waitFor({ state: 'detached' });
      await page.getByRole('button', { name: /^Filter/ }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Clear all filters' }).click();
      await page.getByRole('dialog').getByRole('button', { name: /^Show \d+ products$/ }).click();
      await page.getByRole('link', { name: NAME }).first().waitFor();
    });
    await step('sort: price low to high orders the listing by the price shown', async () => {
      await page.goto(`${BASE}/shop/men`);
      await page.getByLabel('Sort').selectOption('price-asc');
      await page.waitForURL(/sort=price-asc/);
      await page.locator('main article h3 a').first().waitFor();
      // The address changes before the re-sorted list is drawn, so wait (up to 10 s) for the order to settle.
      const snap = await db.collection('products').where('gender', '==', 'men').where('published', '==', true).get();
      const effective = (d) => (d.salePrice != null && d.salePrice > 0 && d.salePrice < d.price ? d.salePrice : d.price);
      const dbPrice = Object.fromEntries(snap.docs.map((d) => [d.data().name, effective(d.data())]));
      const rupees = (t) => Math.round(Number(t.replace(/[^\d.]/g, '')) * 100);
      let shown = [];
      for (let t = 0; t < 40; t++) {
        shown = await page.locator('main article').evaluateAll((els) => els.map((el) => ({
          name: el.querySelector('h3 a')?.firstChild?.textContent ?? '',
          price: el.querySelector('h3 + div > span')?.textContent ?? '',
        })));
        const prices = shown.map((c) => rupees(c.price));
        if (prices.length >= 3 && prices.every((v, i) => i === 0 || v >= prices[i - 1])) break;
        await page.waitForTimeout(250);
      }
      const prices = shown.map((c) => rupees(c.price));
      if (prices.length < 3) throw new Error(`only ${prices.length} products shown`);
      for (let i = 1; i < prices.length; i++) if (prices[i] < prices[i - 1]) throw new Error(`not sorted at ${i}: ${shown[i - 1].name} ${prices[i - 1]} then ${shown[i].name} ${prices[i]}`);
      // ...and the prices shown are the database prices
      const mine = shown.find((c) => c.name === NAME);
      if (!mine) throw new Error('the journey product is not in the sorted list');
      expectEq(rupees(mine.price), dbPrice[NAME], 'price shown for the journey product');
    });
    await step('search from the header finds the piece by name', async () => {
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await page.fill('#site-search', `journey hoodie ${stamp}`);
      await page.locator('#site-search').press('Enter');
      await page.waitForURL(/\/search\?q=/);
      await page.getByRole('link', { name: NAME }).first().click();
      await page.waitForURL(new RegExp(`/product/${PID}$`));
    });

    console.log('Product, bag and checkout');
    await step('colour and size: each colour offers only the sizes in stock for it', async () => {
      await page.getByRole('heading', { name: NAME }).waitFor();
      await page.getByRole('button', { name: 'Black', exact: true }).click();
      await page.getByRole('button', { name: /^M( — only \d+ left)?$/ }).waitFor();
      await page.getByRole('button', { name: 'L — sold out' }).waitFor();
      await page.getByRole('button', { name: 'Emerald', exact: true }).click();
      await page.getByRole('button', { name: 'M — sold out' }).waitFor();
      await page.getByRole('button', { name: /^L( — only 2 left)?$/ }).click();
      await page.getByRole('button', { name: 'Add to bag' }).click();
      const cart = await poll(async () => { const u = await auth.getUserByEmail(EMAIL); return (await db.collection('carts').doc(u.uid).get()).data()?.items ?? []; }, (i) => i.length === 1);
      expectEq(cart[0]?.variantId, V.emeraldL, 'variant in bag');
    });
    await step('bag shows the chosen colour and size, then goes to checkout', async () => {
      await page.goto(`${BASE}/cart`);
      await page.getByRole('link', { name: NAME }).first().waitFor();
      const picked = await page.locator('main select').evaluateAll((ss) => ss.map((x) => x.value));
      if (!picked.includes('Emerald') || !picked.includes('L')) throw new Error(`bag line shows ${picked.join(', ')}`);
      await page.getByRole('button', { name: 'Proceed to checkout' }).click();
      await page.waitForURL(/\/checkout$/);
    });
    await step('a valid first-order coupon (WELCOME10) takes 10% off, worked out by the server', async () => {
      await page.fill('#co-coupon', 'welcome10');
      await page.locator('#co-coupon').press('Enter');
      await page.getByText('✓ WELCOME10 applied').waitFor();
      await page.getByText('−₹250').first().waitFor();
    });
    let orderId;
    await step('COD checkout: places the order with the discount and the ₹49 COD fee', async () => {
      await page.fill('#co-phone', '9876543210');
      await page.fill('#co-addr-name', 'Journey Tester');
      await page.fill('#co-addr-phone', '9876543210');
      await page.fill('#co-addr-line1', '7 Sarabha Nagar');
      await page.fill('#co-addr-pincode', '141001');
      await page.fill('#co-addr-city', 'Ludhiana');
      await page.selectOption('#co-addr-state', 'Punjab');
      await page.getByText('Cash on Delivery', { exact: true }).click();
      await page.getByRole('button', { name: 'Place order · ₹2,299' }).click();
      await page.waitForURL(/\/order\/[^/]+\/confirmation/);
      orderId = page.url().match(/order\/([^/]+)\/confirmation/)[1];
      const o = (await db.collection('orders').doc(orderId).get()).data();
      expectEq(o.pricing.discount, 25000, 'discount');
      expectEq(o.pricing.total, PRICE - 25000 + 4900, 'total');
      expectEq(o.coupon?.code, 'WELCOME10', 'coupon');
      expectEq(o.status, 'cod_confirmed', 'status');
      expectEq(await stockOf(V.emeraldL), 1, 'stock reserved');
    });
    await step('confirmation page shows the order number, the discount and the total', async () => {
      await page.getByRole('heading', { name: 'Thank you for your order' }).waitFor();
      const o = (await db.collection('orders').doc(orderId).get()).data();
      await page.getByText(o.orderNumber).first().waitFor();
      await page.getByText('Discount (WELCOME10)').waitFor();
      await page.getByText('₹2,299').first().waitFor();
    });
    await step('track: the order appears under Account → Orders with its progress', async () => {
      await page.goto(`${BASE}/account/orders`);
      const o = (await db.collection('orders').doc(orderId).get()).data();
      await page.getByRole('link', { name: new RegExp(o.orderNumber) }).first().click();
      await page.waitForURL(new RegExp(`/account/orders/${orderId}$`));
      await page.getByText('Progress', { exact: true }).waitFor();
      await page.getByText('COD confirmed').first().waitFor();
    });
    await step('the first-order coupon cannot be used twice', async () => {
      await page.goto(`${BASE}/product/${PID}`);
      await page.getByRole('button', { name: 'Black', exact: true }).click();
      await page.getByRole('button', { name: /^M( — only \d+ left)?$/ }).click();
      await page.getByRole('button', { name: 'Add to bag' }).click();
      const uid = (await auth.getUserByEmail(EMAIL)).uid;
      await poll(async () => (await db.collection('carts').doc(uid).get()).data()?.items ?? [], (i) => i.some((x) => x.variantId === V.blackM));
      await page.goto(`${BASE}/checkout`);
      await page.fill('#co-coupon', 'WELCOME10');
      await page.locator('#co-coupon').press('Enter');
      await page.getByText(/first order|already used/i).first().waitFor();
    });
    expectEq(errors.length, 0, `uncaught page errors (${errors.join(' | ')})`);
    await ctx.close();
    console.log(`\n${passed} checks passed`);
  } finally {
    await browser.close();
    await teardown();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
