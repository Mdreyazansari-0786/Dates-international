# Architecture

```
Browser (React SPA, Firebase JS SDK)
  │  reads: products, variants, categories, settings, own orders / profile (Firestore rules)
  │  writes: own profile fields, own cart & wishlist, review/return requests via callables
  ▼
Firebase Hosting ──► /product/**, /sitemap.xml, /robots.txt ──► SEO functions
  │
Cloud Functions (asia-south1, Node 22)
  ├─ callables: pricing, orders, payments, returns, admin actions
  ├─ webhooks:  razorpayWebhook (HMAC), shiprocketWebhook (token)
  ├─ triggers:  onOrderWritten (emails, counters), onReviewWritten (ratings), onVariantWritten (stock totals)
  └─ schedules: expirePendingOrders (10 min), abandonedCartRecovery (30 min), lowStockDigest (daily 09:00 IST)
  │
  ├─► Razorpay API (orders, payments, refunds)
  ├─► Shiprocket API (serviceability, orders, AWB, label, manifest, pickup, tracking)
  └─► Email provider (Resend; or "log" mode that records without sending)
```

## Conventions
- **Money** is stored as integer **paise** everywhere (`149900` = ₹1,499). **Time** is epoch milliseconds.
- `shared/` is imported by both web and functions: types, `computePricing`, coupon maths, the order-status machine, and validation regexes. Server and client can therefore never disagree on maths, and the server is always the one that decides.

## Data model (Firestore)

| Collection | Written by | Notes |
| --- | --- | --- |
| `products` | admin (rules) | `published`, `gender`, `categoryId`, `price`/`salePrice`, `images[]`, `colours[]`, `sizes[]`, flags (`newArrival`, `featured`, `bestSeller`), `tags`, SEO fields. `ratingAvg`/`ratingCount`/`totalStock`/`soldCount` are **function-only**. |
| `productVariants` | admin creates; **stock only via `adminAdjustStock` / orders** | Doc id = SKU. `size`, `colour`, `stock`, `active`. |
| `inventoryMovements` | functions | Audit trail: reserve, release, adjust, return, rto. |
| `categories`, `settings/site` | admin | Settings drive shipping fees, COD fee and limit, return window, low-stock threshold, homepage copy, SEO defaults. |
| `coupons` | admin | Hidden from customers; validated only on the server. |
| `users/{uid}` | owner (limited fields) | Name, phone, addresses, marketing consent. |
| `carts/{uid}`, `wishlists/{uid}` | owner | Rules enforce shape, size and a ±2 min `updatedAt`. Server-owned fields (`convertedAt`, `recoverySentAt`) cannot be changed by the client. |
| `orders` | **functions only** | Customer can read their own. Items are price-snapshotted at purchase. Has `statusHistory[]`, `paymentStatus`, `shipment`, `idempotencyKey`. |
| `payments`, `paymentAttempts`, `refunds` | functions only | Raw gateway references, never card data. |
| `shipments` | functions only | AWB, courier, label/manifest URLs, tracking events. |
| `returns` | customer request via callable; admin workflow | |
| `reviews` | customer via callable; admin moderates | Public only when `approved`. Verified-purchase flag. |
| `notifications` | functions | Email log per order/user with `sent`/`skipped`/`failed` status and a dedupe key. |
| `abandonedCarts`, `newsletter`, `supportTickets`, `adminUsers`, `webhookEvents` | functions | Admin-readable. |

## Order and payment flow
1. **Quote**: `quoteOrder` prices the bag from the database (never from the client) and applies the coupon and shipping/COD rules.
2. **Create**: `createOrder` runs in a single Firestore transaction. It re-prices, checks and **reserves stock** for each variant (oversell-safe), records inventory movements, snapshots items, and clears the cart. The **idempotency key** makes double-clicks and retries return the same order.
   - COD → status `cod_confirmed` (subject to the COD max value and courier COD availability).
   - Online → status `placed` / `paymentStatus: pending`, plus a **Razorpay order created server-side** for the exact server total.
3. **Pay**: Razorpay Checkout runs in the browser. The browser then calls `verifyPayment`, which checks the **HMAC signature with the key secret** and then **fetches the payment from Razorpay** to confirm it is `captured` for the right order and amount. Only then is the order marked `payment_confirmed`.
4. **Webhook**: `razorpayWebhook` verifies the `X-Razorpay-Signature` HMAC and de-duplicates by event id. It applies `payment.captured`/`order.paid`, `payment.failed` and `refund.processed`/`refund.failed`. This covers customers who close the tab after paying.
5. **Expiry**: unpaid online orders expire after 30 minutes and their stock is released. Before expiring, the job **reconciles with Razorpay**, so a payment captured late still confirms the order.
6. **Refunds** are created by admins (`adminRefund`) through the Razorpay refunds API. They can be partial, are capped at the amount still refundable, and are updated by webhook.

The status machine lives in `shared/orderStatus.ts` (`ORDER_TRANSITIONS`). Every status change goes through `transitionOrder`, which rejects illegal jumps and appends to `statusHistory`.

## Shipping flow (Shiprocket)
- `checkServiceability` asks Shiprocket for couriers from pickup PIN **141008** to the customer PIN. It returns serviceability, COD availability, express availability and the fastest ETA.
- Admin → order → **Create shipment**: creates the Shiprocket order and shipment, assigns an AWB (auto or chosen courier), and stores the tracking URL. Then **Label**, **Manifest**, **Schedule pickup**, **Track** and **Cancel**.
- `shiprocketWebhook` (authenticated by the `x-api-key` token) maps courier statuses onto order statuses, moving **forward only**. On delivery it marks COD as collected. "RTO delivered" restocks once.
- The provider sits behind an interface (`functions/src/lib/shipping.ts`), so another aggregator can be added later.

## Security model
- **Admin = Firebase custom claim** `admin: true` (and `owner: true` for the store owner). Every admin callable calls `requireAdmin` on the server. Firestore and Storage rules check `request.auth.token.admin`. The UI check is only a convenience. Only the owner can grant or revoke admin (`setAdminRole`).
- Customers cannot write orders, payments, refunds, shipments, stock, coupons or system counters (rules tests cover this).
- Secrets (`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, Shiprocket credentials, `EMAIL_API_KEY`) are **Cloud Functions secrets** (Secret Manager). Nothing secret is in `VITE_*` variables or in the repository.
- No card data ever touches DATES servers (Razorpay Checkout is hosted).
- Inputs are validated with zod on every callable. CSV exports neutralise spreadsheet formulas. Emails escape customer-supplied text.
- `devTools` and the mock gateways only work under the emulator (`FUNCTIONS_EMULATOR === 'true'` plus the `MOCK_*` variables).

## Frontend notes
- Routes: `/`, `/shop/:gender/:sub?`, `/collections/:slug`, `/search`, `/product/:slug`, `/cart`, `/checkout`, `/order/:id/confirmation`, `/account/*`, `/help/*`, `/about`, `/login`, `/admin/*` (lazy).
- **3D hero**: React Three Fiber scene with three procedurally modelled mannequins (men, women, kids) on lit podiums. It has an intro dolly, pointer parallax and a scroll-linked camera, and hovering or clicking a figure opens that collection. It is not loaded on phones, with reduced motion, data saver, low memory or no WebGL; those visitors get a three-panel editorial fallback. three.js is code-split, so it costs nothing on those devices.
- SEO: per-page `<title>`/meta/canonical (React 19 head hoisting), Product + Breadcrumb JSON-LD, server-rendered meta for `/product/*` via the `seoProduct` function, plus `sitemap.xml` and `robots.txt`.
