# Firestore schema

The source of truth for types is `shared/types.ts`, and for access it is `backend/firestore.rules`. All money is stored as **integers in paise** (₹1 = 100). Timestamps are **epoch milliseconds** unless noted.

## Plan names → collections (decision D4)

The master plan lists 13 collections. The project keeps its existing names, which the rules, functions and tests already use.

| Plan name | Collection(s) | Why |
| --- | --- | --- |
| users | `users` | same |
| products | `products` | same |
| categories | `categories` | same |
| carts | `carts` | same |
| orders | `orders` | same |
| payments | `payments`, `paymentAttempts`, `refunds` | captured payments, failed attempts and refunds are separate records |
| coupons | `coupons`, `couponUsage` | usage per customer is counted separately so it can be updated in the order transaction |
| reviews | `reviews` | same |
| inventory | `productVariants` (stock per size/colour) + `inventoryMovements` (audit trail) | stock lives on the variant that is sold; every change is logged |
| shipping | `shipments` | one per order |
| returns | `returns` | same |
| notifications | `notifications` | same (email log) |
| websiteSettings | `settings/site` | single document |

## Who can do what

**Customer** means a signed-in user acting on their own documents. **Admin** means the `admin` custom claim *and* a document in `adminUsers/{uid}`; both are required by the rules and by every admin function, so removing someone from `adminUsers` takes effect at once. **Functions** means Cloud Functions using the Admin SDK, which bypass the rules.

| Collection | Public read | Customer | Admin (browser) | Written by functions |
| --- | --- | --- | --- | --- |
| `products` | published only | – | create, edit, delete (validated; rating and stock totals are function-only) | rating, stock and sold totals |
| `productVariants` | yes | – | create, edit, delete; **not `stock`** | `stock` (orders, `adminAdjustStock`) |
| `categories` | yes | – | all | – |
| `settings/site` | yes | – | all | – |
| `coupons` | – | – (checked through `validateCoupon`) | all (validated) | `usedCount` |
| `users/{uid}` | – | read; edit `name`, `phone`, `addresses` (≤10), `marketingConsent` | read | create (`ensureProfile`) |
| `carts/{uid}` | – | read, write (shape, ≤30 lines, fresh `updatedAt`) | read | cleared on order, recovery markers |
| `wishlists/{uid}` | – | read, write (≤200) | read | – |
| `orders` | – | read own | read | everything |
| `shipments/{orderId}` | – | read own order's | read | everything |
| `returns` | – | read own | read | everything (request via `requestReturn`) |
| `refunds` | – | read own | read | everything (`adminRefund`) |
| `reviews` | approved only | read own; create via `submitReview` | moderate (status only), delete | create, verified-purchase flag |
| `notifications` | – | read own | read | everything |
| `payments`, `paymentAttempts`, `inventoryMovements`, `abandonedCarts`, `adminUsers`, `newsletter` | – | – | read | everything |
| `supportTickets` | – | – (create via `contactSupport`) | read; edit `status`, `adminNote` | create |
| `checkoutKeys`, `couponUsage`, `rateLimits`, `webhookEvents`, `unsubscribeTokens`, `system` | – | – | – | everything |
| `adminConfig/invoice` | – | – | read (change via `adminSaveInvoiceSettings`, store owner only) | everything |
| `counters/invoice-<FY>` | – | – | – | everything (`issueInvoice`) |

Anything not listed is denied by the final catch-all rule.

## Collections

### `products/{productId}`
`slug` (unique, `^[a-z0-9-]+$`), `sku`, `name`, `description`, `gender` (`men`/`women`/`kids`), `categoryId` (e.g. `women-capri`), `price`, `salePrice` (null or below `price`), `images[]` (`url`, `alt`, `colour`), `videoUrl`, `sizes[]`, `colours[]` (`key`, `name`, `hex`), `material`, `specifications[]`, `care[]`, `tags[]`, `featured`, `newArrival`, `bestSeller`, `published`, `seoTitle`, `seoDescription`, `isDemo`.
Function-maintained: `ratingAvg`, `ratingCount`, `totalStock`, `soldCount`. `createdAt`, `updatedAt`.

### `productVariants/{variantId}`
`productId`, `sku`, `size`, `colour`, `stock` (int ≥ 0), `active`, `isDemo`. One document per size and colour. The browser reads stock for display only; `createOrder` re-reads it inside the order transaction.

### `inventoryMovements/{auto}`
`variantId`, `productId`, `sku`, `delta` (negative = out), `type` (`reserve`, `release`, `adjust`, `return`, `rto`), `orderId`, `stockAfter`, `by`, `note`, `at`.

### `categories/{gender}-{slug}`
`name`, `slug`, `gender`, `parentId` (the gender, or null for the top level), `order`, `image`, `description`, `seoTitle`, `seoDescription`, `active`. Hidden (`active: false`) types such as Capri stay out of the shop until a product is published into them.

