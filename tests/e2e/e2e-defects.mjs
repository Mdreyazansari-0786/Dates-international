#!/usr/bin/env node
/**
 * Regression tests for the four defects found in the final audit (docs/FINAL_AUDIT_REPORT.md):
 *
 *   O1  the floating help-chat button never covers buttons, links or form fields (390, 768 and 1280 px wide),
 *       keeps its distance from the screen edges, and the chat can always be opened (launcher or footer link)
 *   O2  "Kids'" (not "Kids's") in headings, page titles and stored SEO text
 *   O3  a signed-in customer's saved bag: slow and failed connections show "loading" / "couldn't load, try again",
 *       never an empty bag; checkout is blocked until the bag is confirmed; retry works; the bag survives reload
 *       and navigation; the guest bag merges in once, without duplicate lines; changes made while loading are kept
 *   O4  TESTING.md and the images README describe the campaign film and the real photo folders
 *
 *   needs: `npm run emulators:fresh`, `npm run seed`, `npm run dev` (port 5173)
 *   run:   npm run e2e:defects        (add --headed to watch)
 *
 * Slow and failed connections are simulated by holding back or aborting the browser's Firestore "Listen"
 * requests (the channel that delivers the saved bag), so the test does not depend on real network faults.
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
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

const ROOT = new URL('../..', import.meta.url).pathname;
const stamp = Date.now().toString(36);
const EMAIL = `defects-${stamp}@dates.test`;
const PASSWORD = 'defects-password-1';
const LISTEN = '**/google.firestore.v1.Firestore/Listen/**';
const WRITE = '**/google.firestore.v1.Firestore/Write/**';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
let shotPage = null;
const step = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    failed++;
    console.error(`  ✗ ${name}\n    ${String(e.message).split('\n').slice(0, 6).join('\n    ')}`);
    if (shotPage) { await shotPage.screenshot({ path: 'e2e-failure.png', fullPage: false }).catch(() => {}); console.error(`    screenshot: e2e-failure.png (${shotPage.url()})`); }
  }
};
const expectEq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const poll = async (fn, ok, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (ok(v)) return v; if (Date.now() > end) return v; await sleep(300); }
};
const savedBag = (uid) => db.collection('carts').doc(uid).get().then((s) => s.data() ?? {});
const qtyOf = (items, vid) => items.find((i) => i.variantId === vid)?.qty ?? 0;

// ---------------------------------------------------------------- O1: chat button
// Same rule as the widget itself (ChatWidget.tsx → spotIsBusy): a control counts as covered when it overlaps the
// launcher and is either small (under 4× the launcher's padded area) or has more than 20% of itself under it.
const coveredControls = () => {
  const chat = document.querySelector('button[data-tucked]');
  if (!chat || chat.dataset.tucked === 'true') return { visible: false, covered: [] };
  const c = chat.getBoundingClientRect();
  const padded = (c.width + 16) * (c.height + 16);
  const sel = 'a[href], button, input, select, textarea, summary, label, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [tabindex]:not([tabindex="-1"])';
  const covered = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el === chat || chat.contains(el) || el.closest('section[aria-label="DATES assistant"]')) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const ox = Math.min(r.right, c.right) - Math.max(r.left, c.left);
    const oy = Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top);
    if (ox <= 1 || oy <= 1) continue;
    const area = r.width * r.height;
    if (area < 4 * padded || (ox * oy) / area > 0.2) {
      covered.push(`${(el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)} (${Math.round((ox * oy) / area * 100)}%)`);
    }
  }
  const edge = { right: innerWidth - c.right, bottom: innerHeight - c.bottom };
  return { visible: true, covered, edge };
};

async function chatTests(browser, slug) {
  console.log('O1 help-chat button');
  const pages = ['/', '/shop/kids', '/shop/women', `/product/${slug}`, '/cart', '/login', '/help/faq', '/about'];
  for (const [label, opts] of [
    ['390px phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
    ['768px tablet', { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true }],
    ['1280px desktop', { viewport: { width: 1280, height: 900 } }],
  ]) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    shotPage = page;
    await step(`${label}: never covers a control, keeps 12px+ from the edges (${pages.length} pages × 5 scroll positions)`, async () => {
      const problems = [];
      let shown = 0;
      for (const path of pages) {
        await page.goto(`${BASE}${path}`);
        await page.locator('button[data-tucked]').waitFor({ state: 'attached' });
        await sleep(1200);
        const h = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        for (const f of [0, 0.25, 0.5, 0.75, 1]) {
          await page.evaluate((y) => scrollTo(0, y), Math.round(f * h));
          await sleep(900); // the widget re-checks on scroll and waits 250 ms before coming back
          const r = await page.evaluate(coveredControls);
          if (!r.visible) continue;
          shown++;
          if (r.covered.length) problems.push(`${path} @${f * 100}%: covers ${r.covered.join(', ')}`);
          if (r.edge.right < 12 || r.edge.bottom < 12) problems.push(`${path} @${f * 100}%: only ${Math.round(r.edge.right)}px/${Math.round(r.edge.bottom)}px from the edge`);
        }
      }
      if (problems.length) throw new Error(problems.slice(0, 8).join('\n'));
      if (shown === 0) throw new Error('the chat button was never visible');
    });
    await step(`${label}: the chat opens from the floating button and from the footer link`, async () => {
      await page.goto(`${BASE}/about`);
      const launcher = page.locator('button[data-tucked]');
      await poll(() => launcher.getAttribute('data-tucked'), (v) => v === 'false', 8000);
      if ((await launcher.getAttribute('data-tucked')) === 'false') {
        await launcher.click();
        await page.locator('section[aria-label="DATES assistant"]').waitFor();
        await page.getByRole('button', { name: 'Close help chat' }).click();
        await page.locator('section[aria-label="DATES assistant"]').waitFor({ state: 'detached' });
      }
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.getByRole('button', { name: 'Chat with us' }).click();
      await page.locator('section[aria-label="DATES assistant"]').waitFor();
    });
    await ctx.close();
  }
}

// ---------------------------------------------------------------- O2: Kids' wording
async function kidsTests(browser) {
  console.log("O2 Kids' wording");
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  shotPage = page;
  for (const [path, heading] of [['/shop/kids', "Kids' Clothing"], ['/shop/kids/jackets', "Kids' Jackets"], ['/shop/men', "Men's Clothing"], ['/shop/women/jackets', "Women's Jackets"]]) {
    await step(`${path}: heading "${heading}", no "Kids's" in the title or meta`, async () => {
      await page.goto(`${BASE}${path}`);
      await page.getByRole('heading', { level: 1, name: heading }).waitFor();
      await poll(() => page.title(), (t) => /Kids'|Men's|Women's/.test(t), 8000);
      const meta = await page.evaluate(() => [document.title, ...[...document.querySelectorAll('meta')].map((m) => m.content ?? '')].join(' | '));
      if (/kids's/i.test(meta) || /kids's/i.test(await page.locator('main').innerText())) throw new Error(`"Kids's" found: ${meta.slice(0, 200)}`);
    });
  }
  await step('stored category SEO titles and descriptions never say "Kids\'s"', async () => {
    const bad = (await db.collection('categories').get()).docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((c) => /kids's/i.test(JSON.stringify([c.name, c.description, c.seoTitle, c.seoDescription])));
    if (bad.length) throw new Error(`categories: ${bad.map((c) => c.id).join(', ')}`);
  });
  await page.close();
}

// ---------------------------------------------------------------- O3: saved bag
async function bagTests(browser, A, B, uid) {
  console.log('O3 signed-in saved bag');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // Remember whether "Your bag is empty" is ever shown (even for a moment).
  await ctx.addInitScript(() => {
    window.__sawEmpty = false;
    const check = () => { if (!window.__sawEmpty && document.body && /Your bag is empty/.test(document.body.innerText)) window.__sawEmpty = true; };
    new MutationObserver(check).observe(document, { subtree: true, childList: true, characterData: true });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  shotPage = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const sawEmpty = () => page.evaluate(() => window.__sawEmpty);
  const forgetLocalCopy = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('dates.cart.u.')).forEach((k) => localStorage.removeItem(k)));
  // Checked right now (no auto-wait): false while the button is missing or disabled.
  const checkoutEnabled = () => page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Proceed to checkout'); return Boolean(b && !b.disabled); });
  const qtyShown = (n) => page.getByLabel(`Quantity ${n}`);

  // The saved bag on the server: A×1, B×2. The guest bag in this browser: A×1 (same variant, so it must merge).
  await db.collection('carts').doc(uid).set({ items: [A.item(1), B.item(2)], updatedAt: Date.now() });
  const guestId = `e2e-guest-${stamp}`;
  await page.goto(`${BASE}/about`);
  await page.evaluate(([bag, id]) => { localStorage.setItem('dates.cart', JSON.stringify(bag)); localStorage.setItem('dates.cart.guestId', id); }, [[A.item(1)], guestId]);

  await step('signing in merges the guest bag once: same item adds up, no duplicate lines', async () => {
    await page.goto(`${BASE}/login?next=/cart`);
    await page.fill('#li-email', EMAIL);
    await page.fill('#li-pass', PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL(/\/cart$/);
    const bag = await poll(() => savedBag(uid), (d) => qtyOf(d.items ?? [], A.id) === 2);
    expectEq(bag.items.map((i) => [i.variantId, i.qty]).sort(), [[A.id, 2], [B.id, 2]].sort(), 'saved bag after merge');
    if (!(bag.mergedGuests ?? []).includes(guestId)) throw new Error('guest bag id not recorded');
    await qtyShown(2).first().waitFor();
    expectEq(await page.evaluate(() => localStorage.getItem('dates.cart')), null, 'guest bag cleared');
  });

  await step('the same guest bag is never merged twice (e.g. clean-up interrupted, second tab)', async () => {
    await page.evaluate(([bag, id]) => { localStorage.setItem('dates.cart', JSON.stringify(bag)); localStorage.setItem('dates.cart.guestId', id); }, [[A.item(1)], guestId]);
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('[data-cart-status]'));
    await sleep(1500);
    expectEq(qtyOf((await savedBag(uid)).items, A.id), 2, 'A quantity after a second merge attempt');
    expectEq(await page.evaluate(() => localStorage.getItem('dates.cart')), null, 'stale guest bag cleared');
  });

  await step('the bag survives a reload and moving between pages', async () => {
    await page.reload();
    await poll(checkoutEnabled, Boolean);
    expectEq(await qtyShown(2).count(), 2, 'lines after reload');
    await page.getByRole('link', { name: /^Men$/ }).first().click();
    await page.waitForURL(/\/shop\/men/);
    await page.goBack();
    await page.waitForURL(/\/cart$/);
    await poll(checkoutEnabled, Boolean);
    expectEq(await qtyShown(2).count(), 2, 'lines after navigating away and back');
    expectEq(await sawEmpty(), false, '"Your bag is empty" shown');
  });

  await step('slow connection: shows "Loading your bag", never "empty", checkout blocked until loaded', async () => {
    await forgetLocalCopy();
    const until = Date.now() + 6000;
    await page.route(LISTEN, async (r) => { const w = until - Date.now(); if (w > 0) await sleep(w); await r.continue().catch(() => {}); });
    await page.goto(`${BASE}/cart`);
    await page.locator('[data-cart-status="loading"]').first().waitFor({ timeout: 5000 });
    if (await checkoutEnabled()) throw new Error('checkout enabled while the bag is loading');
    await poll(checkoutEnabled, Boolean, 25000);
    expectEq(await qtyShown(2).count(), 2, 'lines once loaded');
    expectEq(await sawEmpty(), false, '"Your bag is empty" shown during a slow load');
    await page.unroute(LISTEN);
  });

  await step('a change made while the bag is loading is kept and saved once it loads', async () => {
    // The last confirmed bag is shown straight away from this browser's copy; the change is replayed on top of the saved bag.
    const until = Date.now() + 6000;
    await page.route(LISTEN, async (r) => { const w = until - Date.now(); if (w > 0) await sleep(w); await r.continue().catch(() => {}); });
    await page.goto(`${BASE}/cart`);
    await page.locator('[data-cart-status="loading"]').first().waitFor({ timeout: 5000 });
    const line = page.locator('li').filter({ has: page.getByRole('link', { name: A.name }) }).first();
    await line.getByRole('button', { name: 'Increase quantity' }).click({ timeout: 5000 });
    const stillLoading = await page.locator('[data-cart-status="loading"]').count();
    if (!stillLoading) throw new Error('the bag finished loading before the change; test did not exercise the loading state');
    await poll(checkoutEnabled, Boolean, 25000);
    const bag = await poll(() => savedBag(uid), (d) => qtyOf(d.items ?? [], A.id) === 3);
    expectEq(qtyOf(bag.items, A.id), 3, 'A quantity saved after loading');
    expectEq(qtyOf(bag.items, B.id), 2, 'B untouched');
    await page.unroute(LISTEN);
  });

  await step('failed connection: "We couldn\'t load your saved bag" with retry; bag and checkout are not treated as empty', async () => {
    await forgetLocalCopy();
    await page.route(LISTEN, (r) => r.abort());
    await page.goto(`${BASE}/cart`);
    await page.locator('[data-cart-status="error"]').first().waitFor({ timeout: 30000 });
    if (await checkoutEnabled()) throw new Error('checkout enabled although the bag failed to load');
    expectEq(await sawEmpty(), false, '"Your bag is empty" shown when the connection failed');
    await page.goto(`${BASE}/checkout`);
    await page.locator('[data-cart-status="error"]').first().waitFor({ timeout: 30000 });
    if (await page.getByRole('button', { name: /^(Pay|Place order)/ }).count()) throw new Error('payment button shown without a confirmed bag');
    expectEq(await sawEmpty(), false, 'checkout said the bag is empty');
    await page.unroute(LISTEN);
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('button', { name: /^(Pay|Place order)/ }).waitFor({ timeout: 30000 });
    expectEq(await page.locator('[data-cart-status]').count(), 0, 'status notice after a successful retry');
  });

  const totalSaved = async () => ((await savedBag(uid)).items ?? []).reduce((n, i) => n + i.qty, 0);
  const totalShown = async () => (await page.getByLabel(/^Quantity \d+$/).allTextContents()).reduce((n, t) => n + Number(t), 0);
  await step('a bag change still being saved when the page reloads is kept, once', async () => {
    await page.goto(`${BASE}/cart`);
    await poll(checkoutEnabled, Boolean);
    const before = await totalSaved();
    // Hold back every write for 4 s, so the reload below happens before the server has the change.
    const until = Date.now() + 4000;
    await page.route(WRITE, async (r) => { const w = until - Date.now(); if (w > 0) await sleep(w); await r.continue().catch(() => {}); });
    await page.getByRole('button', { name: 'Increase quantity' }).first().click();
    await poll(totalShown, (n) => n === before + 1, 5000);
    expectEq(await totalSaved(), before, 'saved total before the reload (write still held back)');
    await page.reload();
    await page.unroute(WRITE);
    await poll(checkoutEnabled, Boolean, 30000);
    expectEq(await poll(totalSaved, (n) => n !== before, 15000), before + 1, 'saved total after the reload');
    expectEq(await poll(totalShown, (n) => n === before + 1, 5000), before + 1, 'total shown after the reload');
  });

  await step('a bag change the server already saved is not applied again after a reload', async () => {
    const before = await totalSaved();
    await page.getByRole('button', { name: 'Increase quantity' }).first().click();
    await poll(totalSaved, (n) => n === before + 1);
    await page.reload();
    await poll(checkoutEnabled, Boolean, 30000);
    await sleep(1500);
    expectEq(await totalSaved(), before + 1, 'saved total after the reload');
    expectEq(await totalShown(), before + 1, 'total shown after the reload');
  });

  await step('no page errors during the saved-bag tests', async () => {
    const real = errors.filter((e) => !/Failed to fetch|network|aborted|ERR_FAILED/i.test(e));
    if (real.length) throw new Error(real.slice(0, 3).join(' | '));
  });
  await ctx.close();
}

// ---------------------------------------------------------------- O4: docs
async function docsTests() {
  console.log('O4 documentation');
  await step('TESTING.md describes the homepage carousel, not a 3D mannequin', async () => {
    const t = readFileSync(`${ROOT}docs/TESTING.md`, 'utf8');
    if (/mannequin|3D hero|three\.js hero (renders|loads)/i.test(t)) throw new Error('TESTING.md still describes a 3D hero');
    if (!/carousel/i.test(t)) throw new Error('TESTING.md does not mention the homepage carousel');
  });
  await step('images README matches the photo folders, lists the campaign photos and the kept hero videos', async () => {
    const t = readFileSync(`${ROOT}frontend/public/images/README.md`, 'utf8');
    if (/mannequin|3D/i.test(t)) throw new Error('README mentions 3D');
    for (const g of ['men', 'women', 'kids']) {
      const n = readdirSync(`${ROOT}frontend/public/images/${g}`).filter((f) => f.endsWith('.jpg')).length;
      if (!new RegExp(`\`${g}/\` \\| ${n} `).test(t)) throw new Error(`README count for ${g}/ is not ${n}`);
    }
    for (const f of ['dates-hero.mp4', 'dates-hero-mobile.mp4']) {
      if (!t.includes(f)) throw new Error(`README does not mention ${f}`);
      readFileSync(`${ROOT}frontend/public/videos/${f}`);
    }
    for (const m of t.matchAll(/\| `((?:men|women|kids)\/[a-z0-9-]+\.jpg)` \|/g)) readFileSync(`${ROOT}frontend/public/images/${m[1]}`);
    if ((t.match(/\| `(?:men|women|kids)\/[a-z0-9-]+-model(?:-\d)?\.jpg` \|/g) ?? []).length !== 10) throw new Error('README does not list the 10 campaign photos (5 campaigns × 2)');
  });
}

async function main() {
  // Two in-stock variants from two published products, for the bag tests.
  const variants = (await db.collection('productVariants').where('active', '==', true).get()).docs
    .map((d) => ({ id: d.id, ...d.data() })).filter((v) => v.stock >= 5);
  const picked = [];
  for (const v of variants) {
    if (picked.some((p) => p.productId === v.productId)) continue;
    const p = (await db.collection('products').doc(v.productId).get()).data();
    if (!p?.published) continue;
    picked.push({ id: v.id, productId: v.productId, name: p.name, slug: p.slug, item: (qty) => ({ productId: v.productId, variantId: v.id, qty }) });
    if (picked.length === 2) break;
  }
  if (picked.length < 2) throw new Error('need two in-stock seeded products: run `npm run seed`');
  const [A, B] = picked;
  const user = await auth.createUser({ email: EMAIL, password: PASSWORD, displayName: 'Defect Tester', emailVerified: true });

  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
  try {
    await docsTests();
    await kidsTests(browser);
    await bagTests(browser, A, B, user.uid);
    await chatTests(browser, A.slug);
  } finally {
    await browser.close();
    await auth.deleteUser(user.uid).catch(() => {});
    await db.collection('users').doc(user.uid).delete().catch(() => {});
    await db.collection('carts').doc(user.uid).delete().catch(() => {});
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
