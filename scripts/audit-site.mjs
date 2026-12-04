#!/usr/bin/env node
/**
 * Phase 10 site audit: crawls every page reachable from the homepage (plus cart, sign-in, search and the signed-in
 * account pages) at phone (390 px), tablet (768 px) and desktop (1280 px) width and reports:
 *   - broken links (pages that render "not found") and broken or missing images
 *   - sideways scrolling (page wider than the screen)
 *   - JavaScript errors, console errors and failed requests
 *   - SEO basics: title, meta description, canonical link, exactly one <h1>, image alt text
 *   - accessibility: axe-core WCAG 2.1 A/AA rules (every page at desktop width; homepage and a product page on a phone)
 *
 *   needs: emulators, `npm run seed`, `npm run dev` (port 5173)
 *   run:   npm run audit:site          → writes audit-report.json and prints a summary; exits 1 on any problem
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5173';
const MAX_PAGES = Number(process.env.AUDIT_MAX_PAGES || 150);
const VIEWPORTS = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true }, desktop: { width: 1280, height: 900 } };
const TABLET = { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true };
const PRIVATE = ['/account', '/account/orders', '/account/returns', '/account/wishlist', '/account/addresses', '/account/profile', '/account/reviews', '/account/notifications'];
const EXTRA = ['/cart', '/login', '/login?mode=register', '/search?q=jacket', '/this-page-does-not-exist'];
// Pages that must say "not found" (checked separately, not reported as broken)
const EXPECT_404 = new Set(['/this-page-does-not-exist']);

const issues = [];
const add = (page, vp, kind, detail) => issues.push({ page, vp, kind, detail });

async function settle(page) {
  await page.waitForLoadState('load');
  await page.waitForTimeout(900);
  // scroll through the page so lazy images and reveal animations load
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += Math.max(400, innerHeight * 0.8)) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    scrollTo(0, document.body.scrollHeight); await new Promise((r) => setTimeout(r, 400)); scrollTo(0, 0);
    // let fade-in reveals finish, or contrast is measured on half-transparent text. Skipped: endless loops (the marquee)
    // and scroll-driven animations (parallax, hero drift), which follow the scroll position and never "finish".
    const timed = document.getAnimations().filter((a) => a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.race([Promise.all(timed.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 3000))]);
  });
  await page.waitForTimeout(500);
}

async function checkPage(page, path, vp, { axe }) {
  const errors = [];
  const onConsole = (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)}`); };
  const onPageErr = (e) => errors.push(`exception: ${e.message.slice(0, 200)}`);
  const onResp = (r) => { const u = r.url(); if (r.status() >= 400 && !u.includes('/google.firestore') && !u.includes('identitytoolkit')) errors.push(`HTTP ${r.status()}: ${u.slice(0, 160)}`); };
  page.on('console', onConsole); page.on('pageerror', onPageErr); page.on('response', onResp);
  try {
    await page.goto(`${BASE}${path}`);
    await settle(page);
    const info = await page.evaluate(() => {
      const meta = (n) => document.querySelector(`meta[name="${n}"]`)?.getAttribute('content') ?? null;
      const imgs = [...document.images].filter((i) => i.getBoundingClientRect().width > 0 || i.loading !== 'lazy');
      return {
        notFound: document.title.startsWith('Page not found'),
        title: document.title,
        description: meta('description'),
        robots: meta('robots'),
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
        h1: document.querySelectorAll('h1').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        wide: [...document.querySelectorAll('body *')].filter((el) => { const r = el.getBoundingClientRect(); return r.right > document.documentElement.clientWidth + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed' && !el.closest('[class*="overflow-x-auto"],[class*="overflow-hidden"],[class*="overflow-x-hidden"]'); }).slice(0, 3).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 3).join('.')}`),
        brokenImages: imgs.filter((i) => i.complete && i.naturalWidth === 0 && i.currentSrc).map((i) => i.currentSrc).slice(0, 5),
        noAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.currentSrc || i.src).slice(0, 5),
        links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
      };
    });
    if (info.notFound && !EXPECT_404.has(path)) add(path, vp, 'broken-link', 'page renders "not found"');
    if (EXPECT_404.has(path) && !info.notFound) add(path, vp, 'missing-404', 'unknown URL does not show the not-found page');
    if (info.overflow > 1) add(path, vp, 'sideways-scroll', `${info.overflow}px wider than the screen; widest: ${info.wide.join(', ') || 'n/a'}`);
    for (const src of info.brokenImages) add(path, vp, 'broken-image', src);
    for (const src of info.noAlt) add(path, vp, 'image-no-alt', src);
    if (vp === 'desktop' && !info.notFound) {
      const indexable = !(info.robots ?? '').includes('noindex');
      if (!info.title || info.title === 'DATES') add(path, vp, 'seo', `weak title "${info.title}"`);
      if (indexable && !info.description) add(path, vp, 'seo', 'no meta description');
      if (indexable && !info.canonical) add(path, vp, 'seo', 'no canonical link');
      if (info.h1 !== 1) add(path, vp, 'seo', `${info.h1} <h1> elements`);
    }
    for (const e of errors) add(path, vp, 'error', e);
    if (axe) {
      await page.addScriptTag({ content: AXE });
      const res = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], resultTypes: ['violations'] })).violations
        .map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) })));
      for (const v of res) add(path, vp, 'a11y', `${v.impact} · ${v.id}: ${v.help} — ${v.nodes.join(' | ')}`);
    }
    return info.links;
  } finally {
    page.off('console', onConsole); page.off('pageerror', onPageErr); page.off('response', onResp);
  }
}

const internal = (href) => {
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return null;
  const u = new URL(href, BASE);
  if (u.origin !== new URL(BASE).origin) return null;
  if (u.pathname.startsWith('/admin')) return null; // the admin panel is checked by e2e:admin
  return u.pathname + u.search;
};

async function signIn(page) {
  await page.goto(`${BASE}/login?next=/account`);
  await page.fill('#li-email', 'customer@dates.test');
  await page.fill('#li-pass', 'dates-customer-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((u) => u.pathname === '/account');
}

async function main() {
  const browser = await chromium.launch();
  try {
    // 1. Crawl (desktop) from the homepage
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    const queue = ['/', ...EXTRA];
    const seen = new Set(queue);
    const pages = [];
    while (queue.length && pages.length < MAX_PAGES) {
      const path = queue.shift();
      pages.push(path);
      const links = await checkPage(page, path, 'desktop', { axe: true });
      for (const h of links) { const p = internal(h); if (p && !seen.has(p) && !p.startsWith('/account')) { seen.add(p); queue.push(p); } }
    }
    await ctx.close();
    // 2. The same pages at phone width
    const pctx = await browser.newContext(VIEWPORTS.phone);
    const pp = await pctx.newPage();
    pp.setDefaultTimeout(20000);
    for (const path of pages) await checkPage(pp, path, 'phone', { axe: path === '/' || path.startsWith('/product/') && path === pages.find((x) => x.startsWith('/product/')) });
    // 2b. ... and at tablet width (layout checks only)
    const tctx = await browser.newContext(TABLET);
    const tp = await tctx.newPage();
    tp.setDefaultTimeout(20000);
    for (const path of pages) await checkPage(tp, path, 'tablet', { axe: false });
    await tctx.close();
    // 3. Signed-in account pages at both widths
    for (const [vp, opts] of Object.entries(VIEWPORTS)) {
      const c = await browser.newContext(opts);
      const p = await c.newPage();
      p.setDefaultTimeout(20000);
      await signIn(p);
      for (const path of PRIVATE) await checkPage(p, path, vp, { axe: vp === 'desktop' });
      await c.close();
    }
    await pctx.close();

    writeFileSync('audit-report.json', JSON.stringify({ base: BASE, pages: [...pages, ...PRIVATE], issues }, null, 2));
    const byKind = issues.reduce((m, i) => ((m[i.kind] = (m[i.kind] ?? 0) + 1), m), {});
    console.log(`Checked ${pages.length} public pages (phone, tablet, desktop) + ${PRIVATE.length} account pages (phone, desktop).`);
    console.log(issues.length ? `Issues: ${JSON.stringify(byKind)}` : 'No issues found.');
    const uniq = new Map();
    for (const i of issues) { const k = `${i.kind}|${i.detail.replace(/\/product\/[^ ]+/, '/product/…')}`; if (!uniq.has(k)) uniq.set(k, { ...i, n: 0 }); uniq.get(k).n++; }
    for (const i of uniq.values()) console.log(`  [${i.kind}] ${i.detail}  — e.g. ${i.page} (${i.vp})${i.n > 1 ? ` ×${i.n}` : ''}`);
    process.exitCode = issues.length ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
