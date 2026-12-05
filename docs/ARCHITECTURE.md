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
  ├─ webhooks:  razorpayWebhook (HMAC), courierWebhook (Shiprocket, token)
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

Full field-level schema, the mapping to the master plan's collection names, and the access table: **[SCHEMA.md](SCHEMA.md)**.

| Collection | Written by | Notes |
| --- | --- | --- |
| `products` | admin (rules) | `published`, `gender`, `categoryId`, `price`/`salePrice`, `images[]`, `colours[]`, `sizes[]`, flags (`newArrival`, `featured`, `bestSeller`), `tags`, SEO fields. `ratingAvg`/`ratingCount`/`totalStock`/`soldCount` are **function-only**. |
| `productVariants` | admin creates; **stock only via `adminAdjustStock` / orders** | Doc id = SKU. `size`, `colour`, `stock`, `active`. |
| `inventoryMovements` | functions | Audit trail: reserve, release, adjust, return, rto. |
| `categories`, `settings/site` | admin | Settings drive shipping fees, COD fee and limit, return window, low-stock threshold, homepage copy, SEO defaults. |
| `coupons` | admin | Hidden from customers; validated only on the server. |
| `users/{uid}` | owner (limited fields) | Name, phone, addresses, marketing consent. |
| `carts/{uid}`, `wishlists/{uid}` | owner | Rules enforce shape, size, a ±2 min `updatedAt` and a short `mergedGuests` list. Server-owned fields (`convertedAt`, `recoverySentAt`) cannot be changed by the client. |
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
3. **Pay**: Razorpay Checkout runs in the browser. The browser then calls `verifyPayment`, which checks the **HMAC signature with the key secret** and then **fetches the payment from Razorpay** to confirm it belongs to the order. An `authorized` payment for the exact amount is **captured** by the server first; only a `captured` payment for the right amount marks the order `payment_confirmed`. A wrong amount, or a second payment on a paid order, is recorded and flagged (`needsAttention`) for a refund instead.
4. **Webhook**: `razorpayWebhook` verifies the `X-Razorpay-Signature` HMAC and de-duplicates by event id (the marker is kept only after the event is handled, so a failed attempt is retried). It finds the order by Razorpay order id only (never by payment notes), re-fetches the payment from Razorpay, and applies `payment.authorized`/`payment.captured`/`order.paid`, `payment.failed` and `refund.processed`/`refund.failed`. This covers customers who close the tab after paying. Permanent problems are acknowledged and flagged; transient ones return 500 so Razorpay retries.
5. **Expiry**: unpaid online orders expire after 30 minutes and their stock is released. Before expiring, the job **reconciles with Razorpay**, so a payment captured (or authorized) late still confirms the order. A payment arriving after expiry is kept and flagged for refund rather than reviving the order without stock.
6. **Refunds** are created by admins (`adminRefund`) through the Razorpay refunds API. They can be partial, are capped at the amount still refundable, and are updated by webhook.

The status machine lives in `shared/orderStatus.ts` (`ORDER_TRANSITIONS`). Every status change goes through `transitionOrder`, which rejects illegal jumps and appends to `statusHistory`.

