# Known limitations

An honest list of gaps and trade-offs.

## Integrations
- **Not verified with real services.** Razorpay, Shiprocket and Resend are coded against their public APIs and tested only against `backend/scripts/mock-gateways.mjs`. Real payloads may differ in small ways. See [PENDING_CREDENTIALS.md](PENDING_CREDENTIALS.md).
- **COD refunds** are recorded manually (bank transfer or UPI outside the system). Razorpay cannot refund cash.
- **Return pickups** are booked from Admin → Returns through Shiprocket's return-order API. The request has been checked only against the local test double; the exact fields must be confirmed on the real account (TESTING.md § Shiprocket, step 10). Quality checks on returned items are done by the team, not by the courier.
- **Exchanges** (size swap) are handled as return + new order.

## Catalogue and search
- **Search is client-side** over the newest 500 published products (tokenised name, tags and category matching). This is fine for a boutique catalogue. Beyond a few thousand products, move to Algolia, Typesense or Firestore vector search.
- Category filters and sorts on listing pages are applied to a capped query (the newest products in that gender or category). Very large categories need server-side pagination with composite indexes.
- Product images are processed by the browser upload only. There is no automatic resizing or WebP conversion in Storage (add the Firebase "Resize Images" extension).

## Commerce and compliance
- **GST invoice**: until the owner enters and confirms the business details in Admin → Settings, customers see an order summary (no GSTIN, no tax breakup). HSN codes are set per category (suggested 4-digit headings, which GST allows on invoices for a turnover up to ₹5 crore); a category holds one code, so a garment that needs a different heading (for example a real-leather jacket, 4203) needs its own category. The owner should confirm the codes and the rates (5 % up to ₹2,500 per piece, 18 % above) with their CA. The invoice is issued and emailed when the order ships (or when the admin emails it). **Credit notes are not generated**: if an invoiced order is returned or refunded, the CA records the credit note outside the site.
- Legal pages (privacy, terms, returns) are drafts and need review by the business.
- Prices are INR only; shipping is India only.
- Stock is reserved at order creation. Unpaid online orders hold stock for up to 30 minutes before the expiry job releases it.

## Platform
- **Spark plan setup (backend on your computer).** With `npm run backend:local` ([backend/README.md](../backend/README.md)), checkout, payments and shipping only work on the computer running it. Firestore triggers and scheduled jobs do not run: no sold counts, rating totals, product stock totals, abandoned-cart or low-stock emails. Three jobs are run by `backend:local` itself while it is open: order and refund emails, including the tax invoice PDF (checked once a minute, only for changes made while it is running), the 30-minute expiry of unpaid orders (every 10 minutes) and the shipment-status sync (every 3 hours). Razorpay and Shiprocket webhooks cannot reach it, and admin photo uploads need Cloud Storage (Blaze). `npm run deploy:rules` leaves out the TTL policy on `rateLimits.expiresAt` (Spark refuses it), so expired rate-limit counters are not deleted automatically. All of this works once the backend is deployed on Blaze.
- **Spark setup security.** While `npm run backend:local` runs, the Functions emulator accepts sign-in tokens without checking their signature (that is how the emulator works), and it acts on your real Firestore with your project's admin access. It listens only on your own computer. Run it only while you test, never open port 5001 to other machines (port forwarding, tunnels), and do not use it as a public store. A deployed backend on Blaze checks every token.
- The **support chatbot** is rule-based (FAQ, live product availability, own-order tracking, hand-off to a support ticket). It does not use an LLM, so it does not understand free-form questions outside those topics.
- **Analytics** are computed from real Firestore orders only (dashboard and sales reports). Google Analytics 4 is available (off until the store enters a measurement ID; visitors are asked first). No advertising pixels (Meta, Google Ads) are installed. Report ranges scan orders in the range, which is fine for typical volumes. Very high volume would need pre-aggregated daily stats.
- Abandoned-cart recovery covers signed-in customers who opted in. Guest bags live only in the browser.
- The "3D" effects are CSS perspective tilt and parallax, not real 3D garment models. Demo product prices, sizes and stock are placeholders until the store confirms them.
- **Automatic SMS and WhatsApp messages are not implemented** (email only). The admin order page has a **WhatsApp** button that opens a chat with the customer and a ready message with the invoice link, which the team sends themselves. Automatic WhatsApp needs a Meta WhatsApp Business account with approved templates; SMS in India needs DLT registration ([EMAIL_AND_INVOICES.md](EMAIL_AND_INVOICES.md)). The `notifications` collection and `sendMessage` abstraction are where to add them.
- **Gmail as the sender** suits a small shop (about 500 emails a day on a free account). For higher volume or the best inbox placement, use Resend (or Google Workspace) with the store's own domain.
- **Website on Hostinger** ([HOSTING_GUIDE.md](HOSTING_GUIDE.md)). Hostinger serves the website files; the backend stays on Firebase. Four addresses (`/product/…`, `/sitemap.xml`, `/robots.txt`, `/unsubscribe`) are passed to Firebase by `fn.php`, so they cost a short extra hop and need PHP with curl (standard on Hostinger web hosting). If the backend cannot be reached, product pages still open (drawn in the browser, without the server-made tags for Google) and the sitemap answers *503, try again*. The package was tested on Apache with PHP 8.3; Hostinger's LiteSpeed server reads the same `.htaccess` rules but was not available to test here. Firebase Hosting's CDN and instant rollback are replaced by Hostinger's own caching and by re-uploading the previous zip.
- The first owner account must be bootstrapped with `backend/scripts/make-admin.mjs` (needs a service-account key on a trusted machine).

## Performance (measured in Phase 10, see PROJECT_STATUS.md §15)
- **Phone speed is not yet "good" by Lighthouse's standard.** On a simulated mid-range phone over slow 4G, scores were homepage 47, category page 62, product page 72; the largest element appears after about 5.5 s. These were measured on the local emulators (slower function start-up, no CDN), so real numbers will differ and must be re-measured on the deployed site.
- The main cost is the **Firebase SDK** (about 170 kB compressed, mostly Firestore). Pages other than product pages show nothing until it has loaded, because they are rendered in the browser. Bigger improvements would need server-rendered category pages, or moving catalogue reads to the lighter `firestore/lite` SDK. Both are larger changes, left for after launch.
- The homepage film is about 830 kB on phones (it streams after the poster image shows).

## Testing coverage
- **Accessibility** was checked with automated rules (axe-core, WCAG 2.1 A/AA): every page at desktop width, plus the homepage and a product page on a phone. Automated rules catch only part of real problems; no manual screen-reader pass (VoiceOver, TalkBack) has been done yet.
- **Screen widths:** the site audit checks 390 px (phone), 768 px (tablet) and 1280 px (desktop). Very small phones (320 px) and very wide screens were not checked.
- **Browsers:** the automated tests run in Chromium. Safari (iPhone) and Firefox were not tested here; check checkout and the Razorpay pop-up on a real iPhone before launch.
- A change to a signed-in customer's bag is saved to their account a moment later. If the page is reloaded in that moment, the change is replayed when it loads again. If the tab is closed in that moment, the change may be lost.

