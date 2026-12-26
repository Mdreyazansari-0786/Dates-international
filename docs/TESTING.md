# Testing

## Automated (runs locally, no credentials)

```bash
npm run mocks            # terminal 1
npm test                 # builds functions and runs the suite inside a fresh emulator
# or, with emulators already running:
npm run test:int
```

`backend/functions/test/integration` (103 tests) runs against the real Auth, Firestore and Functions emulators, with the local Razorpay and Shiprocket **test doubles**. It covers:

- **Orders:** server-side pricing (client prices ignored), stock reservation, inventory movements, cart clearing, idempotent `createOrder`, and **no oversell under concurrent orders**.
- **Validation:** address validation, out-of-stock and quantity errors, and customer cancellation with restock.
- **Coupons:** minimum cart value, first-order-only, maximum-discount cap, per-customer limit; coupon usage is released when an unpaid order expires.
- **Razorpay** (`payments.test.ts`, the five Phase 6 cases, plus `orders.test.ts`):
  1. *Success* — browser verify plus both webhooks (`payment.captured`, `order.paid`) give one payment record and one confirmation; browser-only success works; a tampered signature or someone else's order is refused.
  2. *Failure* — the attempt is recorded, the order stays open with stock held, a correctly signed but failed payment is still refused, and a retry on the same Razorpay order succeeds.
  3. *Cancelled* — closing checkout leaves the order pending; retry reuses the Razorpay order; expiry releases stock; a payment arriving after expiry is kept and flagged for refund, not silently confirmed; a customer can cancel an unpaid order.
  4. *Duplicates* — two simultaneous verifies, the same webhook event twice, and a second different payment for a paid order (flagged for refund) each confirm once. A webhook that fails part-way is not remembered, so Razorpay's retry is processed.
  5. *Webhooks* — webhook-only confirmation, wrong signature refused, order ids in payment notes ignored, authorized payments captured (webhook and browser paths, with a late `payment.authorized` harmless), a wrong amount flagged and not confirmed (and acknowledged so Razorpay does not retry forever), `refund.processed` recorded.
  Also: reconciliation confirms a payment whose webhook was lost; admin refunds are capped at the refundable amount.
- **Shipping** (`shipping.test.ts`, Phase 7, plus `orders.test.ts`): Shiprocket login and the Ludhiana 141008 pickup address; orders refused server-side to unserviceable PINs and for COD where no courier collects cash; a courier outage still takes the order (flagged); admin courier list with rates and delivery days; express only with a next-day courier (and shipped with it); one courier order per double click; COD/Prepaid sent correctly; label, manifest, pickup; missed webhooks recovered by the sync job; failed delivery flagged; a courier "CANCELED" never cancels the customer's order; shipment cancel and re-create (old AWB ignored); cancelling an order cancels its shipment, refused once picked up; RTO for prepaid and COD (restock once, refund flag). A wrong webhook token gets 401.
- **Admin panel** (`admin.test.ts`, Phase 8): resolving a flagged order keeps the flag and the note in `attentionLog` (customers refused, a note required); payments and failed attempts carry the order number; homepage links accept `/…` and `https://…` but the rules refuse `javascript:`, `//host` and `http://`; the media audit lists each upload with what uses it, reports photo problems, and deletes only unused uploads under `products/` and `content/`.
- **Returns and reviews:** the returns → refund workflow, and review submission and moderation with rating recalculation.
- **Phase 9 extras** (`extras.test.ts`): order confirmation to the customer and one new-order alert to the store team; every refund emailed with its amount, including a partial refund that leaves the order status alone; support messages confirmed to the customer with a reference and sent to the team; booking a return courier pickup (only once approved, admins only, once) and the courier "picked up" scan moving the return; two simultaneous "received" clicks restock once; empty optional form fields (sent as `null`) accepted; the abandoned-cart unsubscribe link (asks first, then turns marketing off; unknown links get 404); sitemap and robots contents; social links must be `https://` and the analytics ID must look like `G-…`.
- **Tax invoice PDF and email** (`invoice.test.ts`): invoice numbering, GST split and the details check, plus: the PDF is one A4 page with the Inter font embedded (under 150 KB); email through a local SMTP server (Gmail-style login, sender, the PDF attached byte for byte; a wrong password is refused); a customer gets their own invoice PDF, a stranger gets not-found; the admin can email it on demand (customers cannot), every send is recorded; shipping emails it automatically once, and the once-a-minute local job does not send it twice; a cancelled order never gets an invoice; unconfirmed business details mean no invoice and no email.
- **Admin reports:** dashboard and sales report maths (gross, discounts, cancelled, refunds, each counted once).
- **Abandoned cart:** recovery is sent only with marketing consent and only once.
- **Other services:** chatbot order lookup (own orders only) and profile bootstrap.
- **Security rules:** customers cannot write orders, payments, stock or coupons, and cannot read other customers' orders or carts. Admins still cannot edit stock directly. Only the owner can grant admin. Unpublished products and pending reviews are hidden.

