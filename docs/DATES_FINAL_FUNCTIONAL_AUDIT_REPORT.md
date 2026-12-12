# DATES: final functional audit report

December 2026. Covers the order-flow repair and the full functional check of the storefront, checkout, payments, shipping and admin panel. The inventory and the list of problems found at the start are in [COMPLETE_WEBSITE_AUDIT.md](COMPLETE_WEBSITE_AUDIT.md).

**Status words.** **PASS**: tested here and works. **PARTIAL**: works, with a stated gap. **BLOCKED**: cannot be tested or finished without something only the store owner can provide (credentials, a paid plan, their own computer). **FAIL**: tested and does not work.

**Where things were tested.** All tests ran in the offline test environment: Firebase emulators with a test project, the dummy Razorpay and dummy Shiprocket, demo data, Chromium. No real payment credentials were used and no real money moved. The owner's own Firebase project was **not** accessed from here, so the Spark setup on the owner's computer has to be confirmed there (section 2).

This is not a claim that the store is ready for real customers: see sections 12–14.

> **Update, 12 December 2026.** On the owner's computer the Spark backend's self-test now passes and a Razorpay **Test Mode** payment went through with the order shown as Paid (owner's report and screenshot). Every automated suite was re-run, and the backend was prepared for the owner's real Shiprocket account. See [Re-audit, 12 December 2026](#re-audit-12-december-2026).

## Summary

| Acceptance criterion | Result |
| --- | --- |
| A customer can place a test COD order | **PASS** in the test environment. **BLOCKED** on the owner's computer until the backend self-test passes there (section 2) |
| A customer can complete the prepaid flow with the local test adapter | **PASS** (success, failure, closed window, retry, abandoned order) |
| The order is saved correctly | **PASS**, checked field by field in the database |
| It appears in the customer's order history and the admin panel | **PASS** |
| Stock and totals are correct | **PASS** (reserve, cancel, expiry, double click, server prices) |
| Cart, address, coupon and checkout features work | **PASS** |
| Existing features still work | **PASS**: all 8 browser suites, 81 server tests, site audit |
| All critical automated tests pass | **PASS** (section 6) |
| No critical console errors | **PASS** (every browser suite fails on page errors; site audit checks console errors on every page) |

## 1. Initial issues found

| # | Severity | Issue | Status now |
| --- | --- | --- | --- |
| F1 | Critical | On the owner's computer, checkout and the admin Dashboard failed with `internal [0]` and `deadline-exceeded`; no order could be placed | Cause found: the backend's functions did not load there. The exact load error is printed by the updated `backend:local` (section 2) |
| F2 | High | No way to see why the local backend failed; the browser only showed `internal [0]` | Fixed: self-test, `npm run backend:doctor`, readable messages |
| F3 | High | Missing database index for the unpaid-order expiry job: on a deployed backend it would fail, and abandoned online orders would hold stock for ever | Fixed (index added) |
| F4 | Medium | Missing database index for the abandoned-cart email job | Fixed (index added) |
| F5 | High (Spark) | Scheduled jobs never run in the Spark setup, so unpaid orders held stock until expired by hand | Fixed: the local backend runs the expiry and shipment sync on a timer |
| F6 | Medium | No time limit on Razorpay, Shiprocket and Resend calls | Fixed: 15–20 s limits |
| F7 | Medium | Checkout button active while the total was out of date or the price check had failed | Fixed |
| F8 | Medium | A bag change was lost if the page reloaded before it was saved | Fixed |
| F9 | Low | No message for `deadline-exceeded`; no retry on the Dashboard error | Fixed |
| F10 | Test gap | No end-to-end test of the whole order lifecycle | Fixed: `npm run e2e:orders` (23 checks) |

Details and evidence for each: [COMPLETE_WEBSITE_AUDIT.md §4](COMPLETE_WEBSITE_AUDIT.md#4-findings-when-the-audit-started).

## 2. Root cause of the failed order placement

**What the owner saw.** Admin Dashboard: `internal [0]`. Checkout (Navy Fur-Hood Parka, coupon applied, PIN 110059): `internal [0]`, later `deadline-exceeded`. The **Pay** button stayed grey, no "We deliver to…" line appeared for the PIN code, and express showed as unavailable.

**What those messages mean.** Every one of these screens calls a function in the local backend (`npm run backend:local`). In the Firebase SDK, `internal` with status `[0]` means the browser got *no readable answer*: the backend answered without CORS headers, or not at all. `deadline-exceeded` means no answer within the SDK's 70 s.

**Root cause (found with `npm run backend:doctor` on the owner's computer, 8 December).** The backend was running, but **none of its functions had loaded**. Every call, including the doctor's own checks, was answered "Function … does not exist, valid functions are:" with an empty list (HTTP 404, no CORS headers), which the browser reports as `internal [0]`. Before serving, the Functions emulator runs the functions' code once to list them. If that fails (an error while the code loads, or more than 10 s on a slow first start), it prints `Failed to load function definition from source`, still says "All emulators ready!", and serves no functions. The storefront and checkout code were not at fault: the same checkout passes every test here, and the order button was grey because no server price arrived.

**What is confirmed and what is not.**
- Confirmed on the owner's computer: no functions loaded (doctor output).
- Not yet known: *why* the code did not load there. The reason is printed in the backend terminal. Here the code loads in about 0.3 s under Node 22. The owner's computer runs Node 26, which could not be tested here.
- An earlier guess (the backend unable to read Firestore for lack of credentials) also produces `internal [0]`, and the self-test still checks for it. It was not the cause this time.
- The earlier `deadline-exceeded` is not explained by functions that fail to load (those fail at once). It was probably from a different start of the backend.

**What was changed so this cannot stay hidden.**
- `npm run backend:local` allows 2 minutes instead of 10 s for loading the code, watches for the load failure, and then prints `✖ Self-test FAILED: the backend started, but none of its functions loaded`, with the error the code threw, the Node version and a fix. Tested here with a deliberate load error.
- After a successful load it tests the database and prints `✓ Self-test passed … using <credentials>`, or the database error and its fix.
- `npm run backend:doctor` checks each layer: frontend settings, backend settings, backend running, functions loaded, database, browser connection (CORS), dummy Shiprocket, and a real PIN-code check.
- Calls to outside services now time out after 15–20 s instead of hanging.
- The browser shows readable messages that point to the backend terminal.

**Owner's next step:** see "Exact actions" at the end.

## 3. Files repaired

| File | Change |
| --- | --- |
| `backend/functions/src/dev.ts` | `devTools?job=ping`: database self-test with a 20 s limit; reports which credentials the backend uses (emulator only) |
| `backend/scripts/local-backend.mjs` | Self-test after start; runs the unpaid-order expiry (every 10 min) and shipment sync (every 3 h) while open |
| `backend/scripts/backend-doctor.mjs` (new) | `npm run backend:doctor` layer-by-layer check with a fix for each failure |
| `backend/functions/src/lib/razorpay.ts`, `lib/shipping.ts`, `lib/email.ts` | Time limits on outside calls (20 s, 20 s, 15 s) |
| `backend/firestore.indexes.json` | Orders indexes: `status + createdAt ↑` (expiry), `userId + createdAt ↑` (abandoned-cart job) |
| `frontend/src/pages/Checkout.tsx` | Order button waits until the server has priced the current bag, coupon, delivery and payment choice; "Calculating / Updating your total…"; failed price check shows the reason with **Try again** |
| `frontend/src/context/Cart.tsx` | Bag changes survive a reload: each change is remembered in the tab until saved; on the next load only changes the server never received are replayed, never twice |
| `frontend/src/lib/errors.ts` | Readable messages for "backend did not answer" and `deadline-exceeded` |
| `frontend/src/admin/Dashboard.tsx` | **Try again** on the error |
| `tests/e2e/e2e-order-flow.mjs` (new), `tests/e2e/e2e-defects.mjs` | 23 new lifecycle checks; 2 new bag-reload checks |
| `package.json` | `backend:doctor`, `e2e:orders` scripts |
| `backend/README.md`, `docs/TESTING.md`, `docs/KNOWN_LIMITATIONS.md` | Self-test, doctor, timed jobs, troubleshooting rows for `internal [0]` / `deadline-exceeded`, new tests, Spark security note |

No prices, sizes, stock, product data or designs were changed. No security rule was loosened.

## 4. Features tested

**Journey A (COD), signed in, several products:** add two products (one twice) as a guest → change quantities, remove and re-add → sign in at checkout (bag kept) → PIN-code rules → coupon → reload → place order (double click) → database check → confirmation → Account → Orders → admin sees it and sets Processing → customer sees Processing → customer cancels → stock and coupon use return.

**Journey B (prepaid with the local payment simulator):** pay → close the window → order unpaid, stock held → retry → payment fails → still unpaid → **Complete payment** → success verified by the server → one paid order, stock taken once. Plus an abandoned online order released by the 30-minute expiry.

**Journey C (edge cases):**

| Case | Where tested | Result |
| --- | --- | --- |
| Invalid coupon | `e2e` ("an invalid coupon is rejected by the server"); `e2e:journey` (first-order coupon refused on a second order) | PASS |
| Invalid / unserviceable PIN code | `e2e:orders` (990001 blocks the order; 980001 turns COD off) | PASS |
| Out of stock | `e2e` (sold-out size, quantity capped, stock drops while in the bag blocks checkout); server tests (concurrent last unit) | PASS |
| Invalid size | `e2e` (sold-out size cannot be added or switched to); server tests (disabled sizes, mismatched variants refused) | PASS |
| Several products and quantities | `e2e:orders` | PASS |
| Refresh during checkout | `e2e:orders` (bag and coupon kept); `e2e:defects` (change in flight during reload kept once) | PASS |
| Double click on Place order | `e2e:orders` (exactly one order); server tests (idempotency key) | PASS |
| Network / API failure | `e2e:orders` (price check aborted → button off → Try again); `e2e:defects` (bag connection slow or failed) | PASS |
| Signed out during the session | `e2e:orders` (checkout asks to sign in; no order created) | PASS |
| Bag kept after signing in | `e2e:orders`, `e2e`, `e2e:defects` (merged once, never twice) | PASS |
| Order cancellation | `e2e:orders` (customer); `e2e:admin` (admin); server tests | PASS |

## 5. Working features

| Area | Result | Notes |
| --- | --- | --- |
| Homepage, catalogue, filters, sorting, search | PASS | `e2e:journey`, site audit |
| Product page: colours, per-size stock, quantity, wishlist, reviews | PASS | `e2e`, `e2e:extras` |
| Bag (guest and signed in, merge, reload, slow or failed connection) | PASS | `e2e:defects`, `e2e:orders` |
| Sign-up, verification, sign-in, reset, Google, phone OTP | PASS (emulator) | `e2e:auth`. Real SMS and Google on the real domain: BLOCKED (section 14) |
| Addresses (saved at checkout, reused) | PASS | `e2e`, `e2e:orders` |
| Checkout: server prices, coupon, delivery check, COD rules, express | PASS | Real Shiprocket answers: BLOCKED (section 14) |
| COD orders | PASS | Section 7 |
| Online payment (Razorpay) | PASS with the simulator | Real Razorpay Test Mode: BLOCKED (section 13) |
| Order history, order page, tracking, cancel, return request, invoice | PASS | Invoice lacks GSTIN until business details are given |
| Admin: dashboard, orders, shipping, payments, refunds, products, inventory, coupons, returns, reviews, customers, media, reports, settings | PASS | `e2e:admin` (24 checks). Photo upload on Spark: BLOCKED (needs Blaze) |
| Emails | PARTIAL | Written and logged; not sent until a Resend key is set |
| Help chat, contact form, newsletter, unsubscribe, analytics consent | PASS | `e2e:extras` |
| Spark setup on the owner's computer | BLOCKED | Waiting for the self-test result there (section 2) |

## 6. Automated test results

All on the final code, in the test environment.

| Command | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm test` (server integration tests on the emulators) | **81 / 81** PASS |
| `npm run build` | PASS (one existing warning: a lazy-loaded chunk over 500 kB) |
| `npm run e2e` | 13 / 13 PASS |
| `npm run e2e:auth` | 10 / 10 PASS |
| `npm run e2e:shipping` | 6 / 6 PASS |
| `npm run e2e:admin` | 24 / 24 PASS |
| `npm run e2e:extras` | 12 / 12 PASS |
| `npm run e2e:journey` | 13 / 13 PASS |
| `npm run e2e:defects` | **22 / 22** PASS (2 new) |
| `npm run e2e:orders` (new) | **23 / 23** PASS, on several runs |
| `npm run audit:site` | PASS: 79 public pages at 390, 768 and 1280 px plus 8 account pages, no issues |

During the audit, `e2e:orders` failed once: an item added just before a page load was missing (F8). The bag fix and two new `e2e:defects` checks came out of that. Before the fix, the new check failed (saved total 5, expected 6); after the fix it passes. The local self-test and `backend:doctor` were checked here against a backend with no credentials. They report the failure, the credentials in use and the fix.

## 7. COD order result

**PASS (test environment).** One order for two products (₹1,200 × 2 and ₹900) with a ₹100 coupon, to PIN 141002, placed with a double click. Database check:
- exactly one order;
- item prices from the database;
- subtotal ₹3,300, discount ₹100, shipping ₹0 (free over ₹1,999), COD fee ₹49, total ₹3,249;
- `paymentMethod: cod`, `paymentStatus: cod_pending`, `status: cod_confirmed`;
- PIN code and coupon stored;
- coupon use counted once;
- stock reserved (5 → 3 and 3 → 2).

The confirmation page shows the order number and total. Cancelling returns the stock (back to 5 and 3) and the coupon use.

**On the owner's computer: BLOCKED** until the backend self-test passes there.

## 8. Prepaid test adapter results

The local payment simulator stands in for the Razorpay pop-up. The result still goes through the real server checks: HMAC signature and a lookup at the (dummy) gateway. The browser cannot mark an order paid.

| Case | Result |
| --- | --- |
| Close the window without paying | PASS: order stays **Awaiting payment** (`placed` / `pending`), stock held, `?payment=dismissed` |
| Payment fails | PASS: still unpaid and open for retry; the failed attempt is recorded (server tests; shown on Admin → Payments in `e2e:admin`) |
| Retry succeeds | PASS: verified by the server, `payment_confirmed` / `paid`; one order; stock taken once |
| Abandoned for 30 minutes | PASS: expiry marks it `payment_failed` and returns the stock |
| Tampered signature, double verify, duplicate webhook, wrong amount | PASS (server tests) |

Real Razorpay Test Mode: **BLOCKED** (section 13).

## 9. Admin order verification

**PASS.** In a separate browser session the store owner:
- finds the new order in Admin → Orders;
- opens it and sets **Processing** ("Status set to Processing");
- the customer's order page then shows Processing.

`e2e:admin` (24 checks) also covers:
- shipments and AWB, tracking, payments and failed attempts;
- partial refund through Razorpay, flagged orders;
- returns with restock, COD refund records;
- coupons, reviews, customers, dashboard and sales report, media, homepage content.

## 10. Security review

| Check | Result |
| --- | --- |
| Prices, discounts, shipping, COD fee, totals, stock and payment status decided on the server; browser values ignored | PASS (server tests send tampered prices, totals and statuses) |
| Order marked paid only after signature check and gateway lookup | PASS |
| Customers cannot write orders, payments, stock or coupons, or read other customers' orders or bags | PASS (rules tests) |
| Admin actions need the `admin` claim and an `adminUsers` record, checked in rules and functions | PASS |
| Secrets (Razorpay key secret and webhook secret, Shiprocket login, email key) only in backend secrets; `VITE_` variables hold only public config | PASS |
| No secrets or the owner's project id in the repository | PASS (checked before each commit) |
| Payment simulator can never appear in production (needs emulators and the `rzp_test_emulator` key) | PASS |
| `devTools` refuses every request outside the emulator | PASS |
| Rate limits on checkout, coupon, PIN check, cancel, support and newsletter | PASS |
| No security rule loosened during the audit | PASS |
| **Spark setup:** the Functions emulator accepts sign-in tokens without checking their signature and uses the project's admin access. It listens only on the owner's computer | PARTIAL: inherent to the Spark workaround. Run it only while testing; never expose port 5001. Fixed by deploying on Blaze |
| App Check (only the real site may call the backend) | BLOCKED: needs the real project and a reCAPTCHA Enterprise key |

## 11. Mobile and desktop results

| Check | Result |
| --- | --- |
| Site audit at 390 px (phone), 768 px (tablet) and 1280 px (desktop): broken links or images, sideways scrolling, JavaScript and console errors, SEO basics, axe-core WCAG 2.1 A/AA | PASS: no issues |
| Whole customer journey on a 390 px phone (`e2e:journey`) | PASS |
| Help-chat button never covers a control at all three widths (`e2e:defects`) | PASS |
| Order flow and admin at 1280 px | PASS |
| Safari (iPhone), Firefox, real devices, 320 px phones | Not tested here: check checkout and the Razorpay pop-up on a real iPhone before launch |

## 12. Remaining backend deployment requirements

1. Upgrade the Firebase project to **Blaze** (pay as you go, with a free monthly allowance). Without it, functions cannot be deployed and the store works only on the owner's computer.
2. Set the backend secrets with `firebase functions:secrets:set`: Razorpay key secret and webhook secret, Shiprocket login, email key. Never put them in the frontend.
3. Set the backend settings: `RAZORPAY_KEY_ID`, `SITE_URL`, `EMAIL_PROVIDER=resend`, `EMAIL_FROM`, `ADMIN_ALERT_EMAIL`, `SHIPROCKET_PICKUP_LOCATION`.
4. `npm run deploy:rules` (rules and the two new indexes; wait for Firestore → Indexes to finish building), then deploy functions and hosting ([DEPLOYMENT.md](DEPLOYMENT.md)).
5. Remove `VITE_LOCAL_BACKEND=true` from the frontend settings before building for production.
6. Domain, DNS and Firebase authorised domain; App Check.
7. Run the manual pre-launch checklist in [TESTING.md](TESTING.md) on the deployed site.

## 13. Remaining Razorpay activation requirements

| Step | Status |
| --- | --- |
| Test Mode keys (Key Id in `backend/functions/.env.<project-id>`, Key Secret in `backend/functions/.secret.local`, never in chat or the frontend) | BLOCKED: owner action |
| Test payments with real Razorpay Test Mode on the Spark setup (success with UPI `success@razorpay`, failure with `failure@razorpay`, closed window) | BLOCKED: needs the keys and a working local backend |
| Webhook URL and webhook secret | BLOCKED: needs the deployed backend (Blaze); Razorpay cannot reach a computer |
| KYC and Live keys | BLOCKED: owner's Razorpay account |
| Live sign-off (a small real payment and refund) | BLOCKED until all of the above |

## 14. Other blocked integrations

| Integration | What is needed |
| --- | --- |
| Shiprocket (real) | API user email and password, exact pickup-address nickname for the Ludhiana 141008 warehouse, webhook token. Until then the dummy Shiprocket answers |
| Email (Resend) | API key and a verified sending domain; admin alert email |
| Admin photo and video upload | Cloud Storage (Blaze) |
| Phone OTP by real SMS | Blaze; test numbers work meanwhile |
| Order and refund emails, sold counts, rating and stock totals, abandoned-cart and low-stock emails, Razorpay and Shiprocket webhooks | Deployed backend (Blaze) |
| GST invoice details, legal pages, real prices and stock | Business details (legal name, address, GSTIN, HSN codes), reviewed legal text, real catalogue data. Demo products are labelled `isDemo` |
| Google Analytics, social links | Optional; off until entered in Admin |

Full list: [PENDING_CREDENTIALS.md](PENDING_CREDENTIALS.md).

## Exact actions for the owner

**Now, to place orders on your computer (Spark):**
1. `git pull`
2. `npm run deploy:rules` (adds the two new indexes)
3. Terminal 1: set `$env:GOOGLE_APPLICATION_CREDENTIALS` to your key file, then `npm run backend:local`. Wait for the self-test line.
   - `✓ Self-test passed`: go to step 5.
   - `✖ Self-test FAILED`: do what the line under it says (usually: the key path is wrong or not set in *this* terminal), restart, and if it still fails, go to step 4.
4. Terminal 3: `npm run backend:doctor`, and send a screenshot of the ✓ / ✖ lines. They contain no secrets. Never paste the key file or the Razorpay secret.
5. Terminal 2: `npm run dev`, then place a Cash on Delivery order.
6. For online payments in Test Mode: Razorpay Test Key Id into `backend/functions/.env.<project-id>`, Key Secret into `backend/functions/.secret.local`, restart Terminal 1.

**To go live:**
1. Blaze plan for the Firebase project.
2. Razorpay: KYC, Live Key Id and Key Secret, webhook secret.
3. Shiprocket: API user email and password, pickup nickname, webhook token.
4. Resend: API key and verified domain; the admin alert email address.
5. Domain name and DNS access.
6. Business details (legal name, address, GSTIN, HSN codes, support phone and email), reviewed legal pages, real prices, sizes and stock.
7. reCAPTCHA Enterprise key for App Check.
8. Deploy following [DEPLOYMENT.md](DEPLOYMENT.md), then run the manual checklist in [TESTING.md](TESTING.md).

## Re-audit, 12 December 2026

After the owner connected Razorpay Test Mode and created a Shiprocket account.

### What the owner confirmed on their computer
- `npm run backend:local`: **✓ Self-test passed** against the owner's real Firebase project (screenshot).
- Razorpay Test Mode: checkout → **Pay online** → Razorpay window → the order shows **Paid** (owner's report). Not observed from here: this environment cannot reach the owner's project or Razorpay.

### Automated results (offline test environment, after the changes below)

| Check | Result |
| --- | --- |
| Typecheck (frontend + functions) and production build | PASS |
| Server and rules tests (`npm test`) | **83 / 83** (81 before, plus 2 new Shiprocket tests) |
| `e2e:auth` | 10 / 10 |
| `e2e:admin` | 24 / 24 |
| `e2e:journey` | 13 / 13 |
| `e2e:defects` | 22 / 22 |
| `e2e` (shopping) | 13 / 13 |
| `e2e:orders` | 23 / 23 |
| `e2e:shipping` | 6 / 6 |
| `e2e:extras` | 12 / 12 |
| `audit:site` | No issues found (79 public pages on phone, tablet and desktop, plus 8 account pages) |

Nothing was found broken.

### Dependency check (`npm audit`)
- Code that runs on the live site or the server: **0** known problems in the backend and the root scripts.
- Frontend: 4 reports, all one advisory in `@grpc/grpc-js`, pulled in by the Firebase SDK (`firebase` 12). That package is used only when the SDK runs under Node; the browser build talks to Firestore over HTTPS without it, so the website is not exposed. The fix needs Firebase SDK 13, a major upgrade, so it is left for a planned upgrade rather than done blind.
- Development tools only (Firebase CLI, test runners): 14 moderate/high reports in the root and 4 in the functions folder. These never ship to visitors.

### Shiprocket: ready for the owner's real account
Shiprocket shipping (couriers and rates, shipment and AWB, label, pickup, manifest, tracking, cancellation, returns) was already built and tested against the dummy API. Changes made so the real account works from the Spark setup:

| Change | Why |
| --- | --- |
| The cached Shiprocket login token is tied to the API address and API user (a hash only) | The token from the dummy API was cached in the owner's real Firestore; after switching to the real account it would have been sent to Shiprocket once and rejected |
| "AWB not assigned" now shows Shiprocket's reason (`awb_assign_error`), such as a low wallet balance | Before, the admin only saw "no AWB returned" |
| `npm run backend:local` says which Shiprocket it uses, spots the dummy login left in `.secret.local`, and on start signs in to the real account and checks the pickup address nickname and PIN | A wrong login or nickname now shows at start-up instead of as a failed PIN check or shipment later |
| `devTools?job=shiprocket` (emulator only): the check behind the line above; returns names, cities and PIN codes only | Used by `backend:local`; refuses requests outside the emulator |
| `backend:doctor` hints mention the real account | They only described the dummy |
| Admin order page: buttons in working order **Label → Request pickup → Manifest**, with a one-line hint | Shiprocket builds the manifest from scheduled pickups |
| The gold "Test setup" bar no longer says "dummy courier" | It would be wrong once the real account is connected |
| Owner guide: [backend/README.md, Phase 4](../backend/README.md#phase-4-your-real-shiprocket-account) | Step-by-step PowerShell setup, expected messages, fixes |

**Not verified from here:** Shiprocket's API documentation and API could not be reached from this environment, so the request and response fields stay as implemented earlier and are checked on the first real shipment. In particular: the **COD amount** Shiprocket shows for a COD order must equal our order total (Phase 4.6 asks the owner to compare before shipping more COD orders), and the return-pickup fields (see [TESTING.md § Shiprocket](TESTING.md#shiprocket-phase-7-sign-off), check 10).

**Limits on Spark with the real account:** tracking webhooks cannot reach the owner's computer, so tracking is fetched every 3 hours while `backend:local` runs (and by **Refresh tracking**); return pickups are marked *Picked up* / *Received* by hand; shipped and delivered emails need Blaze.

