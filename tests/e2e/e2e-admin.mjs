#!/usr/bin/env node
/**
 * End-to-end admin panel (Phase 8) in a real browser. Every "Admin must be able to" item from the plan:
 * add/edit a product, upload a real photo, colours/sizes/variants, update stock, view new orders, change status,
 * generate a shipment, view payment status, process a return and refunds, manage the homepage banner — plus the
 * Payments, Shipping and Media pages and resolving a flagged order.
 *
 *   needs: `npm run emulators:fresh`, `npm run seed`, `npm run mocks`, `npm run dev` (port 5173)
 *   run:   npm run e2e:admin        (add --headed to watch)
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';
const PROJECT = 'demo-dates';
const BUCKET = `${PROJECT}.appspot.com`;
const FN = `http://127.0.0.1:5001/${PROJECT}/asia-south1`;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
initializeApp({ projectId: PROJECT, storageBucket: BUCKET });
const db = getFirestore();
const auth = getAuth();
const bucket = getStorage().bucket(BUCKET);

const PHOTO = fileURLToPath(new URL('../../frontend/public/images/women/women-belted-coat-model.jpg', import.meta.url));
const POSTER = fileURLToPath(new URL('../../frontend/public/images/women/women-belted-coat-flat.jpg', import.meta.url));
const stamp = Date.now().toString(36);
const NAME = `E2E Admin Coat ${stamp}`;
const SKU = `E2EADM${stamp}`.toUpperCase();
const EMAIL = `admin-e2e-${stamp}@dates.test`;
const PASSWORD = 'admin-e2e-123';
const ORPHAN = `content/e2e-orphan-${stamp}.jpg`;
const ADDRESS = { name: 'Riya Kapoor', phone: '9876543210', line1: '21 Marine Drive', line2: '', landmark: '', city: 'Mumbai', state: 'Maharashtra', pincode: '400001', country: 'IN' };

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
const getDoc = (path) => db.doc(path).get().then((d) => d.data());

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
const mock = (port, path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

const created = { productId: null, variants: [], orders: [], uid: null, settings: null, invoiceConfig: undefined };

// A made-up GSTIN in a valid format for these tests (check digit computed), never the store's real one.
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const gstinFor = (first14) => {
  let sum = 0;
  for (let i = 0; i < 14; i++) { const p = B36.indexOf(first14[i]) * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + (p % 36); }
  return first14 + B36[(36 - (sum % 36)) % 36];
};
const TEST_GSTIN = gstinFor('03ABCDE1234F1Z');

async function teardown() {
  if (created.settings) await db.doc('settings/site').set(created.settings).catch(() => {});
  if (created.invoiceConfig !== undefined) {
    if (created.invoiceConfig) await db.doc('adminConfig/invoice').set(created.invoiceConfig).catch(() => {});
    else await db.doc('adminConfig/invoice').delete().catch(() => {});
  }
  if (created.productId) {
    await db.collection('products').doc(created.productId).delete().catch(() => {});
    await bucket.deleteFiles({ prefix: `products/${created.productId}/` }).catch(() => {});
  }
  for (const v of created.variants) await db.collection('productVariants').doc(v).delete().catch(() => {});
  for (const id of created.orders) for (const c of ['orders', 'shipments']) await db.collection(c).doc(id).delete().catch(() => {});
  for (const c of ['returns', 'refunds', 'payments', 'paymentAttempts', 'notifications'])
    for (const id of created.orders) for (const d of (await db.collection(c).where('orderId', '==', id).get()).docs) await d.ref.delete().catch(() => {});
  if (created.uid) {
    await auth.deleteUser(created.uid).catch(() => {});
    for (const c of ['users', 'carts']) await db.collection(c).doc(created.uid).delete().catch(() => {});
  }
  await bucket.file(ORPHAN).delete().catch(() => {});
  // the campaign photo uploaded in Settings (kept on replace, so it is removed here)
  const cp = created.campaignPhoto?.match(/\/o\/([^?]+)/)?.[1];
  if (cp) await bucket.file(decodeURIComponent(cp)).delete().catch(() => {});
  if (created.category?.data) await db.doc(`categories/${created.category.id}`).set(created.category.data).catch(() => {});
  if (created.coupon) await db.doc(`coupons/${created.coupon}`).delete().catch(() => {});
  if (created.productId && created.uid) await db.doc(`reviews/${created.productId}_${created.uid}`).delete().catch(() => {});
  // the seeded product marked as real goes back to demo data, as seeded
  if (created.demo) {
    await db.doc(`products/${created.demo.id}`).set(created.demo.data).catch(() => {});
    for (const v of (await db.collection('productVariants').where('productId', '==', created.demo.id).get()).docs) await v.ref.update({ isDemo: true }).catch(() => {});
    for (const c of created.demo.categories) if (c.data) await db.doc(`categories/${c.id}`).set(c.data).catch(() => {});
  }
}

async function main() {
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
  try {
    created.settings = (await db.doc('settings/site').get()).data() ?? null;
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    shotPage = page;
    // confirm() and prompt() dialogs: accept, answering prompts with a note.
    page.on('dialog', (d) => void d.accept(d.type() === 'prompt' ? 'Called the customer, address confirmed' : undefined));
    const toast = (re) => page.getByText(re).first().waitFor();

    await page.goto(`${BASE}/login?next=/admin/products`);
    await page.fill('#li-email', 'owner@dates.test');
    await page.fill('#li-pass', 'dates-owner-123');
    await page.getByRole('button', { name: /sign in/i }).first().click();
    await page.waitForURL(/\/admin\/products$/);

    console.log('Products, photos, variants, stock');
    await step('add a product with colours and sizes', async () => {
      await page.getByRole('button', { name: 'Add product' }).click();
      await page.waitForURL(/\/admin\/products\/new$/);
      await page.getByLabel('Name', { exact: true }).fill(NAME);
      await page.getByLabel('SKU (style code)').fill(SKU);
      await page.getByLabel('Gender').selectOption('women');
      await page.getByLabel('Category').selectOption({ index: 1 });
      await page.getByLabel('Material').fill('Wool blend');
      await page.getByLabel('Regular price (₹)').fill('4999');
      await page.getByLabel('Description', { exact: true }).fill('Automated admin test product. Not for sale.');
      for (const c of ['Emerald', 'Black']) { await page.getByPlaceholder('Colour name').fill(c); await page.getByPlaceholder('Colour name').locator('..').getByRole('button', { name: 'Add' }).click(); }
      for (const s of ['S', 'M']) { await page.getByPlaceholder('Size', { exact: true }).fill(s); await page.getByPlaceholder('Size', { exact: true }).locator('..').getByRole('button', { name: 'Add' }).click(); }
      await page.getByLabel('Published (visible in store)').check();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await page.waitForURL(/\/admin\/products\/(?!new)[^/]+$/);
      created.productId = page.url().split('/').pop();
      const p = await poll(() => getDoc(`products/${created.productId}`), (d) => Boolean(d));
      expectEq(p.price, 499900, 'price in paise');
      expectEq(p.colours.map((c) => c.name).join(','), 'Emerald,Black', 'colours');
      expectEq(p.sizes.join(','), 'S,M', 'sizes');
    });

    await step('create the size/colour variants', async () => {
      await page.getByText('4 colour/size combinations have no variant yet.').waitFor();
      await page.getByRole('button', { name: 'Create variants' }).click();
      await toast('4 variant(s) created with 0 stock');
      const vs = await db.collection('productVariants').where('productId', '==', created.productId).get();
      created.variants = vs.docs.map((d) => d.id);
      expectEq(vs.size, 4, 'variants');
    });

    const emeraldM = () => created.variants.find((v) => v.includes('EMERAL') && v.endsWith('-M'));
    await step('update stock from the product page (audited)', async () => {
      await page.getByLabel(`Stock for ${emeraldM()}`).fill('5');
      await page.getByLabel(`Stock for ${emeraldM()}`).locator('..').getByRole('button', { name: 'Set' }).click();
      await poll(() => getDoc(`productVariants/${emeraldM()}`), (v) => v.stock === 5);
      expectEq((await getDoc(`productVariants/${emeraldM()}`)).stock, 5, 'stock');
      expectEq((await getDoc(`products/${created.productId}`)).totalStock, 5, 'product total stock');
    });

    await step('upload a real product photo, tag its colour and alt text', async () => {
      await page.locator('input[type=file][accept^="image/"]').setInputFiles(PHOTO);
      await toast(/1 image\(s\) uploaded/);
      await page.getByLabel('Alt text').first().fill('Emerald wool coat, front');
      await page.getByLabel('Colour', { exact: true }).first().selectOption('Emerald');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await toast(/Product saved/);
      const p = await poll(() => getDoc(`products/${created.productId}`), (d) => d.images?.length === 1);
      if (!p.images[0].url.includes(`/o/products%2F${created.productId}%2F`)) throw new Error(`photo url ${p.images[0].url}`);
      expectEq(p.images[0].colour, 'Emerald', 'photo colour');
    });

    await step('edit the product (sale price) and see it on the storefront with the photo', async () => {
      await page.getByLabel('Sale price (₹, optional)').fill('3999');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await toast(/Product saved/);
      const p = await poll(() => getDoc(`products/${created.productId}`), (d) => d.salePrice === 399900);
      const shop = await context.newPage();
      await shop.goto(`${BASE}/product/${p.slug}`);
      await shop.getByRole('heading', { name: NAME }).waitFor();
      await shop.getByText('₹3,999').first().waitFor();
      await shop.locator(`img[src*="products%2F${created.productId}"]`).first().waitFor({ state: 'attached' });
      await shop.close();
    });

    await step('a demo product is marked as real: its "Demo listing" note goes, and the demo clean-up keeps it, its sizes and its category', async () => {
      const demo = (await db.collection('products').where('isDemo', '==', true).where('published', '==', true).limit(1).get()).docs[0];
      if (!demo) throw new Error('no published demo product (run npm run seed)');
      const d = demo.data();
      const cats = [...new Set([d.categoryId, d.gender])];
      created.demo = { id: demo.id, data: d, categories: await Promise.all(cats.map(async (id) => ({ id, data: await getDoc(`categories/${id}`) }))) };
      const shop = await context.newPage();
      await shop.goto(`${BASE}/product/${d.slug}`);
      await shop.getByRole('note').filter({ hasText: 'Demo listing.' }).waitFor();
      await page.goto(`${BASE}/admin/products/${demo.id}`);
      const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Demo product' }) }).last();
      await panel.getByText(/placeholder/).waitFor();
      await panel.getByRole('button', { name: 'Mark as a real product' }).click();
      await toast(/is now a real product/);
      await panel.waitFor({ state: 'detached' });
      expectEq((await getDoc(`products/${demo.id}`)).isDemo, false, 'product isDemo');
      const vs = (await db.collection('productVariants').where('productId', '==', demo.id).get()).docs;
      if (!vs.length || vs.some((v) => v.data().isDemo !== false)) throw new Error('its variants are still marked demo');
      for (const c of cats) expectEq((await getDoc(`categories/${c}`)).isDemo, false, `category ${c} isDemo`);
      // a later Save must not bring the demo flag back
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await toast(/Product saved/);
      expectEq((await getDoc(`products/${demo.id}`)).isDemo, false, 'product isDemo after Save');
      await shop.reload();
      await shop.getByRole('heading', { name: d.name }).waitFor();
      expectEq(await shop.getByText('Demo listing.').count(), 0, 'demo notes on the product page');
      await shop.close();
    });

    await step('adjust stock from Inventory with a reason, and see the history', async () => {
      await page.goto(`${BASE}/admin/inventory`);
      await page.getByLabel('Search inventory').fill(emeraldM());
      await page.getByRole('row', { name: new RegExp(emeraldM()) }).getByRole('button', { name: 'Adjust' }).click();
      await page.getByLabel('Quantity').fill('2');
      await page.getByLabel('Reason').fill('New stock received');
      await page.getByRole('button', { name: 'Save adjustment' }).click();
      await poll(() => getDoc(`productVariants/${emeraldM()}`), (v) => v.stock === 7);
      expectEq((await getDoc(`productVariants/${emeraldM()}`)).stock, 7, 'stock after +2');
      const log = await db.collection('inventoryMovements').where('variantId', '==', emeraldM()).get();
      if (log.size < 2) throw new Error(`inventory log entries: ${log.size}`);
    });

    // A customer places orders: one COD, one prepaid (Razorpay test double).
    const user = await auth.createUser({ email: EMAIL, password: PASSWORD, displayName: 'E2E Admin Buyer', emailVerified: true });
    created.uid = user.uid;
    const token = await signInToken(EMAIL, PASSWORD);
    await callFn('ensureProfile', { name: 'E2E Admin Buyer' }, token);
    const place = (paymentMethod, i) => callFn('createOrder', {
      items: [{ productId: created.productId, variantId: emeraldM(), qty: 1 }], address: ADDRESS, email: EMAIL, phone: '9876543210',
      shippingMethod: 'standard', paymentMethod, idempotencyKey: `e2e-admin-${stamp}-${i}`,
    }, token);
    const cod = await place('cod', 1);
    const pre = await place('razorpay', 2);
    created.orders.push(cod.orderId, pre.orderId);
    const failed = await mock(7071, '/simulate/pay', { order_id: pre.razorpay.orderId, outcome: 'failure', method: 'card' });
    const paid = await mock(7071, '/simulate/pay', { order_id: pre.razorpay.orderId, method: 'upi' });
    await poll(() => getDoc(`orders/${pre.orderId}`), (o) => o.paymentStatus === 'paid');

    console.log('Orders, shipping, payments');
    await step('view new orders in the list', async () => {
      await page.goto(`${BASE}/admin/orders`);
      await page.getByRole('link', { name: cod.orderNumber }).waitFor();
      await page.getByRole('link', { name: pre.orderNumber }).waitFor();
    });

    await step('Shipping page lists both orders as ready to ship', async () => {
      await page.goto(`${BASE}/admin/shipping`);
      await page.getByRole('link', { name: cod.orderNumber }).waitFor();
      await page.getByRole('link', { name: pre.orderNumber }).waitFor();
    });

    await step('change the order processing status', async () => {
      await page.goto(`${BASE}/admin/orders/${cod.orderId}`);
      await page.getByLabel('New status').selectOption('processing');
      await page.getByLabel('Note (optional)').fill('Packing today');
      await page.getByRole('button', { name: 'Update', exact: true }).click();
      await toast('Status set to Processing');
      expectEq((await poll(() => getDoc(`orders/${cod.orderId}`), (o) => o.status === 'processing')).status, 'processing', 'status');
    });

    let awb = '';
    await step('generate the shipment and AWB; it moves to Awaiting pickup', async () => {
      await page.getByRole('button', { name: 'See couriers & rates' }).click();
      await page.getByRole('radio').first().check();
      await page.getByRole('button', { name: 'Create shipment & AWB' }).click();
      await page.getByText(/AWB MOCKAWB\d+/).first().waitFor();
      awb = (await poll(() => getDoc(`shipments/${cod.orderId}`), (s) => Boolean(s?.awb))).awb;
      await page.goto(`${BASE}/admin/shipping?f=pickup`);
      await page.getByRole('row', { name: new RegExp(cod.orderNumber) }).getByText(awb).waitFor();
    });

    await step('courier tracking shows on the Shipping page (in transit)', async () => {
      expectEq((await mock(7072, '/simulate/track', { awb, status: 'IN TRANSIT' })).webhookStatus, 200, 'webhook');
      await page.goto(`${BASE}/admin/shipping?f=transit`);
      await page.getByRole('row', { name: new RegExp(cod.orderNumber) }).getByText('IN TRANSIT').waitFor();
    });

    await step('Payments page shows the verified payment and the failed attempt for the order', async () => {
      await page.goto(`${BASE}/admin/payments`);
      const row = page.getByRole('row', { name: new RegExp(paid.razorpay_payment_id) });
      await row.getByRole('link', { name: pre.orderNumber }).waitFor();
      await row.getByText('upi').waitFor();
      await page.getByRole('tab', { name: 'Failed attempts' }).click();
      await page.getByRole('row', { name: new RegExp(failed.payment_id) }).getByRole('link', { name: pre.orderNumber }).waitFor();
    });

    await step('view payment status on the order and refund part of it via Razorpay', async () => {
      await page.goto(`${BASE}/admin/orders/${pre.orderId}`);
      await page.getByText(new RegExp(`Payment ${paid.razorpay_payment_id}`)).waitFor();
      await page.getByLabel(/Refund amount \(₹\)/).fill('500');
      await page.getByLabel('Note', { exact: true }).fill('Goodwill');
      await page.getByRole('button', { name: 'Refund via Razorpay' }).click();
      await toast('Refund recorded');
      const refunds = await poll(() => db.collection('refunds').where('orderId', '==', pre.orderId).get(), (s) => s.size === 1);
      expectEq(refunds.docs[0].data().amount, 50000, 'refund paise');
      await page.goto(`${BASE}/admin/payments?tab=refunds`);
      await page.getByRole('row', { name: new RegExp(pre.orderNumber) }).first().waitFor();
    });

    await step('resolve a flagged order with a note', async () => {
      await db.doc(`orders/${pre.orderId}`).update({ needsAttention: 'Customer phone unreachable — confirm the address.' });
      await page.goto(`${BASE}/admin/orders/${pre.orderId}`);
      await page.getByText('Customer phone unreachable').waitFor();
      await page.getByRole('button', { name: 'Mark resolved' }).click();
      await toast('Marked as resolved');
      const o = await poll(() => getDoc(`orders/${pre.orderId}`), (d) => !d.needsAttention);
      expectEq(o.attentionLog?.[0]?.resolution, 'Called the customer, address confirmed', 'resolution');
      await page.getByText('Resolved issues').click();
      await page.getByText(/Called the customer, address confirmed/).waitFor();
    });

    console.log('Invoices');
    await step('before the business details are confirmed: a draft lists what is missing, and no invoice is issued', async () => {
      created.invoiceConfig = (await getDoc('adminConfig/invoice')) ?? null;
      await db.doc('adminConfig/invoice').delete();
      await page.goto(`${BASE}/account/orders/${pre.orderId}/invoice`);
      await page.getByText('Not issued yet: these details are missing or unconfirmed').waitFor();
      await page.getByText(/Legal name · Registered address/).waitFor();
      if ((await getDoc(`orders/${pre.orderId}`)).invoice) throw new Error('an invoice was issued without business details');
    });

    await step('pasting the GST certificate text fills the form; nothing is saved until Save', async () => {
      await page.goto(`${BASE}/admin/settings`);
      const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Invoice & business details' }) }).last();
      await panel.getByText('Tax invoices are not being issued yet').waitFor();
      await panel.getByLabel('Paste details').fill([
        `Registration Number :${TEST_GSTIN}`, '1. Legal Name Test Proprietor', '2. Trade Name, if any Test Traders',
        '3. Constitution of Business Proprietorship', '4. Address of Principal Place of', 'Business', '1 Test Street, Model Town,',
        'Ludhiana, Punjab, 141001', '5. Date of Liability',
      ].join('\n'));
      await panel.getByRole('button', { name: 'Fill the form' }).click();
      await page.getByText(/^Filled legal name, .*GSTIN and \d+ HSN codes?\. Check them, tick the confirmation, then save\.$/).first().waitFor();
      expectEq(await panel.getByLabel('Legal name (as on the GST certificate)').inputValue(), 'Test Proprietor', 'pasted legal name');
      expectEq(await panel.getByLabel('Trade name (optional)').inputValue(), 'Test Traders', 'pasted trade name');
      expectEq(await panel.getByLabel('Registered address (principal place of business)').inputValue(), '1 Test Street, Model Town,\nLudhiana, Punjab, 141001', 'pasted address');
      expectEq(await panel.getByLabel(/^State/).inputValue(), 'Punjab', 'state from the GSTIN');
      expectEq(await panel.getByLabel('PAN', { exact: true }).inputValue(), 'ABCDE1234F', 'PAN from the GSTIN');
      expectEq(await panel.getByLabel(/^GSTIN/).inputValue(), TEST_GSTIN, 'pasted GSTIN');
      expectEq(await panel.getByLabel('HSN: Men · Jackets').inputValue(), '6201', 'suggested HSN filled with the paste');
      if (await panel.getByLabel(/I have checked these details/).isChecked()) throw new Error('confirmation ticked by the paste');
      await page.reload();
      await panel.getByText('Tax invoices are not being issued yet').waitFor();
      expectEq(await panel.getByLabel('Legal name (as on the GST certificate)').inputValue(), '', 'nothing saved by the paste');
      if (await getDoc('adminConfig/invoice')) throw new Error('the paste saved the settings');
    });

    await step('the owner enters the business details; a mistyped GSTIN is caught', async () => {
      await page.goto(`${BASE}/admin/settings`);
      const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Invoice & business details' }) }).last();
      await panel.getByText('Tax invoices are not being issued yet').waitFor();
      await panel.getByLabel('Legal name (as on the GST certificate)').fill('Test Proprietor');
      await panel.getByLabel('Trade name (optional)').fill('Test Traders');
      await panel.getByLabel('Registered address (principal place of business)').fill('1 Test Street\nLudhiana, Punjab 141001');
      await panel.getByLabel(/^State/).selectOption('Punjab');
      await panel.getByLabel('PAN', { exact: true }).fill('ABCDE1234F');
      await panel.getByLabel(/^GSTIN/).fill(TEST_GSTIN.slice(0, 14) + (TEST_GSTIN[14] === 'A' ? 'B' : 'A'));
      await panel.getByText('This GSTIN is not valid: check each character.').waitFor();
      await panel.getByLabel(/^GSTIN/).fill(TEST_GSTIN);
      await panel.getByLabel('Authorised signatory (optional)').fill('Proprietor');
      await panel.getByLabel('Default HSN code').fill('6201');
      await panel.getByRole('button', { name: 'Fill suggested HSN codes' }).click();
      await page.getByText(/^Filled \d+ HSN codes?\. Check them, then save\.$/).first().waitFor();
      expectEq(await panel.getByLabel('HSN: Men · Jackets').inputValue(), '6201', "men's jackets HSN");
      expectEq(await panel.getByLabel('HSN: Women · Coats').inputValue(), '6202', "women's coats HSN");
      expectEq(await panel.getByLabel('HSN: Kids · Hoodies').inputValue(), '6110', "kids' hoodies HSN");
      await panel.getByLabel(/I have checked these details/).check();
      await panel.getByRole('button', { name: 'Save invoice details' }).click();
      await toast('Saved. New invoices use these details.');
      await panel.getByText('Tax invoices are being issued with these details.').waitFor();
      const cfg = await getDoc('adminConfig/invoice');
      expectEq(cfg.stateCode, '03', 'state code');
      expectEq(cfg.confirmed, true, 'confirmed');
      expectEq(cfg.hsnByCategory['men-jackets'], '6201', 'saved HSN for men-jackets');
    });

    await step('the tax invoice: numbered, seller and buyer details, IGST for another state, totals match the order, prints to PDF', async () => {
      await page.goto(`${BASE}/account/orders/${pre.orderId}/invoice`);
      await page.getByRole('heading', { name: 'Tax Invoice' }).waitFor();
      const o = await poll(() => getDoc(`orders/${pre.orderId}`), (d) => Boolean(d.invoice));
      if (!/^DI\/\d\d-\d\d\/\d{5}$/.test(o.invoice.number)) throw new Error(`invoice number ${o.invoice.number}`);
      expectEq(o.invoice.totals.total, o.pricing.total, 'invoice total');
      expectEq(o.invoice.interState, true, 'Maharashtra is inter-state');
      const inv = page.locator('article.invoice');
      const cat = (await getDoc(`products/${created.productId}`)).categoryId;
      const hsn = (await getDoc('adminConfig/invoice')).hsnByCategory[cat];
      if (!/^\d{4}$/.test(hsn ?? '')) throw new Error(`no HSN saved for ${cat}`);
      expectEq(o.invoice.lines[0].hsn, hsn, 'line HSN from its category');
      for (const t of [o.invoice.number, 'Test Proprietor', 'Test Traders', TEST_GSTIN, 'ABCDE1234F', 'Riya Kapoor', 'Maharashtra (27)', hsn, 'IGST', 'HSN-wise tax summary', 'Original for recipient', 'Authorised signatory', 'Proprietor'])
        await inv.getByText(t).filter({ visible: true }).first().waitFor();
      await inv.getByText(/^Rupees .* Only$/).waitFor();
      const total = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: o.pricing.total % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(o.pricing.total / 100);
      await inv.getByText(total).filter({ visible: true }).first().waitFor();
      await page.emulateMedia({ media: 'print' });
      for (const b of ['Print', 'Download PDF']) if (await page.getByRole('button', { name: b, exact: true }).isVisible()) throw new Error(`${b} button shows on paper`);
      const pdf = await page.pdf({ format: 'A4', printBackground: true });
      if (pdf.length < 20000) throw new Error(`PDF only ${pdf.length} bytes`);
      await page.emulateMedia({ media: 'screen' });
      // opening it again shows the same invoice (issued once)
      await page.reload();
      await page.getByText(o.invoice.number).filter({ visible: true }).first().waitFor();
      expectEq((await getDoc(`orders/${pre.orderId}`)).invoice.number, o.invoice.number, 'number unchanged');
    });

    await step('the customer gets their own invoice, next in the series', async () => {
      const cctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const cp = await cctx.newPage();
      cp.setDefaultTimeout(20000);
      await cp.goto(`${BASE}/login?next=/account/orders/${cod.orderId}/invoice`);
      await cp.fill('#li-email', EMAIL);
      await cp.fill('#li-pass', PASSWORD);
      await cp.getByRole('button', { name: /sign in/i }).first().click();
      await cp.getByRole('heading', { name: 'Tax Invoice' }).waitFor();
      const a = (await getDoc(`orders/${pre.orderId}`)).invoice.number;
      const b = (await poll(() => getDoc(`orders/${cod.orderId}`), (d) => Boolean(d.invoice))).invoice.number;
      expectEq(Number(b.split('/')[2]), Number(a.split('/')[2]) + 1, 'next invoice number');
      await cp.getByText(b).first().waitFor();
      const overflow = await cp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) throw new Error(`invoice scrolls sideways on a phone by ${overflow}px`);
      await cctx.close();
    });

    await step('the invoice downloads as a PDF; the admin emails it (PDF attached) and has a ready WhatsApp message', async () => {
      const o = await getDoc(`orders/${pre.orderId}`);
      const number = o.invoice.number;
      const fileName = `DATES-invoice-${number.replace(/\//g, '-')}.pdf`;
      await page.goto(`${BASE}/account/orders/${pre.orderId}/invoice`);
      await page.getByText(number).filter({ visible: true }).first().waitFor();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
      expectEq(dl.suggestedFilename(), fileName, 'PDF file name');
      const bytes = readFileSync(await dl.path());
      expectEq(bytes.subarray(0, 5).toString(), '%PDF-', 'PDF header');
      if (bytes.length < 20000) throw new Error(`PDF only ${bytes.length} bytes`);

      await page.goto(`${BASE}/admin/orders/${pre.orderId}`);
      const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Tax invoice' }) }).last();
      await panel.getByText(number).waitFor();
      const wa = await panel.getByRole('link', { name: 'WhatsApp' }).getAttribute('href');
      const waUrl = new URL(wa);
      expectEq(`${waUrl.origin}${waUrl.pathname}`, `https://wa.me/91${o.phone.replace(/\D/g, '').slice(-10)}`, 'WhatsApp number');
      for (const t of [number, o.orderNumber, `/account/orders/${pre.orderId}/invoice`]) if (!waUrl.searchParams.get('text').includes(t)) throw new Error(`WhatsApp message lacks ${t}`);
      await panel.getByRole('button', { name: 'Email invoice' }).click(); // confirm() is accepted
      // The emulator records email without sending it (EMAIL_PROVIDER=log): the admin is told so, never that it was sent.
      await toast(/^Not sent: email sending is switched off on the backend \(EMAIL_PROVIDER=log\)/);
      await panel.getByRole('list', { name: 'Invoice emails' }).getByText(new RegExp(`^Not sent · ${o.email.replace(/[.+]/g, '\\$&')}`)).waitFor();
      const mail = await getDoc(`notifications/invoice_${pre.orderId}`);
      expectEq(mail.template, 'invoice', 'notification template');
      expectEq(mail.to, o.email, 'sent to the order email');
      expectEq(JSON.stringify(mail.attachments), JSON.stringify([fileName]), 'PDF attached');
      expectEq(mail.status, 'skipped', 'not claimed as sent');
      const [dl2] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Download PDF' }).click()]);
      expectEq(dl2.suggestedFilename(), fileName, 'admin PDF file name');
    });

    console.log('Returns');
    await step('process a return: approve, receive (restock), record the COD refund', async () => {
      expectEq((await mock(7072, '/simulate/track', { awb, status: 'DELIVERED' })).webhookStatus, 200, 'delivered webhook');
      await poll(() => getDoc(`orders/${cod.orderId}`), (o) => o.status === 'delivered');
      const before = (await getDoc(`productVariants/${emeraldM()}`)).stock;
      const ret = await callFn('requestReturn', { orderId: cod.orderId, items: [{ variantId: emeraldM(), qty: 1 }], reason: 'Size too small' }, token);
      await page.goto(`${BASE}/admin/returns`);
      const row = page.getByRole('row', { name: new RegExp(cod.orderNumber) });
      await row.getByRole('button', { name: 'Approve', exact: true }).click();
      await toast('Return approved');
      await page.getByLabel('Status').selectOption('approved');
      await page.getByRole('row', { name: new RegExp(cod.orderNumber) }).getByRole('button', { name: 'Mark received (restock)' }).click();
      await toast('Return received');
      expectEq((await poll(() => getDoc(`productVariants/${emeraldM()}`), (v) => v.stock === before + 1)).stock, before + 1, 'restocked');
      await page.getByLabel('Status').selectOption('received');
      await page.getByRole('row', { name: new RegExp(cod.orderNumber) }).getByRole('button', { name: 'Record refund' }).click();
      await toast('Refund recorded');
      const r = await poll(() => getDoc(`returns/${ret.returnId ?? ret.id}`), (d) => d?.status === 'refunded');
      expectEq(r?.status, 'refunded', 'return status');
    });

    console.log('Catalogue & marketing');
    await step('categories: edit a subcategory\'s SEO title', async () => {
      const catId = (await getDoc(`products/${created.productId}`)).categoryId;
      created.category = { id: catId, data: await getDoc(`categories/${catId}`) };
      await page.goto(`${BASE}/admin/categories`);
      await page.getByRole('listitem').filter({ hasText: created.category.data.name }).first().getByRole('button', { name: 'Edit' }).click();
      await page.getByLabel('SEO title').fill(`E2E ${stamp} coats`);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      expectEq((await poll(() => getDoc(`categories/${catId}`), (c) => c.seoTitle === `E2E ${stamp} coats`)).seoTitle, `E2E ${stamp} coats`, 'category SEO title');
    });

    const CODE = `E2E${stamp}`.toUpperCase().slice(0, 20);
    created.coupon = CODE;
    await step('coupons: create a 10% coupon and the server applies it at checkout', async () => {
      await page.goto(`${BASE}/admin/coupons`);
      await page.getByRole('button', { name: 'New coupon' }).click();
      await page.getByLabel('Code').fill(CODE);
      await page.getByLabel('Type').selectOption('percent');
      await page.getByLabel('Percent off').fill('10');
      await page.getByLabel('Minimum bag value (₹)').fill('1000');
      await page.getByLabel('Active').check();
      await page.getByRole('button', { name: 'Save coupon' }).click();
      await page.getByRole('row', { name: new RegExp(CODE) }).waitFor();
      const q = await callFn('quoteOrder', { items: [{ productId: created.productId, variantId: emeraldM(), qty: 1 }], couponCode: CODE, shippingMethod: 'standard', paymentMethod: 'razorpay' }, token);
      expectEq(q.couponError, null, 'coupon error');
      expectEq(q.pricing.discount, 39990, 'discount (10% of ₹3,999)');
    });

    await step('reviews: a verified buyer\'s review is approved and updates the rating', async () => {
      await callFn('submitReview', { productId: created.productId, rating: 4, title: 'Lovely coat', body: 'Warm and well cut, runs slightly small.' }, token);
      await page.goto(`${BASE}/admin/reviews`);
      const item = page.getByRole('listitem').filter({ hasText: 'Lovely coat' });
      await item.getByRole('button', { name: 'Approve' }).click();
      const p = await poll(() => getDoc(`products/${created.productId}`), (d) => d.ratingCount === 1);
      expectEq(p.ratingAvg, 4, 'rating');
    });

    await step('customers: find the buyer and see their orders', async () => {
      await page.goto(`${BASE}/admin/customers`);
      await page.getByLabel('Search customers').fill(EMAIL);
      await page.getByRole('button', { name: 'E2E Admin Buyer' }).click();
      await page.getByRole('link', { name: cod.orderNumber }).waitFor();
      await page.getByRole('link', { name: pre.orderNumber }).waitFor();
    });

    await step('dashboard and sales report load real figures', async () => {
      await page.goto(`${BASE}/admin`);
      await page.getByText("Today's sales").waitFor();
      await page.getByText('Low-stock variants').waitFor();
      await page.goto(`${BASE}/admin/reports`);
      await page.getByText('Net revenue').waitFor();
      await page.getByText('Prepaid vs COD').waitFor();
    });

    console.log('Homepage banners & media');
    await step('the homepage campaigns are listed (5 campaigns, each with its two DATES photos)', async () => {
      await page.goto(`${BASE}/admin/settings`);
      await page.getByText('Homepage campaign carousel (5 campaigns, 5 shown)').waitFor();
      for (const h of ['Wear your freedom.', 'Define your own style.', 'Style without limits.', 'Small styles. Big personality.', 'Your next look starts here.'])
        await page.getByText(h, { exact: true }).waitFor();
    });

    await step('a javascript: link is refused for the promo button', async () => {
      await page.getByLabel('Button link (e.g. /collections/sale)').fill('javascript:alert(1)');
      await page.getByRole('button', { name: 'Save settings' }).click();
      await toast('Promo button link must start with / (a page on this site) or https://');
    });

    await step('edit the promo banner and upload its photo; the homepage shows them', async () => {
      const before = (await getDoc('settings/site'))?.promo ?? null;
      await page.getByLabel('Button text').fill('Shop the edit');
      await page.getByLabel('Button link (e.g. /collections/sale)').fill('/collections/women');
      await page.locator('label', { hasText: 'Banner image' }).locator('input[type=file]').setInputFiles(POSTER);
      await poll(() => page.getByLabel('Banner image URL').inputValue(), (v) => v.includes('/o/content'));
      await page.getByRole('button', { name: 'Save settings' }).click();
      await toast(/Settings saved/);
      const s = await poll(() => getDoc('settings/site'), (d) => d.promo?.cta === 'Shop the edit');
      if (!s.promo.image.includes('/o/content')) throw new Error(`promo image ${s.promo.image}`);
      const home = await context.newPage();
      await home.goto(`${BASE}/`);
      const cta = home.getByRole('link', { name: /Shop the edit/ }).first();
      await cta.waitFor();
      expectEq(await cta.getAttribute('href'), '/collections/women', 'promo href');
      await home.locator('img[src*="content%2F"]').first().waitFor({ state: 'attached' });
      await home.close();
      // put the promo back as it was, so later suites and screenshots see the store's own banner
      await db.doc('settings/site').set({ promo: before ?? {} }, { mergeFields: ['promo'] });
    });

    const hero = (p) => p.evaluate(() => {
      const c = document.querySelector('.hero-c .hs-copy');
      return { head: c?.querySelector('.hb-kicker')?.textContent, label: c?.querySelector('.hb-title')?.textContent.replace(/\u00a0/g, ' '),
        cta: c?.querySelector('a[data-cta="main"]')?.getAttribute('href'),
        photos: [...document.querySelectorAll('.hero-c .hs-img[data-state="active"] img[alt]:not([alt=""])')].map((i) => i.currentSrc || i.src),
        numbers: [...document.querySelectorAll('.hero-c ol button')].map((b) => b.getAttribute('aria-label')) };
    });

    await step('edit a campaign (text, link, photo) and hide another; the homepage shows exactly that', async () => {
      await page.goto(`${BASE}/admin/settings`);
      await page.getByText('Homepage campaign carousel (5 campaigns, 5 shown)').waitFor();
      const ed = page.locator('#campaign-editor');
      await page.getByRole('button', { name: /02\. Men/ }).click();
      expectEq(await ed.getByRole('button', { name: 'Restore original' }).count(), 0, 'restore offered on an unchanged campaign');
      await ed.getByRole('textbox', { name: /^Headline/ }).fill('Built for the city.');
      await ed.getByRole('textbox', { name: /^Supporting text/ }).fill('Jackets made for every day in town.');
      await ed.getByRole('textbox', { name: /^Main button link/ }).fill('javascript:alert(1)');
      await page.getByRole('button', { name: 'Save settings' }).click();
      await toast('Campaign “Men”: the main button link must start with / (a page on this site) or https://');
      await ed.getByRole('textbox', { name: /^Main button link/ }).fill('/shop/men/jackets');
      await ed.getByRole('group', { name: 'Photo 1' }).locator('input[type=file]').setInputFiles(PHOTO);
      created.campaignPhoto = await poll(() => ed.getByLabel('Photo 1 URL').inputValue(), (v) => v.includes('/o/content'));
      await page.getByRole('button', { name: /04\. Kids/ }).click();
      await ed.getByLabel('Show this campaign on the homepage').uncheck();
      await page.getByText('Homepage campaign carousel (5 campaigns, 4 shown)').waitFor();
      await page.getByRole('button', { name: 'Save settings' }).click();
      await toast(/Settings saved/);
      const s = await poll(() => getDoc('settings/site'), (d) => d.campaigns?.hero?.[1]?.headline === 'Built for the city.');
      expectEq(s.campaigns.hero[3].active, false, 'kids campaign shown');

      const home = await context.newPage();
      await home.goto(`${BASE}/`);
      await home.getByRole('button', { name: '02 Men' }).waitFor();
      expectEq(JSON.stringify((await hero(home)).numbers), JSON.stringify(['01 DATES Signature', '02 Men', '03 Women', '04 New Arrivals']), 'campaign numbers');
      // the banner keeps changing on its own (every 5.5 s), so pause it before checking one campaign
      await home.getByRole('button', { name: 'Pause campaigns' }).click();
      await home.getByRole('button', { name: '02 Men' }).click();
      const h = await poll(() => hero(home), (x) => x.head === 'Built for the city.' && x.photos.some((u) => u.includes('content%2F')));
      expectEq(h.label, 'Men', 'campaign label');
      expectEq(h.cta, '/shop/men/jackets', 'campaign link');
      await home.close();
    });

    await step('"Restore original" brings the built-in campaigns back and saving removes the stored copy', async () => {
      const ed = page.locator('#campaign-editor');
      await page.getByRole('button', { name: /02\. Men/ }).click();
      await ed.getByRole('button', { name: 'Restore original' }).click();
      expectEq(await ed.getByRole('textbox', { name: /^Headline/ }).inputValue(), 'Define your own style.', 'restored headline');
      await page.getByRole('button', { name: /^Kids Hidden/ }).click(); // a hidden campaign has no number
      await ed.getByLabel('Show this campaign on the homepage').check();
      await page.getByRole('button', { name: 'Save settings' }).click();
      await toast(/Settings saved/);
      await poll(() => getDoc('settings/site'), (d) => d.campaigns === undefined);
    });

    await step('Media page: the product photo is listed with its product; photo problems are reported', async () => {
      await page.goto(`${BASE}/admin/media`);
      await page.getByLabel('Filter media').fill(NAME);
      await page.getByRole('link', { name: new RegExp(`${NAME} · main image`) }).waitFor();
      await page.getByRole('tab', { name: /Problems/ }).click();
      await page.getByText(new RegExp(`${NAME}.*no photo tagged Black`)).waitFor();
    });

    await step('Media page: an unused upload can be selected and deleted', async () => {
      await bucket.file(ORPHAN).save(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' });
      await page.getByRole('button', { name: 'Rescan' }).click();
      await page.getByRole('tab', { name: /Unused uploads/ }).click();
      const item = page.getByRole('listitem').filter({ hasText: ORPHAN });
      await item.getByRole('checkbox').check();
      await page.getByRole('button', { name: /Delete 1 selected/ }).click();
      await toast('1 file(s) deleted');
      expectEq((await bucket.file(ORPHAN).exists())[0], false, 'orphan exists');
    });

    console.log(`\n${passed} checks passed`);
  } finally {
    await browser.close();
    await teardown();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