Browser tests (need `npm run dev`, emulators, `npm run seed` and `npm run mocks` running):

| Command | Checks |
| --- | --- |
| `npm run e2e` | 13: the customer journey from browsing to a confirmed order |
| `npm run e2e:auth` | 10: sign-up, verification, reset, phone OTP, Google, account and admin guards |
| `npm run e2e:shipping` | 6: Shiprocket setup check, courier rates, AWB, label, tracking for admin and customer |
| `npm run e2e:admin` | 34: every "admin must be able to" item in the plan (see below) |
| `npm run e2e:extras` | 12: the Phase 9 features (see below) |
| `npm run e2e:journey` | 13: a new customer's whole journey on a phone (see below) |
| `npm run e2e:defects` | 22: the four defects from the final audit stay fixed, plus bag changes survive a reload (see below) |
| `npm run e2e:orders` | 23: the whole order lifecycle, COD and prepaid, with database checks (see below) |
| `npm run audit:site` | Site audit: every page at phone, tablet and desktop width (see below) |

`e2e:admin` (Phase 8) drives the admin panel as the owner: add a product with colours and sizes, create its variants, set stock, upload a real photo and tag its colour, edit the sale price and see it on the storefront, mark a demo catalogue product as real (its "Demo listing" note goes; the product, its variants and its category lose the demo flag, and a later Save keeps it so), adjust stock in Inventory with a reason; see new orders, the Shipping page's ready-to-ship list, change an order's status, create a shipment and AWB, see tracking move it to *In transit*; see the payment and the failed attempt on the Payments page, refund part of a prepaid order through Razorpay, resolve a flagged order; approve a return, receive it (restock) and record the COD refund; edit a category's SEO title; create a coupon and see the server apply it; download the invoice as a PDF (customer and admin), email it from the order page (with `EMAIL_PROVIDER=log` the admin is told it was not sent and the record shows the PDF attachment) and check the WhatsApp link (customer's number, invoice number, total and link); approve a verified buyer's review and see the rating update; find the buyer under Customers; load the dashboard and sales report; see the five homepage carousel slides listed in Settings; refuse a `javascript:` promo link, change the promo button and photo and see them on the homepage; edit a campaign's headline, text, link and photo (a `javascript:` link is refused first) and hide another, then see exactly that on the homepage (renumbered, new copy, link and photo); **Restore original** and save, and the stored copy is removed; find the photo on the Media page with its photo problems, and delete an unused upload.

`e2e:extras` (Phase 9): a guest saves a piece to the wishlist and finds it in the account after signing in; a customer who received the item writes a review (pending, verified purchase); requests a return from the order page; the owner approves it and books the courier pickup; the customer sees the pickup AWB and the courier scan marks it picked up; Account → Notifications lists the emails; the help chat answers the return policy and hands over to the team with a reference; the contact form shows a reference and emails a confirmation; the footer shows no social icons until Instagram is set in admin (an `http://` link is refused); with an analytics ID set, "No thanks" records nothing, and "Allow" records page views, product view, add to bag and exactly one purchase (not again on reload); the unsubscribe link asks first, then turns marketing emails off.

