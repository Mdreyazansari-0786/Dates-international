# Known limitations

An honest list of gaps and trade-offs.

## Integrations
- **Not verified with real services.** Razorpay, Shiprocket and Resend are coded against their public APIs and tested only against `scripts/mock-gateways.mjs`. Real payloads may differ in small ways. See [PENDING_CREDENTIALS.md](PENDING_CREDENTIALS.md).
- **COD refunds** are recorded manually (bank transfer or UPI outside the system). Razorpay cannot refund cash.
- **Return pickups** are booked from Admin → Returns through Shiprocket's return-order API. The request has been checked only against the local test double; the exact fields must be confirmed on the real account (TESTING.md § Shiprocket, step 10). Quality checks on returned items are done by the team, not by the courier.
- **Exchanges** (size swap) are handled as return + new order.

## Catalogue and search
- **Search is client-side** over the newest 500 published products (tokenised name, tags and category matching). This is fine for a boutique catalogue. Beyond a few thousand products, move to Algolia, Typesense or Firestore vector search.
- Category filters and sorts on listing pages are applied to a capped query (the newest products in that gender or category). Very large categories need server-side pagination with composite indexes.
- Product images are processed by the browser upload only. There is no automatic resizing or WebP conversion in Storage (add the Firebase "Resize Images" extension).

## Commerce and compliance
- **GST invoice**: the printable invoice shows totals inclusive of GST but no GSTIN or HSN-wise tax breakup until business details are provided.
- Legal pages (privacy, terms, returns) are drafts and need review by the business.
- Prices are INR only; shipping is India only.
- Stock is reserved at order creation. Unpaid online orders hold stock for up to 30 minutes before the expiry job releases it.

## Platform
- The **support chatbot** is rule-based (FAQ, live product availability, own-order tracking, hand-off to a support ticket). It does not use an LLM, so it does not understand free-form questions outside those topics.
- **Analytics** are computed from real Firestore orders only (dashboard and sales reports). Google Analytics 4 is available (off until the store enters a measurement ID; visitors are asked first). No advertising pixels (Meta, Google Ads) are installed. Report ranges scan orders in the range, which is fine for typical volumes. Very high volume would need pre-aggregated daily stats.
- Abandoned-cart recovery covers signed-in customers who opted in. Guest bags live only in the browser.
- The "3D" effects are CSS perspective tilt and parallax, not real 3D garment models. Demo product prices, sizes and stock are placeholders until the store confirms them.
- Push/SMS/WhatsApp notifications are not implemented (email only). The `notifications` collection and `sendMessage` abstraction are where to add them.
- The first owner account must be bootstrapped with `scripts/make-admin.mjs` (needs a service-account key on a trusted machine).
