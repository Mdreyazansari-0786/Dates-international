# DATES: complete website audit (functional)

December 2026. Phase 1 of the functional audit: what the site contains, how an order moves through it, and what was wrong when the audit started. The repairs, test results and go-live list are in [DATES_FINAL_FUNCTIONAL_AUDIT_REPORT.md](DATES_FINAL_FUNCTIONAL_AUDIT_REPORT.md).

Git checkpoint before any audit change: commit `f466fb0` (local tag `checkpoint-pre-functional-audit`).

## 1. What the site is made of

| Layer | Technology | Where |
| --- | --- | --- |
| Storefront and admin panel | React 19, TypeScript, Tailwind 4, Vite, React Router 7 | `frontend/` |
| Sign-in | Firebase Authentication: email and password, Google, phone OTP | Firebase project |
| Database | Cloud Firestore, protected by security rules | `backend/firestore.rules`, `backend/firestore.indexes.json` |
| Backend | 44 Cloud Functions (Node 22, region asia-south1): checkout, payments, shipping, admin, emails, SEO | `backend/functions/src/` |
| Payments | Razorpay Orders API, Checkout pop-up, signature check, webhooks, refunds | `backend/functions/src/lib/razorpay.ts` |
| Shipping | Shiprocket: PIN-code check, courier rates, shipment and AWB, label, pickup, tracking, returns | `backend/functions/src/lib/shipping.ts`, `shipments.ts` |
| Email | Resend (logged instead of sent until a key is set) | `backend/functions/src/lib/email.ts` |
| Test doubles | Dummy Razorpay (port 7071) and Shiprocket (port 7072) | `backend/scripts/mock-gateways.mjs` |