`e2e:defects` (post-audit fixes): **O1** at 390, 768 and 1280 px, on 8 pages at 5 scroll positions each, the help-chat button never covers a button, link or form field (same rule as the widget: a small control touched at all, or a large one more than 20% hidden), stays at least 12 px from the screen edges, and the chat opens from the button and from the footer's "Chat with us". **O2** "Kids' Clothing" and "Kids' Jackets" headings, page titles and meta tags, and no "Kids's" in stored category SEO text. **O3** for a signed-in customer: the guest bag merges in once with no duplicate lines (and is not merged again if its clean-up was interrupted); the bag survives a reload and moving between pages; a slow connection (the browser's Firestore channel held back 6 s) shows "Loading your bag", never "Your bag is empty", and checkout stays disabled until the bag is loaded; a quantity change made while loading is saved once it loads; a failed connection (channel aborted) shows "We couldn't load your saved bag" with **Try again**, on the bag and on checkout (no pay button), and retrying recovers; a bag change still being saved when the page reloads (writes held back 4 s) is kept, exactly once, and a change the server already saved is not applied again after a reload. **O4** this file and `frontend/public/images/README.md` describe the homepage carousel and the real photo folders (counts checked against the folders, carousel photos checked to exist).

`e2e:journey` (Phase 10), on a 390 px phone: register; sign out and sign in again; Men → Hoodies; filter by colour and "On sale", clear filters; sort by price; find the product with the header search; each colour shows only its own sizes in stock; add to bag (colour and size kept); apply WELCOME10 (−10%); place a COD order and check in the database that the server stored the discount, the coupon, the total and the stock reservation; the confirmation page shows the discount; Account → Orders shows the progress; the same first-order coupon is refused on the next order. It also fails on any JavaScript error.

`e2e:orders` (functional audit, December 2026) creates its own two products, a ₹100 coupon and a customer, then: adds both products as a guest (one twice), changes quantities, removes and re-adds a line; signs in at checkout and keeps the whole bag on the account; PIN 990001 blocks the order, 980001 turns Cash on Delivery off, 141002 is confirmed by the courier check; a failed price check (the `quoteOrder` request aborted) keeps the order button off and **Try again** recovers; applies the coupon and keeps it across a reload; double-clicks **Place order** and gets exactly one COD order; checks in the database the item prices, subtotal, discount, shipping, COD fee, total, payment and order status, PIN code, coupon, coupon use count and reserved stock; the confirmation page and Account → Orders show it; the owner finds it in the admin panel and moves it to Processing, and the customer sees Processing; the customer cancels it and the stock and the coupon use come back. Prepaid with the local payment simulator: closing the window leaves the order unpaid with stock held; a failed retry leaves it unpaid; a successful retry is verified by the server (one order, stock taken once); an abandoned online order is cancelled by the 30-minute clean-up and its stock released. After signing out, checkout asks to sign in and no order is created. It fails on any page error or unexpected console error.

`audit:site` (Phase 10) crawls every page linked from the homepage, plus cart, sign-in, search, an unknown address and the 8 signed-in account pages, at 390 px, 768 px and 1280 px. It fails on: pages that show "not found", broken images or images without alt text, pages wider than the screen, JavaScript errors, console errors or failed requests, missing title/description/canonical or not exactly one `<h1>` on indexable pages, and axe-core WCAG 2.1 A/AA violations (every page on desktop; homepage and a product page on a phone). Details go to `audit-report.json`.

Results of the latest full run: [TESTING_REPORT.md](TESTING_REPORT.md).

Also run `npm run typecheck` and `npm run build` before every deploy.

