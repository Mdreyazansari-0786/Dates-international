# DATES — Testing report (Phase 10)

Date: 2026-12-04. Everything here was run **locally**: Firebase emulators (project `demo-dates`), the seeded demo catalogue, and local test doubles for Razorpay and Shiprocket (`backend/scripts/mock-gateways.mjs`). Nothing here proves the real Razorpay, Shiprocket, Resend or Google Analytics accounts. Those checks are listed at the end and in [TESTING.md](TESTING.md).

How to re-run everything is in [§6](#6-how-to-re-run).

> **Newest results (2026-12-12):** 83 / 83 server tests, all 8 browser suites and the site audit, after the Shiprocket real-account changes. See [DATES_FINAL_FUNCTIONAL_AUDIT_REPORT.md, Re-audit 12 December 2026](DATES_FINAL_FUNCTIONAL_AUDIT_REPORT.md#re-audit-12-december-2026).
>
> **Earlier results (2026-12-08):** the functional audit re-ran every suite on the current code: 81 / 81 server tests, 8 browser suites including the new `e2e:orders` (23) and two new `e2e:defects` checks (22 in total), and the site audit. See [DATES_FINAL_FUNCTIONAL_AUDIT_REPORT.md §6](DATES_FINAL_FUNCTIONAL_AUDIT_REPORT.md#6-automated-test-results). The tables below are the Phase 10 run.

## 1. Summary

| Suite | Command | Result |
| --- | --- | --- |
| Integration (server, rules, payments, shipping, admin, extras) | `npm test` | ✅ 80 / 80 |
| Customer checkout flow | `npm run e2e` | ✅ 13 / 13 |
| Sign-in and accounts | `npm run e2e:auth` | ✅ 10 / 10 |
| Shipping (admin and customer) | `npm run e2e:shipping` | ✅ 6 / 6 |
| Admin panel | `npm run e2e:admin` | ✅ 24 / 24 |
| Phase 9 extras | `npm run e2e:extras` | ✅ 12 / 12 |
| **New:** full customer journey on a phone | `npm run e2e:journey` | ✅ 13 / 13 |
| **New:** site audit (links, images, layout, SEO, errors, accessibility) | `npm run audit:site` | ✅ no issues |
| Type check and production build | `npm run typecheck`, `npm run build` | ✅ |

**Overall: every automated check passes locally. The site is not production-ready**: real credentials, the real Firebase project, real prices and stock, and the manual checks in §5 are still needed.

## 2. Customer tests (master plan list)

| Plan item | Where it is tested | Result |
| --- | --- | --- |
| User registration | `e2e:auth` (email + verification, phone OTP, Google), `e2e:journey` (register on a phone) | ✅ |
| Login | `e2e:auth` (right and wrong password, reset), `e2e:journey` (sign out, sign in again) | ✅ |
| Product browsing | `e2e:journey` (Men → Hoodies, filters by colour and "On sale", clear filters, sort by price), `audit:site` (every page reachable from the homepage) | ✅ |
| Product search | `e2e:journey` (header search finds the product) | ✅ |
| Size and colour selection | `e2e` (stock per size), `e2e:journey` (each colour shows only its own sizes in stock; the bag keeps colour and size) | ✅ |
| Add to cart | `e2e`, `e2e:journey`; guest bag kept after sign-in (`e2e`) | ✅ |
| Coupon application | Valid code with the right discount (`e2e:journey`, WELCOME10 −₹250), invalid code refused (`e2e`), first-order-only refused on a second order (`e2e:journey`), server rules (integration) | ✅ |
| Checkout | `e2e`, `e2e:journey`: server totals, address saved, shipping and COD fee | ✅ |
| Razorpay test payment | `e2e` (success and failure with the local payment simulator); integration tests cover the plan's five cases | 🧪 test double only — real test mode needs the owner's keys |
| COD order | `e2e`, `e2e:journey` (order total, discount, coupon and reserved stock checked in the database) | ✅ |
| Order confirmation | `e2e`, `e2e:journey` (confirmation page shows the discount line), confirmation email (integration, log mode) | ✅ |
| Order tracking | `e2e:shipping` (courier, AWB, latest scan on a phone), `e2e:journey` (order progress in the account) | 🧪 test double |
| Return request | `e2e:extras` (request, approval, courier pickup, picked-up scan) | 🧪 test double |

## 3. Admin tests (master plan list)

All covered by `e2e:admin` (24 checks, list in [TESTING.md](TESTING.md)): products with colours and sizes, variants, stock, photo upload and colour tag, sale price on the storefront, inventory with a reason, orders and status changes, shipments and AWB, tracking, payments and failed attempts, partial Razorpay refund, flagged orders, returns and COD refund, category SEO, coupons, reviews and ratings, customers, dashboard and sales report, homepage banner and hero, media library. ✅ (Razorpay and Shiprocket parts against the test doubles.)

## 4. Final checks

| Check | How | Result |
| --- | --- | --- |
| Mobile, tablet and desktop layout | `audit:site` at 390 px, 768 px and 1280 px: no page wider than the screen | ✅ after fix 1 |
| Broken links | `audit:site` crawls every link from the homepage (79 pages incl. all products, categories, collections and help pages) plus cart, sign-in, search and 8 account pages; an unknown address shows the "not found" page | ✅ |
| Broken images | `audit:site`: every loaded image has data; every image has alt text | ✅ |
| Forms | Register, sign-in, reset, address, checkout, coupon, return request, review, contact form, admin forms (`e2e*` suites) | ✅ |
| Firebase rules | Integration tests: customers cannot write orders, payments, stock or coupons, or read other people's data; admin claims checked on the server | ✅ |
| Payment flow | Integration (five Razorpay cases) + `e2e` | 🧪 test double |
| Shipping flow | Integration + `e2e:shipping` | 🧪 test double |
| Error handling | `audit:site` reports any JavaScript error, console error or failed request on every page: none. Failure paths (payment failed, out of stock, wrong password, unserviceable PIN, courier outage) are in the suites | ✅ |
| SEO | `audit:site`: every indexable page has a title, description, canonical link and exactly one `<h1>`; account, cart and checkout are `noindex`. Product pages are served with meta tags and JSON-LD by the server. Lighthouse SEO 100 on the three pages measured | ✅ |
| Accessibility | `audit:site` runs axe-core (WCAG 2.1 A and AA) on every page at desktop width and on the homepage and a product page on a phone: no violations after fixes 2 and 3. Lighthouse accessibility 98–100 | ✅ automated only — no screen-reader test yet |
| Speed | Lighthouse, mobile (simulated mid-range phone, slow 4G), see below | 🟡 below target |

### Speed (Lighthouse, mobile)

Measured on the Firebase Hosting emulator with the production build, so the server rendering of product pages is included. Real numbers on the deployed site (CDN, warm functions) will differ and must be re-measured.

| Page | Performance | Accessibility | Best practices | SEO | Largest paint | Layout shift | Blocking time |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Homepage | 47 | 100 | 96 | 100 | 5.5 s | 0.001 | 630 ms |
| Category (`/shop/men`) | 62 | 98 | 96 | 100 | 5.8 s | 0.045 | 340 ms |
| Product page | 72 | 100 | 96 | 100 | 5.4 s | 0 | 270 ms |

Before the Phase 10 fixes: product page 48 (layout shift 0.30), category page 64, homepage could not be measured. The target in TESTING.md (performance 80 or more) is **not met yet**. The main remaining cost is the Firebase SDK (about 170 kB compressed) that category and home pages need before they can show products; see [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md#performance-measured-in-phase-10-see-project_statusmd-15).

Bundle after the fixes (compressed): main app 76 kB, Firebase 171 kB, animation library (GSAP) loads only on the homepage and About page, Firebase Storage only in the admin panel.

### Bugs found and fixed in Phase 10

1. **Account pages scrolled sideways on phones.** The account menu column did not shrink, so the page was about 760 px wide on a 390 px screen. Fixed in `AccountLayout.tsx`.
2. **Product cards read the name twice to screen readers**, and the photo link's name did not match its content (axe `label-content-name-mismatch`). The photo link is now hidden from screen readers and the keyboard (the title link is the one link), and "sold out" or "new" is read with the name.
3. **"Sold out" label contrast too low** (axe `color-contrast`). Darkened.
4. **Product page layout jumped when it loaded** (layout shift 0.30): the footer showed first and was pushed down. The main area now reserves the screen height.
5. **Fonts blocked the first paint** (loaded from Google Fonts). They are now served from the site itself (same Inter and Playfair Display, open licence).
6. **Product photo appeared late on product pages.** The server-rendered page now tells the browser to fetch the right-sized photo straight away, and shows a responsive picture before the app loads.
7. **Animation code loaded on every page.** Scroll reveals now use the browser's built-in animation instead of GSAP, the homepage is loaded on its own, and Firebase Storage (only used for uploads) moved to the admin panel's bundle.

Two failures in the full run were problems in the new tests, not the site, and were fixed in the tests: the sort check read the cards before the re-sorted list was drawn (it now waits for it, and compares the prices shown with the database), and the audit measured colour contrast while the "Our story" text was still fading in (it now waits for animations to finish; the text is 4.85:1 once shown, above the 4.5:1 minimum).

Found by the new journey test and recorded as a limitation (not fixed): a signed-in customer's bag is saved to the account a moment after adding an item; closing the tab within that moment can lose the item.

## 5. Not tested here

These need the owner's accounts or real devices:

- **Razorpay test mode**, **Shiprocket** (including return pickups), **Resend email delivery** and **Google Analytics**: step-by-step checklists in [TESTING.md](TESTING.md).
- **Safari on iPhone and Firefox.** The automated tests use Chromium. Check checkout and the Razorpay pop-up on a real iPhone.
- **Manual screen reader** (VoiceOver, TalkBack) and keyboard-only checkout.
- **Speed on the deployed site** (Lighthouse and Google Search Console's Core Web Vitals once there is traffic).
- **Load testing.** Not done; Firestore and Cloud Functions scale automatically, but rate limits and costs should be watched in the first weeks ([DEPLOYMENT.md §10](DEPLOYMENT.md)).

## 6. How to re-run

```bash
npm run mocks                       # terminal 1
npm test                            # integration tests in a fresh emulator
npm run emulators:fresh             # terminal 2
npm run seed && npm run dev         # terminal 3
npm run e2e && npm run e2e:auth && npm run e2e:shipping && npm run e2e:admin && npm run e2e:extras && npm run e2e:journey
npm run audit:site                  # writes audit-report.json
```

Run the seed again before each browser suite if a run fails half-way. Lighthouse: `npm run build`, start the emulators with `hosting` included, then run Lighthouse (mobile) against `http://127.0.0.1:5000`.