## Shipping flow (Shiprocket)
- `checkServiceability` asks Shiprocket for couriers from pickup PIN **141008** to the customer PIN. It returns serviceability, COD availability, express availability and the fastest ETA (counting only couriers that can take the order, e.g. COD couriers for COD). If Shiprocket is unreachable it says so instead of failing.
- `createOrder` repeats the check on the server: PIN codes no courier serves, and COD where no courier collects cash, are refused. Express is sold only if a courier confirms next-day delivery. If Shiprocket is down, the order is taken as standard and flagged.
- Admin → order → **See couriers & rates** (`adminShippingQuote`): the couriers this order can use, with rate and delivery days. **Create shipment & AWB** (`adminCreateShipment`) creates the Shiprocket order and assigns the AWB with the chosen courier (default: Shiprocket's recommendation; the fastest next-day courier for express). It is locked against double clicks. Then **Label**, **Manifest**, **Request pickup**, **Refresh tracking** and **Cancel shipment**. A cancelled shipment can be re-created; it gets a new courier reference (`DT…-R2`).
- Cancelling an order (customer or admin) first cancels its courier shipment; once the parcel is with the courier, cancellation is refused.
- `courierWebhook` (authenticated by the `x-api-key` token, constant-time compare) maps courier statuses onto order statuses, moving **forward only**. On delivery it marks COD as collected. Failed delivery, lost, damaged and pickup problems flag the order. A courier-side cancellation only cancels the shipment. RTO flags the order (refund for prepaid) and "RTO delivered" restocks once. Updates for an old AWB or a reverse pickup are recorded but do not move the order.
- `syncShipments` (every 3 hours) re-checks tracking for active shipments in case a webhook was missed.
- The provider sits behind an interface (`backend/functions/src/lib/shipping.ts`), so another aggregator can be added later.

## Returns, notifications and growth features (Phase 9)
- **Returns:** `requestReturn` (customer, delivered order, within `returnWindowDays`) → `adminUpdateReturn` approve → `adminCreateReturnPickup` creates a Shiprocket **return order** (pickup at the customer, delivery to the Ludhiana warehouse, reference `<orderNumber>-RET`) and its AWB, stored on `returns/{id}.pickup`. A short lock in a transaction stops double booking. `courierWebhook` matches the return AWB and moves the return to `picked_up` (and the order to `return_picked_up`). Marking it received restocks inside one transaction, so it happens once.
- **Email:** `sendMessage` (`backend/functions/src/lib/email.ts`) writes every message to `notifications` (dedupe key = document id) and sends through Resend, or only records it with `EMAIL_PROVIDER=log`. Triggers: `onOrderWritten` (customer status emails, store-team new-order alert), `onRefundWritten` (every refund with its amount), `contactSupport` (customer confirmation with a reference, team copy), `abandonedCartRecovery` and `lowStockDigest` (scheduled).
- **Unsubscribe:** marketing emails carry `/unsubscribe?t=<token>` (`unsubscribeTokens`), served by the `unsubscribe` function through a Hosting rewrite. GET shows a confirmation page; POST (the button, or a mail provider's one-click `List-Unsubscribe-Post`) turns `marketingConsent` off.
- **SEO:** `sitemap` and `robots` functions (Hosting rewrites for `/sitemap.xml` and `/robots.txt`); `seoProduct` serves product pages with meta tags and JSON-LD.
- **Analytics:** `frontend/src/lib/analytics.ts` loads GA4 only if `settings/site.analyticsId` is set **and** the visitor agreed in `ConsentBanner`. Events sent before the settings load are held, then sent or dropped. `purchase` is sent once per order from the confirmation page, only for server-confirmed orders.

## Admin panel (`/admin`, lazy-loaded)
Dashboard · Orders · Payments · Shipping & tracking · Returns & refunds · Products · Categories · Media · Inventory · Coupons · Reviews · Customers · Reports · Support inbox · Content, SEO & team.
- **Products**: details, prices, photos (upload, alt text, colour tag, order, main image), video, colours and sizes, variants, stock through `adminAdjustStock`, SEO fields. The editor never writes the server-kept counters (`totalStock`, ratings, sales).
- **Payments**: verified payments, payments flagged for refund, failed attempts and refunds, read straight from Firestore (admin-only rules), with CSV export.
- **Shipping & tracking**: orders ready to ship, and shipments grouped by awaiting pickup, in transit, problems, RTO, delivered and cancelled; tracking refresh per shipment or for all active ones.
- **Media**: `adminMediaAudit` lists every upload under `products/` and `content/` with the product, category or homepage section using it, and reports problems (published products without photos, missing alt text, colours without a photo, links to deleted files). `adminMediaDelete` deletes only uploads nothing uses.
- **Content, SEO & team**: announcement, hero copy, button, desktop/phone video and poster, promo and seasonal banners, store settings, SEO defaults, admin team (owner only).
- **Flags**: an order with `needsAttention` shows a banner; **Mark resolved** (`adminResolveAttention`) clears it and keeps the flag and the admin's note in `attentionLog`.

## Security model
- **Admin = Firebase custom claim** `admin: true` **plus** a record in `adminUsers/{uid}` (`owner: true` marks the store owner). Every admin callable (`requireAdmin`), the Firestore rules and the Storage rules check both, so removing an admin takes effect immediately rather than when their token expires (up to an hour); removal also revokes their sessions. The admin UI makes the same check, but it is only a convenience. Only the owner can grant or revoke admin (`setAdminRole`).
- **Rate limits** on every customer callable (see [SCHEMA.md](SCHEMA.md#rate-limits-per-signed-in-user-unless-noted)). Storage accepts only JPEG/PNG/WebP/AVIF images and MP4/WebM video (no SVG).
- Customers cannot write orders, payments, refunds, shipments, stock, coupons or system counters (rules tests cover this).
- Secrets (`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, Shiprocket credentials, `EMAIL_API_KEY`) are **Cloud Functions secrets** (Secret Manager). Nothing secret is in `VITE_*` variables or in the repository.
- No card data ever touches DATES servers (Razorpay Checkout is hosted).
- Inputs are validated with zod on every callable. CSV exports neutralise spreadsheet formulas. Emails escape customer-supplied text.
- `devTools` and the mock gateways only work under the emulator (`FUNCTIONS_EMULATOR === 'true'` plus the `MOCK_*` variables).

## Frontend notes
- Routes: `/`, `/shop/:gender/:sub?`, `/collections/:slug`, `/search`, `/product/:slug`, `/cart`, `/checkout`, `/order/:id/confirmation`, `/account/*`, `/help/*`, `/about`, `/login`, `/admin/*` (lazy).
- **Hero** (`src/hero/Hero.tsx`): the owner-supplied DATES campaign film, muted and looping, at `public/videos/dates-hero.mp4` (720p, 1.8 MB) with a 540p encode (0.85 MB) used on phones or with Save-Data. The poster (a responsive AVIF/WebP image, preloaded from `index.html` on `/`) shows until the first frame is ready; the film itself is only requested on the first interaction or 1.5 s after the page has loaded (`src/lib/idle.ts`), so it never competes with first paint. At the owner's request the film plays continuously with no pause button or controls (see the WCAG 2.2.2 note in `docs/FRONTEND_ENHANCEMENT_REPORT.md`); the page never pauses it (not even off-screen); if the browser pauses or stalls it (background tab, power saving) it is restarted as soon as the page is visible, and if autoplay is blocked it starts on the first tap or scroll. On desktop the film and the copy drift a few pixels apart with the mouse (two-plane depth, CSS `translate` transition). At the owner's request the film also plays when the visitor has "reduce motion" switched on (it is the brand's main content); only the decorative extras (depth drift, scroll drift, word entrance) are switched off for them. Framing was measured on the film's frames: the crop keeps heads in frame on wide screens, and on desktop the film is drawn 14 % wider than the section so the models stand beside the headline. The headline reveals word by word (CSS animation), and the film has a light scroll drift (CSS scroll-driven animation where supported). Buttons: Shop now, Men, Women, Kids.
- **Campaign stage** (`src/stage/`): the section under the hero. On capable desktops (mouse, ≥ 1024 px, motion allowed, no Save-Data, ≥ 4 cores) a lazy-loaded three.js scene (`scene.ts`, its own chunk, ~150 kB compressed, requested after load when the section is near) shows the Women, Men and Kids campaign stills as gold-framed planes, the DATES wordmark extruded from Playfair Display outlines (`wordmark.json`, generated by `frontend/scripts/build-wordmark.mjs`) and the crest as a turning coin. Mouse-following camera and light, scroll dolly, click a frame to open the category, "View" cursor. It renders only while on screen and disposes everything on unmount. Phones, tablets, reduced motion, no WebGL, a lost GPU context or a failed chunk all get the CSS version (perspective row of the same three frames, real links). The links under the canvas are the keyboard and screen-reader path.
- **Motion system** (`src/lib/motion.ts`, `src/components/motion/`, end of `src/index.css`): no JavaScript animation library (GSAP was removed after the audit: it cost seconds of CPU on phones). Two shared curves, `EASE_OUT` = `cubic-bezier(0.23,1,0.32,1)` (CSS `--ease-luxe`) and `EASE_IN_OUT` = `cubic-bezier(0.77,0,0.175,1)` (CSS `--ease-move`). `Tilt` is a 3D tilt with glare on product cards and category tiles, active only with a mouse or other fine pointer. `Parallax` drifts background layers with a CSS scroll-driven animation (browsers without it show the layer still). `ClipReveal` is a clip-path reveal for editorial images (IntersectionObserver plus a CSS transition). `Reveal` is a staggered scroll reveal built on the browser's own `element.animate()`. Buttons press to 0.97 for 150 ms. Only transform and opacity are animated. With reduced motion, tilt and parallax are off, reveals become plain fades, and the marquee runs once.
- **Loading Firebase:** the public catalogue (products, variants, categories, settings, reviews) is read with Firestore *lite* (`src/lib/db-lite.ts`, plain HTTPS reads, part of the main bundle). The full SDK (sign-in, live bag and wishlist listeners, writes, callable functions; `src/lib/firebase.ts`) is loaded on demand by `src/lib/session.ts`: straight away for anyone who has signed in on this browser before (`dates.session` flag) and on `/cart`, `/checkout`, `/account`, `/login`, `/admin` and `/order`; otherwise on the visitor's first tap, key or scroll, or 8 s after load. Components that only need settings or error text import `src/lib/env.ts` and `src/lib/errors.ts`, which load no SDK. `src/lib/api.ts` loads the SDK the first time a function is called.
- **Signed-in bag** (`src/context/Cart.tsx`): status `loading | ready | error`. The saved bag counts as loaded only after a snapshot confirmed by the server (cache-only snapshots are ignored), so a slow or failed connection is never shown as an empty bag; after 12 s it becomes `error` with a retry that restarts the connection. Changes made while loading are queued (also in `localStorage`) and replayed on top of the saved bag. The guest bag is merged in one transaction and its id recorded in `carts/{uid}.mergedGuests`, so it is never merged twice. A failed save never falls back to the guest bag. Bag page, drawer and checkout show the state (`CartSyncNotice`) and block checkout until `ready`.
- **Loading:** fonts (Inter, Latin subset only, see `src/fonts.css`; Playfair Display) are bundled from `@fontsource` packages, not Google Fonts. The homepage and every other page are separate bundles; Firebase Storage is imported only by the admin upload screens (`src/lib/storage.ts`). Product pages are first served by the `seoProduct` function, which preloads the main photo at the right size (`shared/images.ts` builds the same AVIF/WebP sizes as the app) and shows it before the app starts.
- SEO: per-page `<title>`/meta/canonical (React 19 head hoisting), Product + Breadcrumb JSON-LD, server-rendered meta for `/product/*` via the `seoProduct` function, plus `sitemap.xml` and `robots.txt`.