**Hostinger package** (`npm run build:hostinger`, [HOSTING_GUIDE.md](HOSTING_GUIDE.md)). It checks the settings before building, refuses a build containing a private key or a value from `backend/functions/.secret.local`, and packs `hostinger-site.zip`. In December 2026 the package was served by Apache 2.4 with PHP 8.3 (`AllowOverride All`) against the emulators: `npm run build:hostinger -- --allow-test --backend-url http://127.0.0.1:5001/demo-dates/asia-south1`, then every suite above run with `E2E_BASE_URL=http://localhost:8088`. All passed. The server checks covered:
- page addresses after a refresh and product pages with their server-made title, description and JSON-LD (using this server's own app files);
- sitemap, robots and unsubscribe (both the page and the POST);
- HTTPS and www redirects;
- the cache and security headers;
- a working product page when the backend is down.

Refused as expected: other function names, path tricks in the product address, folder listings and reading `.htaccess`.

**What this does *not* prove:** the test doubles imitate Razorpay and Shiprocket from their public API docs. Behaviour against the real services (field names, error cases, webhook payload shapes, rate limits) must be verified with real test credentials using the checklist below.

## Manual pre-launch checklist (on the deployed site, Razorpay **test** mode)

### Account
- [ ] Register with email → verification email arrives → profile created with the name and consent choice
- [ ] Google sign-in (popup) on desktop and mobile
- [ ] Phone OTP sign-in (use a Firebase test number first, then a real number)
- [ ] Password reset email

### Browsing
- [ ] Homepage campaign carousel: a wide dark banner under the navbar with five campaigns (DATES Signature, Men, Women, Kids, New Arrivals). Each shows its headline as a small line in spaced capitals after a short gold rule ("Wear your freedom.", "Define your own style.", "Style without limits.", "Small styles. Big personality.", "Your next look starts here."), its label large in the serif under it (first words in white, the last word in gold italic on its own line: "DATES / *Signature*", "New / *Arrivals*", a one-word label such as "*Men*" all in gold italic), the text, a main button and **Explore Collection**, and **one** DATES on-model photo. A "Shop the look" card (on the photo on a tablet or desktop, under the buttons on a phone) shows the garment's photo, name and current price and links to it; "DATES — Feel Free" sits top left on a desktop. It moves on every 5.5 seconds on its own, round and round, also with the mouse resting on it; the new campaign cross-fades in smoothly (no dark flash between photos) with a gentle wipe from the side it comes from, its photo then pulls back slowly from a slight zoom; the headline drops in from above, the label rises from below word by word and its gold word catches a light, then the text, buttons and "Shop the look" card rise in. Bottom left: "01 / 05", one thin line per campaign (the current one fills over the 5.5 seconds), previous / next and pause. It pauses while a button in it has keyboard focus and while the tab is hidden; the pause button stops it (the photo stops moving and the current line shows full) until play is pressed. Previous / next, the five lines, ← / → and swiping on a phone all change campaigns. With "reduce motion" on (Windows: Settings → Accessibility → Visual effects → Animation effects off) it **still plays on its own**; photos simply cross-fade (no zoom or wipe) and the text fades in with short drops and rises. On a tablet or desktop the photo fills the right of the banner at almost its own shape (no face or coat cut off) and melts into a blurred, darkened copy of itself behind the text; on a phone the photo sits on top and fades into the dark panel where the text starts, without covering a face; the page never scrolls sideways and the banner keeps the same height on every campaign. The photo is never cut at the top: on a laptop (for example 1366 × 768 or 1536 × 730) the model's whole head and hair show, also while the photo slowly pulls back and while the mouse moves over it. In Admin → Settings each campaign shows one photo (photo 1); photo 2 is a spare and **Swap photos** puts it on the banner. (The 3D is in the campaign stage under the hero: on a desktop with a mouse check the 3D frames, wordmark and crest; on a phone, tablet or with reduce motion check the flat version with three cards.) Check on a real iPhone (Safari) and Android phone
- [ ] Each campaign's buttons open the right pages (Signature → Featured / Best sellers, Men → Men / Men's jackets, Women → Women / Women's coats, Kids → Kids / Kids' jackets, New Arrivals → New in / Featured); the help-chat button never covers them
- [ ] Admin → Settings → Announcement & homepage: open a campaign, change its headline and text, pick a product and one of its photos (or upload one), and **Save settings**. Open the homepage in a private window: the new campaign shows straight away, and the old headline never flashes first. Hide a campaign: it disappears and the others are renumbered. A link such as `javascript:` is refused with a message naming the campaign. **Restore original** and save brings the built-in campaign back. Do the same for the Winter Layers banner (edit, hide, restore). On a phone, check that the edited copy fits and nothing scrolls sideways
- [ ] Header logo: when the homepage opens (also after a refresh, but not when coming back to it from another page) the logo assembles: the gold coin flips in, the letters D-A-T-E-S rise one after another from a line under the word in gold and settle to ink, then a gold light sweeps the word; nothing around it moves. On a phone the letters rise flat. After that, on every page (and in the checkout header), every 5 seconds the round crest turns once like a gold coin with a glint across it, then a gold light sweeps across the letters from left to right; between sweeps the letters are plain (no gold tint on the D) and nothing around the logo moves. Hovering the logo with a mouse flips the coin and lifts the letters slightly (bronze). With "reduce motion" on (Windows: Settings → Accessibility → Visual effects → Animation effects off) the logo still assembles, more gently (the coin fades in, the letters rise a short way), and the gold light still sweeps the letters and glints on the coin every 5 seconds; only the coin's turn is left out
- [ ] Desktop menu: hovering Women, Men or Kids opens a solid panel (nothing of the page shows through) with the category links, Highlights, the collection poster **whole** (its DATES title at the top is not cut) and a "Shop the look" photo of that collection's campaign linked to the garment
- [ ] Colour theme: a first visit is Beige. The Beige / Olive switch at the left of the header (a round button on phones, and in the menu) changes the page, header, buttons, cards, borders, fields, footer, sign-in, account and admin pages to light olive with a circular reveal from the switch; product photos, the logo and the crest never change colour. The choice survives a reload with no flash of the other theme, and works with the keyboard (Tab to the switch, ← / →). The invoice always prints in beige
- [ ] Homepage sections, all from the live catalogue: New Arrivals, Shop by category, the Men's / Women's / Kids' collections, Featured collections (New Arrivals, Best Sellers, Editor's Picks, and Sale only while something is reduced, each pictured with a product that is in it), Featured, Winter Layers (three jackets on model with their current name and price), Best Sellers, Trending (shown only once at least four products have sales), the promotion from Admin → Settings, Our story and the newsletter. Product cards show the sizes a piece is made in and "Only N left" when its stock is at or under the low-stock threshold
- [ ] Filters, sort and pagination on Men, Women and Kids; search returns relevant products
- [ ] Product page: colour switch changes images, size stock is correct, PIN check is correct for a Ludhiana PIN, a metro PIN and a remote PIN
- [ ] Product page layout: on a desktop the photos sit on the left in their own portrait shape, never cropped or taller than the window: two photos side by side, three as one large photo beside two stacked ones, four as two rows of two, one photo centred ("New in" or "Best seller" on the first if the product has that flag), the mouse magnifies the spot under it and a click opens the photo full screen (← / → or the arrows for the others, Esc or a click closes); the details column stays in view while the photos scroll (or the other way round) and both end together. On a phone the photos swipe one at a time with dots; on a tablet about one and a half show. Details: name with a share button (the phone's share sheet, or "Link copied"), price, and only on a sale "MRP" struck through with "(N% OFF)"; "Select size" boxes with "Size guide", a sold-out size struck through with "Sold out" under it and a low one with "N left"; quantity, **Add to bag**, wishlist and **Buy now**; "Check delivery" with the PIN field; "Key highlights" (colour, category and the product's own specifications; the SKU once a size is chosen); "Wash care" (the product's care lines, each with a care symbol); "Product information" rows that open with + (description, free shipping over the threshold set in Settings, the return window set in Settings, secure payments) and a Reviews row that jumps to the reviews

### Checkout and payments (Razorpay test mode)
- [ ] Coupon: valid code, expired code, below minimum, first-order-only on a second order
- [ ] The Razorpay payment steps: see [Razorpay test mode](#razorpay-test-mode-phase-6-sign-off) below
- [ ] **COD** order below the limit; COD unavailable above the limit
- [ ] Razorpay dashboard → Webhooks shows 2xx deliveries

## Razorpay test mode (Phase 6 sign-off)

Phase 6 is done only when these five cases pass against **real Razorpay test mode** on the deployed functions. The automated tests above prove our code against a test double; this proves the real account and webhook.

**Before you start**
1. Razorpay dashboard in **Test mode** → API Keys → generate a key pair. Set `RAZORPAY_KEY_ID` (`rzp_test_…`) and `firebase functions:secrets:set RAZORPAY_KEY_SECRET`. Never put the secret in `frontend/.env*` or any `VITE_` variable.
2. Webhooks → Add the URL and events from [CONFIGURATION.md §4](CONFIGURATION.md#4-razorpay); `firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET` with the same secret.
3. Deploy (`firebase deploy --only functions,firestore,hosting`) and sign in on the site as a test customer. Keep the Firebase console (Firestore) and Razorpay dashboard open.

| # | Case | Steps | Expected |
| --- | --- | --- | --- |
| 1 | Successful payment | Checkout → pay by UPI `success@razorpay` (and once by a test card through the 3-D Secure page) | Confirmation page; order **Paid / Payment confirmed**; one doc in `payments`; confirmation email; stock reduced once |
| 2 | Failed payment | Checkout → UPI `failure@razorpay` | Message "Payment failed"; order stays **Awaiting payment**; doc in `paymentAttempts`; **Retry payment** on the order page opens the same order and succeeds |
| 3 | Cancelled payment | Checkout → close the Razorpay window without paying | Order stays **Awaiting payment**, retry works; leave it 30+ minutes → **Payment failed**, stock returns |
| 4 | Duplicate callback | Razorpay dashboard → Webhooks → open a delivered `payment.captured` event → **Resend** | Response `duplicate`; still one `payments` doc and one "payment confirmed" in the order timeline |
| 5 | Webhook processing | Pay, then close the tab on Razorpay's success screen before returning to the site | Order is confirmed by the webhook within a minute; `payments` doc has `source: webhook`; dashboard shows 2xx deliveries for `payment.captured` and `order.paid` |

Also check: Firestore `webhookEvents` docs show `status: done`; no order has an unexpected `needsAttention`; the browser network tab never shows the key secret. Record the date and result in `docs/PROJECT_STATUS.md` §11.

## Shiprocket (Phase 7 sign-off)

Phase 7 is done only when these pass on the **real Shiprocket account** with the deployed functions (setup: [CONFIGURATION.md §5](CONFIGURATION.md#5-shiprocket)). On the Spark plan, checks 1–7 and 10 can be run with the backend on your computer ([backend/README.md, Phase 4](../backend/README.md#phase-4-your-real-shiprocket-account)); 8, 9 and 11 rely on the webhook, which needs a deployed backend. Use a real test parcel; cancel shipments you don't send.

| # | Check | Expected |
| --- | --- | --- |
| 1 | Admin → Settings → **Check Shiprocket setup** | "Signed in. Pickup … found at PIN 141008" |
| 2 | Product page PIN check for 141001 (Ludhiana), 400001 (Mumbai), a remote PIN (e.g. 744101) | Real couriers and day estimates; no next-day promise unless a courier shows 1 day |
| 3 | Place a COD order and a prepaid order (500 g–1 kg) | Both accepted; a PIN Shiprocket doesn't serve is refused |
| 4 | Admin → order → **See couriers & rates** | Same couriers and rates as Shiprocket's rate calculator for 141008 → that PIN |
| 5 | **Create shipment & AWB**, then **Label**, **Request pickup**, **Manifest** (in that order: Shiprocket builds the manifest from scheduled pickups) | AWB shown; label and manifest PDFs open; pickup scheduled in the Shiprocket panel |
| 6 | In the Shiprocket panel, open the COD order | **COD amount to collect equals the order total** shown on our site (confirms the `sub_total` field mapping) |
| 7 | Cancel one shipment, then create it again | Cancelled in Shiprocket; new AWB; reference `…-R2` |
| 8 | After pickup, watch the order | Status moves Shipped → Out for delivery → Delivered by webhook; Shiprocket → Webhooks shows 2xx |
| 9 | Refuse delivery on a test COD parcel (or ask the courier for RTO) | Order shows RTO and is flagged; stock returns once the parcel is back |
| 10 | **Return pickup (Phase 9).** Deliver a test order, request a return as the customer, approve it in Admin → Returns, then **Book courier pickup** | A return order `<orderNumber>-RET` appears in Shiprocket → Returns with the **customer as pickup address and the Ludhiana warehouse as delivery address**, the right item and quantity; an AWB is shown in admin and in the customer's Returns page. If Shiprocket refuses, the error is shown in admin: compare the fields sent by `createReturn` in `backend/functions/src/lib/shipping.ts` with Shiprocket's current return-order API and fix the mapping |
| 11 | After the courier collects the return parcel | The return moves to *Picked up* by webhook; then mark it received in admin (restock) and refund |

Record the date and result in `docs/PROJECT_STATUS.md` §12.

### Fulfilment (Shiprocket)
- [ ] The Shiprocket steps: see [Shiprocket](#shiprocket-phase-7-sign-off) above
- [ ] The customer gets the shipped email with tracking

### Post-purchase
- [ ] Customer cancels before dispatch → stock restored; an online payment is refunded from Admin → Refund
- [ ] Return request within the window → admin approves → books the courier pickup → picked up → received → refund processed → customer emails (pickup details, refund with amount)
- [ ] Contact form and help chat: the customer gets a reference and a confirmation email; the message reaches `ADMIN_ALERT_EMAIL`
- [ ] A new order sends the alert to `ADMIN_ALERT_EMAIL`
- [ ] Abandoned-cart email (opted-in test account, wait for the delay): images load, **Unsubscribe** works and turns off marketing in the profile
- [ ] With a GA4 ID set: the consent banner appears; after **Allow analytics**, GA4 → Realtime shows the visit, and DebugView shows `purchase` once after a test order
- [ ] `https://<domain>/sitemap.xml` and `/robots.txt` load; submit the sitemap in Google Search Console
- [ ] Review: submit → pending → approve in admin → appears on product with updated rating
- [ ] Printable invoice from Account → Orders; **Download PDF** gives the same one-page invoice
- [ ] With email set up ([EMAIL_AND_INVOICES.md](EMAIL_AND_INVOICES.md)): move a test order to Shipped → the customer gets the shipped email and a separate tax invoice email with the PDF attached (once); Admin → order → Tax invoice → **Email invoice** sends it again and the list shows *Emailed*; **WhatsApp** opens a chat with the customer's number and the invoice link

### Admin
- [ ] A non-admin account gets "no access" at `/admin`, and admin callables are refused
- [ ] Create a product with images and video, generate variants, set stock, publish, and see it on the storefront
- [ ] Inventory adjust shows up in the history; low-stock filter
- [ ] Reports: date ranges, daily/weekly/monthly views, CSV exports open correctly in Excel or Sheets
- [ ] Settings change (e.g. shipping fee) reflects in the checkout total
- [ ] Owner adds and removes an admin
- [ ] Content: change the promo banner's text, link and photo; check the homepage on a phone and a desktop
- [ ] Invoices: in Admin → Settings → Invoice & business details (owner only) enter the details from the GST certificate (or open **Paste details**, paste a "Label: value" list or the text copied from the GST certificate and press **Fill the form**: legal name, trade name, address, GSTIN and, worked out from the GSTIN, PAN and state are filled in, plus empty HSN codes; nothing is saved and the confirmation stays unticked; a valid GSTIN typed by hand also fills an empty PAN and state), press **Fill suggested HSN codes** (it fills only empty category fields, grouped Men / Women / Kids, each with what the heading covers: 6201 men's jackets, coats and windcheaters, 6202 women's and kids', 6110 hoodies, sweatshirts and knitwear, 6109 T-shirts, 6203 / 6204 trousers and jeans, 6205 / 6206 shirts, 6505 caps), tick the confirmation and save. Open a confirmed order's invoice: "Tax Invoice · Original for recipient"; a strip with invoice no. (like DI/26-27/00001), invoice date, order no., order date, place of supply with state code and reverse charge "No"; Sold by shows the trade name, the legal name, address, GSTIN, PAN and state code; bill-to and ship-to show the state code; each line has its HSN, quantity in PCS, rate, discount, taxable value, GST % and CGST + SGST (Punjab) or IGST (other states); an HSN-wise tax summary (shipping / COD fee counted with the goods); a totals box with total GST and a grand total equal to the order total; the amount in words, payment, declaration, terms, "For <trade name>" and the authorised signatory. Print / save as PDF gives one clean A4 page per invoice. Before the details are confirmed customers see an order summary marked "Pending" and admins a draft
- [ ] Payments page totals match the Razorpay dashboard for the same days
- [ ] Media → Unused uploads: delete one; the storefront still shows every product photo

### Non-functional
- [ ] Lighthouse mobile: Performance ≥ 80, Accessibility ≥ 95, SEO ≥ 95 on home and product pages
- [ ] Keyboard-only: navigate menu, add to bag, checkout
- [ ] `https://<domain>/sitemap.xml` and `/robots.txt` load; sharing a product link shows its image and title
