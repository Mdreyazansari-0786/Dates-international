#!/usr/bin/env node
/**
 * End-to-end check of the Phase 9 customer features in a real browser: wishlist (guest → account), reviews,
 * return request → admin books the courier pickup → customer sees the AWB, notifications, the help chat and
 * contact reference, admin-set social links, the analytics consent banner and one-click unsubscribe.
 *
 *   needs: `npm run emulators:fresh`, `npm run seed`, `npm run mocks`, `npm run dev` (port 5173)
 *   run:   npm run e2e:extras        (add --headed to watch)
 *
 * Google Analytics is never contacted locally: with emulators the events go to window.dataLayer only, which is what is checked.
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
const PID = `e2e-extra-${stamp}`;
const VID = `${PID}-m`;
const NAME = `E2E Extras Shirt ${stamp}`;
const EMAIL = `extras-${stamp}@dates.test`;
const PASSWORD = 'extras-test-123';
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
const getDoc = async (path) => (await db.doc(path).get()).data();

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
async function login(page, email, password, next) {
  await page.goto(`${BASE}/login?next=${encodeURIComponent(next)}`);
  await page.fill('#li-email', email);
  await page.fill('#li-pass', password);
  await page.getByRole('button', { name: /sign in/i }).first().click();
  await page.waitForURL((u) => u.pathname === next.split('?')[0]);
}
const events = (page) => page.evaluate(() => (window.dataLayer ?? []).map((a) => (a && a[0] === 'event' ? a[1] : null)).filter(Boolean));

let originalSettings;
async function setup() {
  originalSettings = (await db.doc('settings/site').get()).data() ?? {};
  await db.doc('settings/site').set({ social: { instagram: '', facebook: '', youtube: '' }, analyticsId: '' }, { merge: true });
  await db.collection('products').doc(PID).set({
    slug: PID, sku: PID.toUpperCase(), name: NAME, description: 'Automated test product. Not for sale.',
    gender: 'men', categoryId: 'men-t-shirts', price: 249900, salePrice: null,
    images: [{ url: '/images/men/men-parka-flat.jpg', alt: 'Test', colour: 'Black' }], videoUrl: null,
    sizes: ['M'], colours: [{ key: 'black', name: 'Black', hex: '#111111' }], material: 'Test', specifications: [], care: [],
    tags: ['men'], featured: false, newArrival: false, bestSeller: false, published: true, isDemo: true,
    ratingAvg: 0, ratingCount: 0, totalStock: 10, soldCount: 0, createdAt: Date.now(), updatedAt: Date.now(),
  });
  await db.collection('productVariants').doc(VID).set({ productId: PID, sku: VID.toUpperCase(), size: 'M', colour: 'Black', stock: 10, active: true, isDemo: true });
  const user = await auth.createUser({ email: EMAIL, password: PASSWORD, displayName: 'Riya Kapoor', emailVerified: true });
  const token = await signInToken(EMAIL, PASSWORD);
  await callFn('ensureProfile', { name: 'Riya Kapoor', marketingConsent: true }, token);
  const order = (key) => callFn('createOrder', { items: [{ productId: PID, variantId: VID, qty: key === 'a' ? 2 : 1 }], address: ADDRESS, email: EMAIL, phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'cod', idempotencyKey: `e2e-x-${stamp}-${key}` }, token);
  const delivered = await order('a');
  // the courier has delivered the first order (as its webhook would record), so it can be reviewed and returned
  await db.collection('orders').doc(delivered.orderId).update({ status: 'delivered', paymentStatus: 'cod_collected', statusHistory: [{ status: 'delivered', at: Date.now(), by: 'shiprocket' }] });
  const fresh = await order('b'); // a new COD order, for the purchase analytics event
  return { uid: user.uid, token, delivered, fresh };
}

async function teardown(ctx) {
  if (originalSettings) await db.doc('settings/site').set({ social: originalSettings.social ?? { instagram: '', facebook: '', youtube: '' }, analyticsId: originalSettings.analyticsId ?? '' }, { merge: true }).catch(() => {});
  await db.collection('products').doc(PID).delete().catch(() => {});
  await db.collection('productVariants').doc(VID).delete().catch(() => {});
  if (!ctx) return;
  await auth.deleteUser(ctx.uid).catch(() => {});
  for (const c of ['users', 'carts', 'wishlists']) await db.collection(c).doc(ctx.uid).delete().catch(() => {});
  for (const o of [ctx.delivered, ctx.fresh]) await db.collection('orders').doc(o.orderId).delete().catch(() => {});
  await db.collection('reviews').doc(`${PID}_${ctx.uid}`).delete().catch(() => {});
  for (const c of ['returns', 'notifications', 'unsubscribeTokens']) {
    const s = await db.collection(c).where(c === 'unsubscribeTokens' ? 'uid' : 'userId', '==', ctx.uid).get();
    await Promise.all(s.docs.map((d) => d.ref.delete()));
  }
}

async function main() {
  let ctx = null;
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
  try {
    ctx = await setup();
    const cust = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await cust.newPage();
    page.setDefaultTimeout(20000);
    shotPage = page;

    console.log('Wishlist & reviews');
    await step('wishlist: a guest saves a piece, and it is kept in the account after signing in', async () => {
      await page.goto(`${BASE}/product/${PID}`);
      await page.getByRole('heading', { name: NAME }).waitFor();
      await page.getByRole('button', { name: 'Save to wishlist' }).click();
      await page.getByText('Saved to wishlist').waitFor();
      await login(page, EMAIL, PASSWORD, '/account/wishlist');
      await page.getByText(NAME).first().waitFor();
      const wl = await poll(() => getDoc(`wishlists/${ctx.uid}`), (d) => d?.productIds?.includes(PID));
      if (!wl?.productIds?.includes(PID)) throw new Error(`wishlist not merged: ${JSON.stringify(wl)}`);
    });

    await step('review: a customer who received the item writes a review; it waits for moderation as a verified purchase', async () => {
      await page.goto(`${BASE}/product/${PID}#reviews`);
      await page.getByRole('button', { name: 'Write a review' }).click();
      await page.getByRole('radio', { name: '4 stars' }).click();
      await page.fill('#rv-title', 'Lovely fit');
      await page.fill('#rv-body', 'Soft fabric and true to size. Would buy again.');
      await page.getByRole('button', { name: 'Submit review' }).click();
      await page.getByText(/Your review will appear once our team has approved it/).waitFor();
      const r = await getDoc(`reviews/${PID}_${ctx.uid}`);
      expectEq(r?.status, 'pending', 'review status');
      expectEq(r?.verifiedPurchase, true, 'verified purchase');
      expectEq(r?.rating, 4, 'rating');
      expectEq((await getDoc(`products/${PID}`)).ratingCount, 0, 'unapproved reviews do not count');
    });

    console.log('Returns');
    let returnId;
    await step('return: the customer requests a return from the delivered order', async () => {
      await page.goto(`${BASE}/account/orders/${ctx.delivered.orderId}`);
      await page.getByRole('button', { name: 'Request return' }).click();
      await page.locator('label', { hasText: 'Qty' }).locator('select').selectOption('1');
      await page.selectOption('#rt-reason', { index: 1 });
      await page.getByRole('button', { name: 'Submit return request' }).click();
      await page.getByText('Return requested — we will email you pickup details').waitFor();
      const s = await poll(() => db.collection('returns').where('orderId', '==', ctx.delivered.orderId).get(), (q) => q.size === 1);
      expectEq(s.size, 1, 'return requests');
      returnId = s.docs[0].id;
      expectEq(s.docs[0].data().status, 'requested', 'return status');
    });

    const adm = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admin = await adm.newPage();
    admin.setDefaultTimeout(20000);
    shotPage = admin;
    await login(admin, 'owner@dates.test', 'dates-owner-123', '/admin/returns');
    await step('admin: approves the return and books the courier pickup (reverse shipment from the customer)', async () => {
      const row = () => admin.getByRole('row', { name: new RegExp(ctx.delivered.orderNumber) });
      await row().getByRole('button', { name: 'Approve', exact: true }).click();
      await admin.getByText('Return approved').first().waitFor();
      await admin.getByLabel('Status').selectOption('approved'); // approved returns move to the Approved list
      await row().getByRole('button', { name: 'Book courier pickup' }).click();
      await admin.getByText(/Pickup booked: .* · AWB MOCKRET\d+/).first().waitFor();
      await row().getByText(/AWB MOCKRET\d+/).waitFor();
      const r = await getDoc(`returns/${returnId}`);
      expectEq(r.status, 'approved', 'return status');
      expectEq(r.pickup?.status, 'booked', 'pickup status');
      expectEq(r.pickup?.channelOrderId, `${ctx.delivered.orderNumber}-RET`, 'return order id at Shiprocket');
      if (await row().getByRole('button', { name: /courier pickup/ }).count()) throw new Error('booking button still shown after booking');
    });

    shotPage = page;
    await step('customer: sees the pickup courier and AWB, and the courier scan marks it picked up', async () => {
      await page.goto(`${BASE}/account/returns`);
      const awb = (await getDoc(`returns/${returnId}`)).pickup.awb;
      await page.getByText(new RegExp(`AWB ${awb}`)).waitFor();
      const r = await fetch('http://127.0.0.1:7072/simulate/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ awb, status: 'PICKED UP' }) }).then((x) => x.json());
      expectEq(r.webhookStatus, 200, 'webhook');
      await poll(() => getDoc(`returns/${returnId}`), (d) => d.status === 'picked_up');
      await page.reload();
      await page.getByText(new RegExp(`AWB ${awb} · PICKED UP`)).waitFor();
      expectEq((await getDoc(`orders/${ctx.delivered.orderId}`)).status, 'return_picked_up', 'order status');
    });

    await step('notifications: the account lists the emails sent (order confirmations, pickup details)', async () => {
      await poll(() => db.collection('notifications').where('userId', '==', ctx.uid).where('template', '==', 'return_pickup').get(), (q) => q.size === 1);
      await page.goto(`${BASE}/account/notifications`);
      await page.getByText(new RegExp(`${ctx.delivered.orderNumber}`)).first().waitFor();
      await page.getByText(/pickup/i).first().waitFor();
    });

    console.log('Support');
    await step('help chat: answers the return policy, then hands over to the team with a reference', async () => {
      await page.goto(`${BASE}/`);
      // The floating chat button tucks itself away while it would cover the hero buttons, so open the chat
      // from the footer link, which is always there (the floating button itself is tested in e2e:defects).
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.getByRole('button', { name: 'Chat with us' }).click();
      const chat = page.getByRole('region', { name: 'DATES assistant' });
      await chat.getByRole('button', { name: 'Return policy' }).click();
      await chat.getByText(/\d+ days/).first().waitFor();
      await page.fill('#chat-in', 'I want to talk to a person');
      await chat.getByRole('button', { name: 'Send' }).click();
      await chat.getByRole('button', { name: 'Send to support' }).waitFor();
      await chat.getByPlaceholder('How can we help?').fill('Please call me about my return pickup time.');
      await chat.getByRole('button', { name: 'Send to support' }).click();
      const ref = (await chat.getByText(/our team has your message \(ref [A-Z0-9]{6}\)/).textContent()).match(/ref ([A-Z0-9]{6})/)[1];
      const ack = await poll(() => db.collection('notifications').where('to', '==', EMAIL).where('template', '==', 'support_received').get(), (q) => q.size >= 1);
      if (!ack.docs.some((d) => d.data().subject.includes(ref))) throw new Error('no acknowledgement email with the reference');
    });

    await step('contact form: shows the reference and emails a confirmation', async () => {
      await page.goto(`${BASE}/help/contact`);
      await page.fill('#ct-name', 'Riya Kapoor');
      await page.fill('#ct-email', EMAIL);
      await page.fill('#ct-order', ctx.fresh.orderNumber);
      await page.fill('#ct-msg', 'Can I change the delivery address on my order?');
      await page.getByRole('button', { name: /send/i }).click();
      const ref = await page.locator('strong').filter({ hasText: /^[A-Z0-9]{6}$/ }).textContent();
      await poll(() => db.collection('notifications').where('to', '==', EMAIL).where('template', '==', 'support_received').get(), (q) => q.docs.some((d) => d.data().subject.includes(ref)));
    });

    console.log('Social links & analytics');
    await step('footer: no social icons until the store sets them; Instagram appears once set in admin', async () => {
      await page.goto(`${BASE}/`);
      await page.locator('footer').waitFor();
      expectEq(await page.locator('footer a[aria-label^="DATES on"]').count(), 0, 'social icons before');
      shotPage = admin;
      await admin.goto(`${BASE}/admin/settings`);
      await admin.getByLabel('Instagram profile link').fill('http://instagram.com/dates');
      await admin.getByRole('button', { name: 'Save settings' }).click();
      await admin.getByText('The instagram link must be a full https:// address.').waitFor(); // refused before saving
      await admin.getByLabel('Instagram profile link').fill('https://www.instagram.com/dates.official');
      await admin.getByLabel('Google Analytics 4 measurement ID').fill('G-E2ETEST01');
      await admin.getByRole('button', { name: 'Save settings' }).click();
      await poll(() => getDoc('settings/site'), (s) => s.analyticsId === 'G-E2ETEST01');
      const s = await getDoc('settings/site');
      expectEq(s.social.instagram, 'https://www.instagram.com/dates.official', 'saved instagram');
      shotPage = page;
      await page.reload();
      const link = page.getByRole('link', { name: 'DATES on Instagram' });
      await link.waitFor();
      expectEq(await link.getAttribute('href'), 'https://www.instagram.com/dates.official', 'instagram href');
      expectEq(await page.getByRole('link', { name: 'DATES on Facebook' }).count(), 0, 'facebook hidden');
    });

    await step('analytics: "No thanks" means no events are recorded', async () => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const p = await c.newPage();
      shotPage = p;
      await p.goto(`${BASE}/product/${PID}`);
      await p.getByRole('button', { name: 'No thanks' }).click();
      await p.getByRole('button', { name: 'Add to bag' }).click();
      await p.waitForTimeout(500);
      expectEq((await events(p)).length, 0, 'events without consent');
      await p.reload();
      await p.getByRole('heading', { name: NAME }).waitFor();
      expectEq(await p.getByRole('button', { name: 'Allow analytics' }).count(), 0, 'banner asks again');
      await c.close();
    });

    await step('analytics: after "Allow", page views, product views, add to bag and one purchase are recorded', async () => {
      const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const p = await c.newPage();
      p.setDefaultTimeout(20000);
      shotPage = p;
      await login(p, EMAIL, PASSWORD, '/account');
      await p.getByRole('button', { name: 'Allow analytics' }).click();
      await p.goto(`${BASE}/product/${PID}`);
      await p.getByRole('heading', { name: NAME }).waitFor();
      await p.getByRole('button', { name: 'Add to bag' }).click();
      const e1 = await poll(() => events(p), (e) => ['page_view', 'view_item', 'add_to_cart'].every((x) => e.includes(x)), 5000);
      expectEq(e1.filter((x) => x === 'view_item').length, 1, 'view_item events');
      for (const want of ['page_view', 'view_item', 'add_to_cart']) if (!e1.includes(want)) throw new Error(`missing ${want}: ${e1.join(', ')}`);
      // purchase is reported from the confirmation page of a confirmed order, once
      await p.goto(`${BASE}/order/${ctx.fresh.orderId}/confirmation`);
      await p.getByText(ctx.fresh.orderNumber).first().waitFor();
      const purchase = await poll(() => p.evaluate(() => (window.dataLayer ?? []).filter((a) => a && a[0] === 'event' && a[1] === 'purchase').map((a) => a[2])), (x) => x.length > 0, 5000);
      expectEq(purchase.length, 1, 'purchase events');
      expectEq(purchase[0].transaction_id, ctx.fresh.orderNumber, 'transaction id');
      expectEq(purchase[0].currency, 'INR', 'currency');
      await p.reload();
      await p.getByText(ctx.fresh.orderNumber).first().waitFor();
      await p.waitForTimeout(800);
      expectEq((await events(p)).filter((x) => x === 'purchase').length, 0, 'purchase sent again on reload');
      await c.close();
    });

    console.log('Unsubscribe');
    await step('unsubscribe: the link in a marketing email asks first, then turns marketing emails off', async () => {
      shotPage = page;
      const tok = `e2e${stamp}tok${Math.random().toString(36).slice(2, 12)}`;
      await db.collection('unsubscribeTokens').doc(tok).set({ uid: ctx.uid, createdAt: Date.now() });
      await page.goto(`${FN}/unsubscribe?t=${tok}`);
      await page.getByText('Unsubscribe from DATES emails?').waitFor();
      expectEq((await getDoc(`users/${ctx.uid}`)).marketingConsent, true, 'consent before click');
      await page.getByRole('button', { name: 'UNSUBSCRIBE' }).click();
      await page.getByText('You are unsubscribed').waitFor();
      expectEq((await getDoc(`users/${ctx.uid}`)).marketingConsent, false, 'consent after click');
    });

    await adm.close();
    await cust.close();
    console.log(`\n${passed} checks passed`);
  } finally {
    await browser.close();
    await teardown(ctx);
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