### `settings/site`
`SiteSettings` in `shared/types.ts`: shipping fees and free-shipping threshold, COD fee and maximum, return window, low-stock threshold, abandoned-cart delay, support contacts, announcement, hero (`eyebrow`, `title`, `subtitle`, `ctaLabel`, `ctaHref`, `videoUrl`, `mobileVideoUrl`, `posterUrl`; empty media fields use the built-in campaign film), promo and seasonal copy, SEO defaults, `social` (`instagram`, `facebook`, `youtube`; empty hides the icon) and `analyticsId` (GA4 measurement ID, empty = off). The rules accept the hero, promo and seasonal links only if they start with `/` (not `//`) or `https://`; social links must be `https://` and `analyticsId` must look like `G-XXXXXXXX`. Public by design: it contains nothing private.

### `coupons/{CODE}` and `couponUsage/{CODE}_{uid}`
Coupon: `code`, `type` (`percent`/`fixed`), `value`, `description`, `minCartValue`, `maxDiscount`, `startsAt`, `endsAt`, `usageLimit`, `usedCount`, `perCustomerLimit`, `firstOrderOnly`, `categoryIds[]`, `productIds[]`, `active`. Usage: `count` per customer, updated in the order transaction and given back when an order is cancelled or expires.

### `users/{uid}`
`name`, `email`, `phone`, `addresses[]` (`name`, `phone`, `line1`, `line2`, `landmark`, `city`, `state`, `pincode`, `country: 'IN'`, `isDefault`), `marketingConsent`, `createdAt`, `updatedAt`. Created by `ensureProfile` on first sign-in with any method.

### `carts/{uid}` and `wishlists/{uid}`
Cart: `items[]` (`productId`, `variantId`, `qty` 1–10), `updatedAt`, `mergedGuests[]` (ids of guest bags already merged in, at most 20, so a guest bag is never added twice); server markers `convertedAt`, `recoverySentAt`. Wishlist: `productIds[]`, `updatedAt`. Guest bags live in the browser (with an id) and are merged in at sign-in, in one transaction.

### `orders/{orderId}`
`orderNumber` (`DTyymmdd-XXXXX`), `userId`, `email`, `phone`, `items[]` (snapshot at purchase: `productId`, `variantId`, `sku`, `name`, `size`, `colour`, `image`, `categoryId`, `unitPrice`, `qty`, `lineTotal`), `pricing` (`subtotal`, `discount`, `shipping`, `codFee`, `total`), `coupon`, `shippingAddress`, `shippingMethod`, `paymentMethod` (`razorpay`/`cod`), `paymentStatus`, `status`, `statusHistory[]` (`status`, `at`, `note`, `by`), `razorpayOrderId`, `razorpayPaymentId`, `shipment` (summary), `stockReleased`, `needsAttention` (text for the admin), `attentionLog[]` (`flag`, `resolution`, `by`, `at`: written by `adminResolveAttention`), `idempotencyKey`, `createdAt`, `updatedAt`. Every price is computed on the server from `products`.


`invoice` (added by `issueInvoice`, never changed afterwards): the GST tax invoice — `number` (e.g. `DI/26-27/00001`), `issuedAt`, `financialYear`, a copy of the seller's details at issue time, buyer and addresses, `placeOfSupply`, `interState`, `lines` and `charges` (each with HSN, qty, unit price, discount, taxable value, rate, CGST/SGST or IGST, total), `totals` (always equal to `pricing.total`), `amountInWords` and `payment`.
### `checkoutKeys/{uid}_{key}`
Maps an idempotency key to the order it created, so a double-click or retry returns the same order.

### `payments/{razorpayPaymentId}`, `paymentAttempts/{auto}`, `refunds/{auto}`
Payment: `orderId`, `orderNumber`, `userId`, `provider`, `razorpayOrderId`, `razorpayPaymentId`, `amount`, `currency`, `status` (always `captured`), `method`, `source` (`checkout`/`webhook`/`reconcile`), `flag` (`amount_mismatch` or `duplicate_payment`, when set the order is **not** confirmed by it and carries `needsAttention` for a refund), `createdAt`. Written only after signature (browser) or webhook-signature verification **and** a fresh check with Razorpay; authorized payments are captured first. Attempt (doc id = Razorpay payment id): failed payments with `orderId`, `orderNumber`, `amount`, `method`, the gateway `reason` and `at`. Refund: `orderId`, `orderNumber`, `userId`, `returnId`, `amount`, `full`, `provider`, `providerRefundId`, `status`, `by`, `note`, `createdAt`. No card data is ever stored.

