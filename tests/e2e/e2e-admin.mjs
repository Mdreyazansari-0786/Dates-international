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

const created = { productId: null, variants: [], orders: [], uid: null, settings: null };

async function teardown() {
  if (created.settings) await db.doc('settings/site').set(created.settings).catch(() => {});
  if (created.productId) {
    await db.collection('products').doc(created.productId).delete().catch(() => {});
    await bucket.deleteFiles({ prefix: `products/${created.productId}/` }).catch(() => {});
  }
  for (const v of created.variants) await db.collection('productVariants').doc(v).delete().catch(() => {});
  for (const id of created.orders) for (const c of ['orders', 'shipments']) await db.collection(c).doc(id).delete().catch(() => {});
  for (const c of ['returns', 'refunds', 'payments', 'paymentAttempts'])
    for (const id of created.orders) for (const d of (await db.collection(c).where('orderId', '==', id).get()).docs) await d.ref.delete().catch(() => {});
  if (created.uid) {
    await auth.deleteUser(created.uid).catch(() => {});
    for (const c of ['users', 'carts']) await db.collection(c).doc(created.uid).delete().catch(() => {});
  }
  await bucket.file(ORPHAN).delete().catch(() => {});
  if (created.category?.data) await db.doc(`categories/${created.category.id}`).set(created.category.data).catch(() => {});
  if (created.coupon) await db.doc(`coupons/${created.coupon}`).delete().catch(() => {});
  if (created.productId && created.uid) await db.doc(`reviews/${created.productId}_${created.uid}`).delete().catch(() => {});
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
    await step('a javascript: link is refused for the hero button', async () => {
      await page.goto(`${BASE}/admin/settings`);
      await page.getByLabel('Hero button link (e.g. /collections/new)').fill('javascript:alert(1)');
      await page.getByRole('button', { name: 'Save settings' }).click();
      await toast('Hero button link must start with / (a page on this site) or https://');
    });

    await step('edit the hero button and upload a poster; the homepage shows them', async () => {
      await page.getByLabel('Hero button text').fill('Shop the edit');
      await page.getByLabel('Hero button link (e.g. /collections/new)').fill('/collections/women');
      await page.locator('label', { hasText: 'Hero poster image' }).locator('input[type=file]').setInputFiles(POSTER);
      await poll(() => page.getByLabel('Hero poster image URL').inputValue(), (v) => v.includes('/o/content'));
      await page.getByRole('button', { name: 'Save settings' }).click();
      await toast(/Settings saved/);
      const s = await poll(() => getDoc('settings/site'), (d) => d.hero?.ctaLabel === 'Shop the edit');
      if (!s.hero.posterUrl.includes('/o/content')) throw new Error(`poster ${s.hero.posterUrl}`);
      const home = await context.newPage();
      await home.goto(`${BASE}/`);
      const cta = home.getByRole('link', { name: /Shop the edit/ }).first();
      await cta.waitFor();
      expectEq(await cta.getAttribute('href'), '/collections/women', 'CTA href');
      await home.locator(`video[poster*="content%2F"], img[src*="content%2F"]`).first().waitFor({ state: 'attached' });
      await home.close();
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
