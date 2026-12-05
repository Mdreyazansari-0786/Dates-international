#!/usr/bin/env node
/**
 * End-to-end customer accounts (Phase 5), in a real browser against the local Auth emulator:
 * email registration + verification link, wrong password, password reset, phone OTP, Google sign-in,
 * profile creation for every method, and protected /account and /admin routes.
 *
 *   needs: `npm run emulators:fresh`, `npm run seed`, `npm run dev` (port 5173)
 *   run:   npm run e2e:auth        (add --headed to watch)
 *
 * The emulator stands in for real email, SMS and Google. Real delivery needs a real Firebase project.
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
const AUTH_EMU = 'http://127.0.0.1:9099';
const PROJECT = 'demo-dates';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
initializeApp({ projectId: PROJECT });
const db = getFirestore();
const auth = getAuth();

const stamp = Date.now().toString(36);
const EMAIL = `auth-${stamp}@dates.test`;
const PASSWORD = 'first-password-1';
const NEW_PASSWORD = 'second-password-2';
const PHONE10 = `9${String(Date.now()).slice(-9)}`;
const GOOGLE_EMAIL = `google-${stamp}@dates.test`;
const created = new Set();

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
const emu = (path) => fetch(`${AUTH_EMU}/emulator/v1/projects/${PROJECT}/${path}`).then((r) => r.json());
const oob = (email, type) => poll(() => emu('oobCodes').then((r) => r.oobCodes.filter((c) => c.email === email && c.requestType === type)), (l) => l.length > 0);
const profileOf = (uid) => poll(() => db.collection('users').doc(uid).get().then((s) => s.data()), (d) => Boolean(d));
const uidOf = async (page) => page.evaluate(() => new Promise((res) => {
  const req = indexedDB.open('firebaseLocalStorageDb');
  req.onsuccess = () => {
    const tx = req.result.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAll();
    tx.onsuccess = () => res(tx.result.map((r) => r.value?.uid).find(Boolean) ?? null);
  };
  req.onerror = () => res(null);
}));

async function main() {
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
  const fresh = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    shotPage = page;
    return { ctx, page };
  };

  try {
    console.log('Protected routes');
    await step('signed-out visitors are sent to sign-in from /account', async () => {
      const { ctx, page } = await fresh();
      await page.goto(`${BASE}/account/orders`);
      await page.waitForURL(/\/login\?next=%2Faccount%2Forders/);
      await ctx.close();
    });

    console.log('Email and password');
    let emailUid;
    await step('register creates the account, the profile and sends a verification email', async () => {
      const { ctx, page } = await fresh();
      await page.goto(`${BASE}/login?mode=register`);
      await page.fill('#rg-name', 'Auth Tester');
      await page.fill('#rg-email', EMAIL);
      await page.fill('#rg-pass', PASSWORD);
      await page.getByText('Email me about new collections').click();
      await page.getByRole('button', { name: 'Create account' }).click();
      await page.waitForURL(/\/account$/);
      emailUid = (await auth.getUserByEmail(EMAIL)).uid; created.add(emailUid);
      const prof = await profileOf(emailUid);
      expectEq(prof.name, 'Auth Tester', 'profile name');
      expectEq(prof.email, EMAIL, 'profile email');
      expectEq(prof.marketingConsent, true, 'marketing consent');
      await oob(EMAIL, 'VERIFY_EMAIL');
      await ctx.close();
    });
    await step('the verification link verifies the email', async () => {
      const [code] = await oob(EMAIL, 'VERIFY_EMAIL');
      const r = await fetch(code.oobLink); // the emulator applies the code when the link is opened
      if (!r.ok) throw new Error(`verify link ${r.status}`);
      expectEq((await auth.getUser(emailUid)).emailVerified, true, 'emailVerified');
    });
    await step('a wrong password is refused with a clear message', async () => {
      const { ctx, page } = await fresh();
      await page.goto(`${BASE}/login`);
      await page.fill('#li-email', EMAIL);
      await page.fill('#li-pass', 'not-the-password');
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.getByText('Email or password is incorrect.').waitFor();
      await ctx.close();
    });
    await step('password reset: the link sets a new password that then works', async () => {
      const { ctx, page } = await fresh();
      await page.goto(`${BASE}/login`);
      await page.getByRole('button', { name: 'Forgot password?' }).click();
      await page.fill('#rs-email', EMAIL);
      await page.getByRole('button', { name: 'Send reset link' }).click();
      await page.getByText('a reset link is on its way').waitFor();
      const [code] = await oob(EMAIL, 'PASSWORD_RESET');
      const r = await fetch(`${AUTH_EMU}/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=demo-key`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ oobCode: code.oobCode, newPassword: NEW_PASSWORD }),
      });
      if (!r.ok) throw new Error(`resetPassword ${r.status}`);
      await page.goto(`${BASE}/login?next=/account/profile`);
      await page.fill('#li-email', EMAIL);
      await page.fill('#li-pass', NEW_PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL(/\/account\/profile$/);
      await ctx.close();
    });
    await step('a customer cannot open the admin panel', async () => {
      const { ctx, page } = await fresh();
      await page.goto(`${BASE}/login?next=/admin`);
      await page.fill('#li-email', EMAIL);
      await page.fill('#li-pass', NEW_PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL(/\/admin$/);
      await page.getByRole('heading', { name: 'No admin access' }).waitFor();
      await ctx.close();
    });

    await step('the store owner can open the admin panel', async () => {
      const { ctx, page } = await fresh();
      await page.goto(`${BASE}/login?next=/admin`);
      await page.fill('#li-email', 'owner@dates.test');
      await page.fill('#li-pass', 'dates-owner-123');
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL(/\/admin$/);
      await page.getByRole('navigation', { name: 'Admin' }).first().waitFor();
      await ctx.close();
    });

    console.log('Mobile OTP');
    await step('phone OTP signs in and creates a profile with the number', async () => {
      const { ctx, page } = await fresh();
      await page.goto(`${BASE}/login`);
      await page.getByRole('tab', { name: 'Mobile OTP' }).click();
      await page.fill('#ph', PHONE10);
      await page.getByRole('button', { name: 'Send OTP' }).click();
      await page.locator('#otp').waitFor();
      const codes = await poll(() => emu('verificationCodes').then((r) => r.verificationCodes.filter((c) => c.phoneNumber === `+91${PHONE10}`)), (l) => l.length > 0);
      await page.fill('#otp', '000000');
      await page.getByRole('button', { name: 'Verify & sign in' }).click();
      await page.getByText('That code is not correct.').waitFor();
      await page.fill('#otp', codes.at(-1).code);
      await page.getByRole('button', { name: 'Verify & sign in' }).click();
      await page.waitForURL(/\/account$/);
      const uid = (await auth.getUserByPhoneNumber(`+91${PHONE10}`)).uid; created.add(uid);
      expectEq((await profileOf(uid)).phone, `+91${PHONE10}`, 'profile phone');
      await ctx.close();
    });

    console.log('Google');
    // The Google pop-up needs https://apis.google.com, even with the emulator. Where that host is blocked
    // (as in some sandboxes), sign in through the emulator's Google endpoint instead and check the same server path.
    const googleReachable = await fetch('https://apis.google.com/js/api.js', { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
    if (googleReachable) {
      await step('Google sign-in (pop-up) creates a profile', async () => {
        const { ctx, page } = await fresh();
        await page.goto(`${BASE}/login`);
        const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Continue with Google' }).click()]);
        await popup.waitForLoadState();
        await popup.getByText('Add new account').click();
        await popup.locator('#email-input').fill(GOOGLE_EMAIL);
        await popup.locator('#display-name-input').fill('Google Tester');
        await popup.getByText('Sign in with Google.com').click();
        await page.waitForURL(/\/account$/);
        const uid = (await auth.getUserByEmail(GOOGLE_EMAIL)).uid; created.add(uid);
        const prof = await profileOf(uid);
        expectEq(prof.email, GOOGLE_EMAIL, 'profile email');
        expectEq(prof.name, 'Google Tester', 'profile name from Google');
        expectEq(await uidOf(page), uid, 'signed-in uid');
        await ctx.close();
      });
    } else {
      console.log('  · apis.google.com is not reachable from here: the pop-up UI is skipped, the Google account path is tested directly');
      await step('a Google account gets a profile (emulator Google sign-in + the call the app makes)', async () => {
        const idToken = JSON.stringify({ sub: `g-${stamp}`, email: GOOGLE_EMAIL, email_verified: true, name: 'Google Tester' });
        const r = await fetch(`${AUTH_EMU}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`, requestUri: 'http://localhost', returnSecureToken: true }),
        }).then((x) => x.json());
        if (!r.idToken) throw new Error(`signInWithIdp: ${JSON.stringify(r).slice(0, 200)}`);
        created.add(r.localId);
        expectEq((await auth.getUser(r.localId)).providerData[0]?.providerId, 'google.com', 'provider');
        // exactly what Auth.tsx sends on a first Google sign-in: no name, consent false
        const call = await fetch(`http://127.0.0.1:5001/${PROJECT}/asia-south1/ensureProfile`, {
          method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${r.idToken}` }, body: JSON.stringify({ data: { marketingConsent: false } }),
        }).then((x) => x.json());
        expectEq(call.result?.created, true, 'ensureProfile created');
        const prof = await profileOf(r.localId);
        expectEq(prof.email, GOOGLE_EMAIL, 'profile email');
        expectEq(prof.name, 'Google Tester', 'profile name from Google');
      });
      await step('if the Google pop-up cannot load, the customer sees a clear message', async () => {
        const { ctx, page } = await fresh();
        await page.goto(`${BASE}/login`);
        await page.getByRole('button', { name: 'Continue with Google' }).click();
        await page.getByText('Sign-in could not start.').waitFor();
        await ctx.close();
      });
    }

    console.log(`\n${passed} checks passed`);
  } finally {
    await browser.close();
    for (const uid of created) {
      await auth.deleteUser(uid).catch(() => {});
      await db.collection('users').doc(uid).delete().catch(() => {});
    }
  }
}

main().then(() => process.exit(0), () => { console.error(`\nE2E failed after ${passed} passing checks`); process.exit(1); });
