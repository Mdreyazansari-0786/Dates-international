# DATES — Final technical and functional audit

**Date:** 2026-12-04 · **Code audited:** commit `caad2ca` (main), no changes made to the application during the audit.

> **Update, 2026-12-04 (after the audit):** defects O1–O4 are fixed and phone speed was improved. See [Post-audit fixes](#post-audit-fixes-2026-12-04) at the end. The sections below are the audit as it was carried out on `caad2ca`; statuses changed by the fixes are marked *(fixed)*.

## How this audit was done

Every result below comes from running the application during this audit, not from earlier reports or from reading code alone.

- **Environment:** Firebase emulators (Auth, Firestore, Functions, Storage) with project `demo-dates`, the seeded demo catalogue, the web app on Vite, and local stand-ins for Razorpay and Shiprocket (`backend/scripts/mock-gateways.mjs`). Browser: Chromium (Playwright), at 390 px (phone), 768 px (tablet) and 1280 px (desktop).
- **Full regression, run fresh:** `npm test` (80 server tests), `e2e` (13), `e2e:auth` (10), `e2e:shipping` (6), `e2e:admin` (24), `e2e:extras` (12), `e2e:journey` (13), `audit:site` (79 public + 8 account pages at three widths). **All passed.**
- **Extra audit checks written for this audit** (20 browser checks on top of the suites: every product photo, hero playback, category contents against the database, colour and size against stock, bag quantity and remove, wishlist, address validation, stock reserve and release, layouts). **20/20 passed** on the final run. These scripts are kept outside the repository (not committed).
- **Configuration inspected** for the real Firebase project and service keys (variable names only; no secret values were read out).
- **Not possible here:** real Razorpay, Shiprocket, email and Firebase accounts (no credentials), Safari/iPhone and Firefox, real phones.

## Summary

| # | Item | Status |
| --- | --- | --- |
| 1 | Real fashion model images integrated and loading | **WORKING AND TESTED** |
| 2 | Homepage hero video / 3D animation | **WORKING AND TESTED** (video; there is no 3D model animation, see notes) |
| 3 | Men, Women and Kids categories | **WORKING AND TESTED** (17 planned subcategories have no products yet and are hidden) |
| 4 | Product detail pages, size and colour selection | **WORKING AND TESTED** |
| 5 | Add to bag, remove, quantity, wishlist | **WORKING AND TESTED** (one unexplained failure, see open issue O3 — *(fixed)*: slow and failed connections now tested) |
| 6 | Checkout and address forms | **WORKING AND TESTED** (locally; real payment and courier steps under 8 and 9) |
| 7 | Firebase Authentication and Firestore connected | **BLOCKED BY MISSING CREDENTIALS OR ASSETS** — works on the emulators; no real Firebase project is connected |
| 8 | Razorpay payment integration implemented and tested | **BLOCKED BY MISSING CREDENTIALS OR ASSETS** — implemented and tested against a local stand-in only |
| 9 | Shiprocket integration implemented and tested | **BLOCKED BY MISSING CREDENTIALS OR ASSETS** — implemented and tested against a local stand-in only |
| 10 | Admin uploads product images and manages products | **WORKING AND TESTED** (Storage emulator) |
| 11 | Admin views and processes orders | **WORKING AND TESTED** (shipping and refund steps against the stand-ins) |
| 12 | Inventory updates correctly | **WORKING AND TESTED** |
| 13 | Mobile and desktop layouts | **PARTIALLY WORKING** — layouts are correct at all three widths, but the floating chat button covers three controls, and phone speed is below target. *(fixed: chat button tested at 390/768/1280 px; Lighthouse mobile now 81 / 81 / 89, see below. Still untested on real phones and Safari.)* |

**Overall:** the store works end to end on the local test setup. It is **not live and not production-ready**: no real Firebase project, payment, courier or email account is connected, prices, sizes and stock are placeholders, and three small defects need fixing first.

## Item by item

### 1. Real fashion model images — WORKING AND TESTED
- 32 product photos (men 16, women 9, kids 7) and 5 campaign stills, all supplied by DATES from the owner's Google Drive folder and listed in [IMAGE_LICENSES.md](IMAGE_LICENSES.md). They show people wearing DATES pieces (with the crest) and flat-lays; no stock or placeholder images remain.
- All 23 published products have at least one photo; **17 have an on-model photo, 6 are flat-lay only**.
- All 288 photo files (JPEG plus AVIF and WebP at 480–1600 px) return HTTP 200 with an image type.
- In the browser, the main photo decoded on **23 of 23** product pages; 123 homepage images decoded with none broken; the site audit found no broken image or missing alt text on 87 pages.
- Notes: product photos are bundled with the site (`frontend/public/images`); new products added in admin go to Firebase Storage. The `models/` folder is empty and `frontend/public/images/README.md` still says "Waiting for photos" (out of date).

### 2. Hero video / 3D animation — WORKING AND TESTED
- Desktop: `/videos/dates-hero.mp4` (H.264, 1280×720, 10 s, 1.8 MB) loads, plays (time advanced 3.5 s → 5.5 s) and fades in over the poster.
- Phone: the 540p encode (`dates-hero-mobile.mp4`, 0.85 MB) is chosen and plays.
- Pause and play buttons work; the film pauses when scrolled off-screen. With "reduce motion" it does not autoplay, the poster shows and a play button is offered.
- The four hero buttons open working pages: New Arrivals (13 products), Men (12), Women (7), Kids (5).
- Both video files decode fully (checked with ffmpeg). There is no WebM copy; H.264 MP4 plays in Chrome, Edge, Safari and Firefox.
- **There is no 3D model animation.** The earlier three.js mannequin hero was replaced by the campaign film in Phase 3. "3D" effects are a light tilt on product cards and category tiles (mouse only) and parallax. The tilt was not separately tested in this audit.

### 3. Men, Women and Kids — WORKING AND TESTED
- `/shop/men`, `/shop/women` and `/shop/kids` each show exactly the published products of that gender in active categories (compared with the database): men 11, women 7, kids 5 (plus one temporary audit test product).
- Every subcategory page shows exactly its products: Men — Hoodies 3, Jackets 5, Knitwear 1, Sweatshirts 1, Windcheaters 1; Women — Coats 2, Hoodies 2, Jackets 2, Knitwear 1; Kids — Hoodies 1, Jackets 3, Sweatshirts 1.
- Filters (colour, on sale) and sort were tested by `e2e:journey`.
- **Gap:** 17 subcategories in the master plan have no products or photos yet and are hidden, so no link leads to an empty page: Men — Shirts, T-shirts, Caps, Jeans, Pants; Women — Windcheaters, Shirts, T-shirts, Cord Sets, Jeans, Pants, Capri, Caps; Kids — T-shirts, Cord Sets, Jeans, Pants.
- **Defect:** the Kids page title reads "Kids's Clothing" (and "Kids's Jackets" etc.); the same wording is in the seeded SEO titles.

### 4. Product pages, size and colour — WORKING AND TESTED
- Choosing "Add to bag" without a size shows "Please choose a size."; with a size it adds the item and the bag count updates.
- Colour switching: every real product currently has **one colour only**, so a two-colour test product was added to the emulator data for this check. Switching colour changed the photo, and every size button matched the database stock for that colour (sold out shown as sold out, "only N left" for 1–3).
- Each demo product shows a "Demo listing" note saying price, sizes and stock are placeholders.

### 5. Bag and wishlist — WORKING AND TESTED
- Two items added; quantity + raised the subtotal by exactly one unit price (₹2,799) and − restored it; quantity stopped at the stock (2 of 2); the bag was kept after a page reload; Remove removed the line and the bag count dropped (3 → 1 items).
- "Move to wishlist", guest-to-account bag merge and the cart drawer are covered by the existing suites.
- Wishlist: a guest saved a coat from the category page (header count 1), signed in, found it under Account → Wishlist, and removed it.
- **Open issue O3:** in one of about 19 runs, the checkout page showed "Your bag is empty" for a signed-in customer whose bag had an item. It did not happen again in 15 repeated attempts designed to trigger it. Reading the code found a likely cause: if the live connection to the saved bag fails, the error is silently ignored and the bag looks empty until the page is reloaded. Not proven; recommended fix in the next steps.

### 6. Checkout and address forms — WORKING AND TESTED
- An invalid contact mobile number is reported first ("Please enter a valid 10-digit mobile number.").
- An empty delivery address flags 5 fields; an invalid mobile and PIN show "Enter a valid 10-digit Indian mobile number." and "Enter a valid 6-digit PIN code."
- A PIN the courier does not serve (990001, simulated) is refused and the order button stays disabled; a valid Mumbai PIN gives the server's total on the button ("Pay ₹2,799").
- Full checkouts (COD, prepaid success and failure, coupon, saved address) pass in `e2e` and `e2e:journey`. Prices come from the server, not the browser (integration tests).

### 7. Firebase Authentication and Firestore — BLOCKED BY MISSING CREDENTIALS OR ASSETS
- **Not connected to a real Firebase project.** There is no `.firebaserc`; the app is built with `VITE_USE_EMULATORS=true` and project `demo-dates`.
- On the emulators, everything works: `e2e:auth` (10 checks) covers email sign-up with verification, wrong password, password reset, phone OTP, Google sign-in, and the account and admin guards. Firestore reads and writes, security rules (customers cannot write orders, payments or stock, or read others' data) and the server functions are covered by the 80 server tests.
- Needed: a Firebase project on the Blaze plan, its web config, and deploy access.

### 8. Razorpay — BLOCKED BY MISSING CREDENTIALS OR ASSETS
- **Implemented:** server-created orders, signature check, webhooks (`payment.captured`, `order.paid`, refunds), failed and cancelled payments, retries, duplicate protection, refunds, reconciliation. The key secret is only on the server.
- **Tested only against the local stand-in:** 17 payment server tests (the plan's five cases), plus `e2e` (pay success and failure through the labelled local payment simulator) and `e2e:admin` (refund).
- **Never tested against real Razorpay** (no keys). The real test-mode checklist is in [TESTING.md](TESTING.md#razorpay-test-mode-phase-6-sign-off).

### 9. Shiprocket — BLOCKED BY MISSING CREDENTIALS OR ASSETS
- **Implemented:** sign-in, Ludhiana 141008 pickup, PIN serviceability and COD availability, courier rates, shipment and AWB, label, manifest, pickup, tracking webhook and sync job, cancel and re-create, RTO, and return pickups.
- **Tested only against the local stand-in:** 14 shipping server tests plus `e2e:shipping` (6), `e2e:admin` and `e2e:extras`.
- **Never tested against a real Shiprocket account.** The return-pickup request format in particular must be confirmed on the real account. The checklist is in [TESTING.md](TESTING.md#shiprocket-phase-7-sign-off).

### 10. Admin: product images and products — WORKING AND TESTED
- `e2e:admin`, run fresh, signs in as the owner, adds a product with colours and sizes, creates variants, sets stock, **uploads a real photo** (to the Storage emulator), sets its alt text and colour, edits the sale price and sees it on the storefront. It also edits category SEO and uses the Media page (lists the photo with its product, deletes an unused upload).
- Not tested here: uploads to a real Storage bucket.

### 11. Admin: orders — WORKING AND TESTED
- `e2e:admin` sees new orders, the ready-to-ship list, changes an order's status, creates a shipment and AWB, sees tracking move it to In transit, sees the payment and the failed attempt, refunds part of a prepaid order, resolves a flagged order, approves a return, receives it (restock) and records a COD refund. It also loads the dashboard and sales report.
- Courier and refund steps ran against the stand-ins (see 8 and 9).

### 12. Inventory — WORKING AND TESTED
- Audit check: a COD order for 2 units moved stock 25 → 23 in the database, with a `reserve` movement. The customer then cancelled from their account, and stock went back to 25 with a `release` movement.
- Server tests: no overselling when orders arrive at the same moment, stock released when unpaid orders expire, restock on returns and RTO, and only the server can change stock. The admin's manual stock change with a reason is covered by `e2e:admin`.

### 13. Mobile and desktop layouts — PARTIALLY WORKING
- **Working:**
  - `audit:site` found no page wider than the screen at 390, 768 or 1280 px, on 79 public and 8 account pages.
  - Screenshots of home, category, product and bag at phone and desktop width look correct.
  - Automated accessibility rules pass, and there were no JavaScript errors.
- **Defect: the floating help-chat button covers controls when the page opens:**
  - the hero's **Kids** button on phones (42% covered)
  - the hero's **pause** button on desktop (39%)
  - the **Check** button for the PIN code on desktop product pages (39%)
- **Phone speed is below target:** Lighthouse mobile scores are homepage 47, category 62 and product 72, against a target of 80 (measured in Phase 10, locally).
- Not tested: Safari on iPhone, Firefox, real devices, tablets in landscape, screen readers.

## Defects found in this audit

| Ref | Defect | Severity |
| --- | --- | --- |
| O1 | Floating chat button covers the hero Kids button (phone), the hero pause button and the PIN "Check" button (desktop) | Medium — **fixed** |
| O2 | "Kids's Clothing" / "Kids's Jackets" page titles and SEO titles | Low — **fixed** |
| O3 | Signed-in bag showed empty at checkout once in ~19 runs; a failed bag connection is silently ignored | Medium (not reproduced) — **fixed** |
| O4 | Out-of-date docs: TESTING.md still mentions a "3D hero"; `frontend/public/images/README.md` says "Waiting for photos" | Low — **fixed** |

## Missing features and missing inputs

**Needs the owner (cannot be done in code):**
1. A real Firebase project (Blaze plan) and deploy access. Nothing is deployed yet.
2. Razorpay test keys and webhook secret, then live keys.
3. Shiprocket account, with the Ludhiana 141008 pickup location and webhook.
4. Email: a Resend API key, a verified sending domain, and the store alert address.
5. The domain name.
6. Real prices, sizes and stock for every product (all current values are placeholders and labelled "Demo listing").
7. Products and photos for the 17 hidden subcategories (shirts, T-shirts, jeans, pants, caps, cord sets, capri, women's windcheaters).
8. More photos: 6 products have no on-model photo, and every product exists in one colour only.
9. Business details for GST invoices (GSTIN, HSN codes), and review of the privacy, terms and returns pages.
10. Optional: a Google Analytics 4 measurement ID.

**Development work still open:**
- ~~Fix O1–O4.~~ Done (see Post-audit fixes).
- ~~Phone speed (target Lighthouse 80).~~ Reached on the local test setup (81 / 81 / 89); re-measure on the deployed site. Pre-rendered category pages would make the category page more robust (it ranged 77–81).
- App Check (protection against scripted abuse of the database and functions) is not wired yet.
- Testing on Safari/iPhone, Firefox and real Android phones, and a manual screen-reader pass.

## Recommended next steps (in order)

1. ~~**Fix the audit defects (no credentials needed, about half a day):**~~ **Done** (see Post-audit fixes):
   - move the chat button so it never covers page controls (O1);
   - fix the "Kids's" wording (O2);
   - make the signed-in bag wait for the saved bag and show a retry message if loading fails, instead of looking empty (O3);
   - correct the two out-of-date docs (O4).

   Add these checks to the automated suites and re-run everything.
2. **Create the Firebase project** (Blaze plan, region asia-south1) and give deploy access through the environment's secure settings, not in chat. Deploy a staging copy with emulators off and run the after-deploy smoke test in [DEPLOYMENT.md](DEPLOYMENT.md). Bootstrap the owner admin account.
3. **Razorpay test mode:** add the test keys and webhook secret, then run the five-case checklist on staging.
4. **Shiprocket:** connect the account and run the 11-step checklist, including a real return pickup.
5. **Email:** connect Resend with the domain and check every email in Gmail and Outlook.
6. **Real catalogue:** enter real prices, sizes and stock in Admin, upload the remaining photos, add products for the hidden subcategories, then remove the demo catalogue (`npm run seed -- --purge-demo`).
7. **Re-measure phone speed on staging** (Lighthouse mobile) and compare with the local figures below.
8. **Device testing** (iPhone Safari, Android Chrome, Firefox) and a screen-reader pass; legal and GST review.
9. **Go live:** switch Razorpay to live keys, final smoke test, set up monitoring and backups ([DEPLOYMENT.md §10](DEPLOYMENT.md)).

## Post-audit fixes (2026-12-04)

Commits `c61ca0a` and `f4c4391` on main. Same test setup as the audit (emulators, seeded demo catalogue, local Razorpay/Shiprocket stand-ins, Chromium). The design was not changed beyond what each fix needed.

### Defects fixed

| Ref | What was wrong | What changed | How it is tested |
| --- | --- | --- | --- |
| O1 | The floating help-chat button covered the hero Kids button, the hero pause button and the PIN "Check" button | The button checks its corner against every button, link and form field on the page. While it would cover one, it slides out of the way; it comes back when the spot has been clear for 250 ms. It never hides while the chat is open or while it has keyboard focus. Distance from the edges respects the iPhone safe area. A **Chat with us** link in the footer opens the chat from any page, so it is always reachable. The first check runs once the page has loaded. | `e2e:defects`: 8 pages × 5 scroll positions at 390, 768 and 1280 px, no control covered, ≥12 px from the edges; chat opens from the button and from the footer |
| O2 | "Kids's Clothing", "Kids's Jackets" | One English possessive rule (`shared/text.ts`, also used by the seed): "Kids' …", "Men's …", "Women's …" in headings, page titles and stored SEO text | `e2e:defects`: headings, `<title>`, meta tags, and every stored category's SEO fields |
| O3 | The signed-in bag could look empty if the saved bag was slow or failed to load | The bag now has three states: loading, ready, error. Only a snapshot confirmed by the server counts as loaded (an offline cache answer is ignored). After 12 s without one it shows **"We couldn't load your saved bag"** with **Try again**, which restarts the connection. Bag page, drawer and checkout show the state and keep checkout disabled until the bag is confirmed; placing an order also checks it. Changes made while loading are kept and applied on top of the saved bag. The guest bag is merged in one database transaction and its id is recorded (`carts.mergedGuests`, allowed by the rules), so it can never be added twice. A failed save no longer copies the bag into the guest bag (which could later merge back as duplicates). | `e2e:defects`: guest merge without duplicates; no second merge; reload and navigation; slow connection (6 s delay) shows "loading", never "empty", checkout blocked; a change made while loading is saved; failed connection shows the error with retry on the bag and on checkout (no pay button), and retry recovers. Rules test for `mergedGuests`. |
| O4 | TESTING.md described a 3D hero; images README said "Waiting for photos" | Both rewritten: campaign film (desktop and phone encodes, poster), real photo counts per folder, the AVIF/WebP sizes and where admin uploads go | `e2e:defects`: no 3D claims; README counts match the folders; both video files exist |

### Phone speed

What was slowing phones down (from the Lighthouse traces and a CPU profile) and what changed:

- **Animation library (GSAP)** used about 13 s of CPU time on the homepage in the throttled test. Removed: the same effects are now CSS (hero entrance, clip-path reveal, scroll drift). Scroll-linked drift uses CSS scroll-driven animations; browsers without them (Firefox, older Safari) show the image still.
- **The full Firebase SDK (575 KB) loaded before anything appeared.** The public catalogue is now read with Firestore *lite*. The full SDK loads on demand: at once for anyone who has signed in on that browser before and on the bag, checkout, account, login and admin pages; otherwise on the visitor's first tap or scroll, or 8 s after load.
- **Hero:** the poster is now a responsive AVIF/WebP image, preloaded on the homepage and loaded eagerly (it is the largest element). The 0.8 MB film is requested only on the first interaction or 2.5 s after load; the poster covers until then.
- **Fonts:** only the Latin subset of Inter is loaded. The rupee sign alone had triggered an extra 83 KB font file; it now uses the device's own font.
- Smaller fixes: WebP logo (33 KB → 8 KB), one shared price formatter instead of one per price, fewer re-renders of every product card when sign-in finishes, a hidden "Products" heading for screen readers on listing pages.

**Lighthouse mobile scores.** Lighthouse 12 (its default mobile emulation and simulated slow 4G), headless Chromium, against the Firebase Hosting emulator serving the production build (`npm run build`) with the seeded catalogue, on this development container. Before = one run on commit `56361f4` (the audited code); after = three runs on the fixed code. These are local figures; the deployed site will differ (real network, CDN, real function cold starts).

| Page | Before | After: performance (3 runs) | After: FCP / LCP / TBT (median run) | Accessibility, best practices, SEO |
| --- | --- | --- | --- | --- |
| Home `/` | 53 | **81** (80, 82, 81) | 2.2 s / 4.0 s / 220 ms | 100 / 100 / 100 |
| Category `/shop/men` | 79 | **81** (81, 81, 77) | 2.2 s / 4.4 s / 130 ms | 100 / 100 / 100 |
| Product `/product/heritage-varsity-jacket-men` | 62 | **89** (90, 89, 88) | 1.7 s / 3.5 s / 120 ms | 100 / 100 / 100 |

The target of 80 is met on the median for all three pages; the category page dipped to 77 in one of three runs, so it sits close to the line. Its largest image can only be requested after the product list has loaded, which pre-rendering category pages would solve.

### Tests run after the fixes

| Suite | Result |
| --- | --- |
| `npm run typecheck` (web and functions) | Pass |
| `npm run build` | Pass |
| Server, rules and integration tests (`test:int`) | **81 / 81** (one new rules test for `mergedGuests`) |
| `e2e` | 13 / 13 |
| `e2e:auth` | 10 / 10 |
| `e2e:shipping` | 6 / 6 |
| `e2e:admin` | 24 / 24 |
| `e2e:extras` | 12 / 12 after updating one step: the help-chat check failed on the first run because the floating button now correctly stays out of the way of the hero buttons, so the test opens the chat from the footer link instead |
| `e2e:journey` | 13 / 13 |
| `e2e:defects` (new) | **20 / 20** |
| `audit:site` | **Pass.** 79 public pages at phone, tablet and desktop width and 8 account pages at phone and desktop width: no issues found. The first run after the fixes hung on the homepage because the audit script waited for the new scroll-linked animations to "finish", which they never do (they follow the scroll position). The script now waits only for time-based animations, for at most 3 seconds, and the rerun completed. |

### Still open
- Everything under *Missing features and missing inputs* that needs the owner: real Firebase project, Razorpay and Shiprocket accounts, email provider, domain, real catalogue, GST details.
- Not tested: Safari on iPhone, Firefox, real Android phones, a screen-reader pass.
- A customer who signed in **before** this release and returns without signing in again could, on their first visit only, briefly see the browser's guest bag before their saved bag loads (on their first tap or scroll). After that the browser remembers they have signed in and the saved bag always loads first.
- Header search suggestions include words with no matching products yet (e.g. "Jeans", "Dresses").
- App Check is not wired.

### Files changed
- **Defect fixes:** `frontend/src/components/ChatWidget.tsx`, `Footer.tsx`, `CartSyncNotice.tsx` (new), `CartDrawer.tsx`; `frontend/src/context/Cart.tsx`; `frontend/src/pages/Cart.tsx`, `Checkout.tsx`, `Shop.tsx`; `shared/text.ts` (new), `shared/index.ts`; `backend/scripts/seed.mjs`; `backend/firestore.rules`; `backend/functions/test/integration/rules.test.ts`; `docs/TESTING.md`; `frontend/public/images/README.md`.
- **Speed:** `frontend/src/hero/Hero.tsx`, `frontend/src/index.css`, `frontend/src/fonts.css` (new), `frontend/src/main.tsx`, `frontend/index.html`, `frontend/vite.config.ts`, `frontend/package.json` (GSAP removed); `frontend/src/lib/motion.ts`, `components/motion/Parallax.tsx`, `ClipReveal.tsx`; `frontend/src/lib/app.ts`, `db-lite.ts`, `env.ts`, `errors.ts`, `idle.ts`, `session.ts` (all new), `firebase.ts`, `catalog.ts`, `api.ts`; `frontend/src/context/Auth.tsx`, `Wishlist.tsx`; `shared/pricing.ts`; `components/Header.tsx`, `media/BrandMark.tsx`, `Listing.tsx`; imports moved to `env`/`errors` in `Layout`, `Newsletter`, `Seo`, `Home`, `Product`, `Login`, `Help`, account pages, `razorpay.ts`, `storage.ts`, `usePayment.tsx`.
- **Tests:** `tests/e2e/e2e-defects.mjs` (new, `npm run e2e:defects`), `tests/e2e/e2e-extras.mjs`, `tests/e2e/audit-site.mjs` (waits only for time-based animations, since scroll-driven ones never finish).
- **Docs:** `README.md`, `docs/ARCHITECTURE.md`, `SCHEMA.md`, `INSTALL.md`, `DEPLOYMENT.md`, `PROJECT_STATUS.md`, this report.