### `webhookEvents/{provider}_{eventId}`
`event`, `status` (`processing` → `done`), `note` (e.g. `confirmed`, `already paid`, `duplicate payment flagged`), `at`, `doneAt`. A delivery whose id is already here is answered `duplicate`. If processing fails, the marker is deleted so Razorpay's retry is handled; a marker stuck in `processing` for over a minute is retried too.

### `shipments/{orderId}`
`orderId`, `orderNumber`, `provider`, `channelOrderId` (our reference at Shiprocket: the order number, or `…-R2` after a re-creation), `providerOrderId`, `shipmentId`, `parcel`, `awb`, `courierId`, `courierName`, `rate`, `etdDays`, `trackingUrl`, `status` (`creating`/`created`/`awb_assigned`/`pickup_scheduled`/`cancelled`), `lastStatus` (courier text), `active` (still being tracked), `lastCheckedAt`, `events[]` (courier scans), `webhookEvents[]`, `labelUrl`, `manifestUrl`, `history[]` (cancelled earlier shipments), `attempt`, `lockUntil`, `lastError`, `createdAt`, `updatedAt`.

### `returns/{auto}`
`orderId`, `orderNumber`, `userId`, `items[]` (`variantId`, `qty`), `reason`, `comment`, `status` (`requested` → `approved`/`rejected` → `picked_up` → `received` → `refunded`), `refundAmount`, `history[]`, `createdAt`, and once the admin books the courier pickup, `pickup`: `provider` (`shiprocket`), `channelOrderId` (`<orderNumber>-RET`, `-RET2`… after a failed attempt), `providerOrderId`, `shipmentId`, `awb`, `courierName`, `status` (`creating`/`booked`/`failed`), `lastStatus`, `events[]` (courier scans), `error`, `createdAt`, `updatedAt`. A courier "picked up" scan moves the return to `picked_up` and the order to `return_picked_up`.

### `reviews/{productId}_{uid}`
`productId`, `userId`, `userName`, `rating` (1–5), `title`, `body`, `verifiedPurchase`, `status` (`pending`/`approved`/`rejected`), `moderatedAt`, `moderatedBy`, `createdAt`. One per customer per product.

### `notifications/{dedupeKey | auto}`
`to`, `userId`, `orderId`, `template`, `subject`, `status` (`queued`/`sent`/`skipped`/`failed`), `providerMessageId`, `error`, timestamps. The dedupe key stops the same email going twice. Templates: `welcome`, `order_<status>`, `refund_pending`, `refund_processed`, `return_pickup`, `support_received`, `abandoned_cart`; to the store team `admin_new_order`, `admin_support`, `low_stock`.

### `abandonedCarts`, `newsletter`, `supportTickets`, `adminUsers`
Abandoned cart (one per reminder): `userId`, `items`, `cartUpdatedAt`, `emailStatus`, `at`. Newsletter: `email`, `consent`, `source`, `uid`, `createdAt`. Support ticket: `name`, `email`, `orderNumber`, `message`, `transcript` (chatbot hand-off), `uid`, `status`, `adminNote`, `createdAt`. Admin user: `email`, `role` (`owner`/`admin`), `grantedBy`, `createdAt`.

### `unsubscribeTokens/{token}`
`uid`, `createdAt`. A random token per customer, used in the one-click unsubscribe link of marketing emails. Server only.

### `rateLimits/{key}`
`count`, `windowStart`, `expiresAt`. A TTL policy on `expiresAt` (in `backend/firestore.indexes.json`) deletes old windows automatically.


### `adminConfig/invoice`
The seller's details for tax invoices, entered in Admin → Settings → Invoice & business details: `legalName`, `tradeName`, `address`, `state`, `stateCode`, `pan`, `gstin`, `supportEmail`, `supportPhone`, `signatory`, `invoicePrefix`, `gst` (`lowRate`, `highRate`, `threshold` in paise per piece), `defaultHsn`, `hsnByCategory`, `confirmed`, `updatedAt`, `updatedBy`. No invoice is issued until every required field is valid and `confirmed` is true.

### `counters/invoice-<FY>`
`next`: the last invoice number used in that financial year (e.g. `counters/invoice-26-27`). Advanced inside the same transaction that stores the invoice on the order, so numbers are never skipped or repeated.
## Rate limits (per signed-in user unless noted)

| Function | Limit |
| --- | --- |
| `createOrder` | 10 / minute |
| `quoteOrder` | 60 / minute |
| `validateCoupon` | 20 / minute |
| `verifyPayment` | 20 / minute |
| `retryPayment`, `cancelMyOrder` | 10 / minute |
| `ensureProfile` | 10 / minute |
| `requestReturn`, `submitReview` | 10 / hour |
| `checkServiceability` | 30 / minute per client |
| `subscribeNewsletter`, `contactSupport` | 5 / hour per client |
| `supportChat` | 40 / 10 minutes per client |
| `issueInvoice` | 30 / minute |

Firebase Authentication also applies its own limits to sign-in, SMS and email sending.