### Two ways the backend runs
- **Test environment (offline):** Firebase emulators with a fake project, the dummy Razorpay and Shiprocket, seeded demo data. Used by every automated test.
- **Spark setup (the owner's computer):** real Authentication and Firestore in the owner's Firebase project, and the Cloud Functions running on the owner's computer through the Functions emulator (`npm run backend:local`), because the free Spark plan cannot deploy functions. Payments use Razorpay Test Mode, shipping uses the dummy Shiprocket.

## 2. Pages and features

| Area | Pages / screens | Server functions behind them |
| --- | --- | --- |
| Homepage | Hero film with call to action, collection bands, new in, featured, best sellers, newsletter | `subscribeNewsletter` |
| Catalogue | `/shop/:gender`, `/shop/:gender/:sub`, `/collections/:slug`, `/search`, filters and sorting | Firestore reads (published products only) |
| Product page | Gallery, colour and size (per-size stock), quantity, add to bag, wishlist, reviews, delivery check | `checkServiceability`, `submitReview` |
| Bag | `/cart` and the bag drawer, guest bag in the browser, saved bag for signed-in customers | Firestore `carts/{uid}` |
| Sign-in | `/login`: register, sign in, Google, phone OTP, password reset, email verification | `ensureProfile` |
| Checkout | `/checkout`: contact, saved or new address, PIN-code check, standard or express delivery, coupon, COD or online payment, server-priced totals | `quoteOrder`, `validateCoupon`, `createOrder`, `verifyPayment`, `retryPayment` |
| After the order | `/order/:id/confirmation`, Account → Orders, order page with progress, tracking, cancel, complete payment, return request, invoice | `cancelMyOrder`, `requestReturn` |
| Account | Overview, orders, returns, wishlist, addresses, profile, reviews, notifications | `ensureProfile`, `unsubscribe` |
| Help | Help pages, contact form, rule-based help chat | `contactSupport`, `supportChat` |
| Admin | Dashboard, orders (status, refunds, attention flags), shipping, payments, products and variants, inventory, categories, coupons, customers, returns, reviews, media, reports, support, settings | `admin*` functions, `salesReport`, `adminShipping*` |
| Background jobs (deployed only) | Order emails, stock totals, ratings, abandoned-cart and low-stock emails, unpaid-order expiry, shipment sync | `onOrderWritten`, `expirePendingOrders`, `syncShipments`, … |

## 3. How an order moves (traced in the code)

1. **Bag.** Guests keep the bag in the browser. On sign-in it is merged once into `carts/{uid}`; later changes are written there.
2. **Price check.** Checkout calls `quoteOrder` with the bag, coupon, delivery and payment choice. The server reads current prices, stock and the coupon from the database and returns the totals. The browser never supplies a price.
3. **Delivery check.** `checkServiceability` asks Shiprocket (dummy in testing) whether the PIN code is served, whether COD is possible and whether express is available.
4. **Place order.** `createOrder` takes an idempotency key (a double click or a network retry returns the same order), validates the address, checks delivery again, and in one transaction re-prices the bag, reserves stock, records the coupon use, writes the order and clears the saved bag.
   - **COD:** the order becomes `cod_confirmed` / `cod_pending` at once.
   - **Online:** the order stays `placed` / `pending`; the server creates a Razorpay order and the pop-up opens.
5. **Payment.** `verifyPayment` checks the HMAC signature and asks Razorpay for the payment, then marks the order paid (`payment_confirmed`). A failed or closed payment leaves the order unpaid; **Complete payment** on the order page retries with the same Razorpay order. Webhooks confirm payments when the browser never returns (deployed backend only).
6. **Unpaid orders.** After 30 minutes `expirePendingOrders` re-checks Razorpay, marks the order `payment_failed` and returns the stock and coupon use.
7. **Fulfilment.** Admin moves the order through processing and packed, creates the shipment and AWB; courier events move it to shipped and delivered. The customer can cancel before dispatch (stock and coupon use come back; a paid order is flagged for refund).

## 4. Findings when the audit started

Severity: **Critical** blocks ordering; **High** loses money, stock or orders; **Medium** wrong behaviour in a realistic case; **Low** confusing message or missing convenience.

| # | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| F1 | Critical | On the owner's computer every backend call failed: the admin Dashboard showed `internal [0]`, checkout showed `internal [0]` and then `deadline-exceeded`, the PIN-code check gave no answer and express showed as unavailable. No order could be placed. | Owner's screenshots; `backend:doctor` on the owner's computer showed the backend running with no functions loaded. Root cause in the final report, section 2. |
| F2 | High | Nothing told the owner *why* the local backend failed. When a function cannot finish (for example a database call that cannot authenticate and keeps retrying), the Functions emulator stops it at 60 s and answers without CORS headers, so the browser only sees `internal [0]`; past 70 s the browser gives up with `deadline-exceeded`. The real error appears only in the backend terminal, if at all. | Reproduced here: a local backend without credentials failed the PIN-code check with HTTP 500 after 8.8 s ("Could not refresh access token"). The owner's screenshots show the longer variant (no answer at all). |
| F3 | High | The query that expires unpaid orders (`status == placed` and `createdAt <` cutoff) had no composite index. On a deployed backend that job would fail every 10 minutes, so stock held by abandoned online orders would never come back. The emulators do not enforce indexes, so no test could catch it. | `checkout.ts` `expirePendingOrdersNow`; `firestore.indexes.json` had only `status ASC, createdAt DESC`. |
| F4 | Medium | Same class: the abandoned-cart email job queries orders by `userId ==` and `createdAt >=` with no matching index. | `background.ts` `runAbandonedCartRecovery`. |
| F5 | High (Spark) | In the Spark setup, scheduled jobs never run, so unpaid online orders held their stock until someone expired them by hand. | Functions emulator ignores `onSchedule` functions. |
| F6 | Medium | Calls to Razorpay, Shiprocket and Resend had no time limit: a slow provider held the customer's request until the 60 s function limit. | `fetch` without `signal` in the three clients. |
| F7 | Medium | The checkout button stayed active while the total was being recalculated (after changing coupon, delivery or payment method) and after a failed price check, so a customer could confirm a total that was out of date. The server re-prices every order, so the amount charged was never wrong, but the total on the button could differ from the order. | `Checkout.tsx`: button enabled whenever an older quote existed. |
| F8 | Medium | A signed-in customer's bag change was lost if the page reloaded before the save reached the server (the Firestore cache lives in memory). Found by the new order-flow test: an item added just before a page load was missing. | Reproduced with writes held back for 4 s: saved total 5 instead of 6. |
| F9 | Low | `deadline-exceeded` had no readable message, and the admin Dashboard error had no way to retry. | `errors.ts`, `Dashboard.tsx`. |
| F10 | Test gap | No automated test covered the whole order lifecycle in one run: several products and quantities, PIN-code rules, a failed price check, a double click, admin status change, customer cancellation, prepaid close / fail / retry / abandon, and checkout after signing out. | `tests/e2e/`. |

### Checked and found correct
- Prices, discounts, shipping, COD fee, stock and payment status are decided on the server; values sent by the browser are ignored (server tests cover tampered prices, totals and statuses).
- Stock is reserved in a transaction and cannot be oversold by concurrent checkouts.
- `createOrder` is idempotent; `verifyPayment` and webhooks confirm a payment exactly once and refuse bad signatures.
- Security rules: customers cannot write orders, payments, stock or coupons, or read other customers' data; admin access needs both the `admin` claim and an `adminUsers` record.
- Secrets (Razorpay key secret, webhook secret, Shiprocket login, email key) live only in backend secrets; the frontend's `VITE_` variables hold only public Firebase config and switches.
- Every frontend query and every other backend query has the composite index it needs.
