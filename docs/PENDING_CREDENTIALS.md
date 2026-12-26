# Pending credentials and decisions (store owner)

Nothing below has been invented or filled with placeholders that pretend to work. Until each item is provided, the matching feature runs only against local test doubles (development) or reports itself as "not configured" (production).

| # | Item | Needed for | Where it goes | Status |
| --- | --- | --- | --- | --- |
| 1 | Firebase project on the **Blaze** plan (region asia-south1) | Everything in production | `firebase use`, `frontend/.env.local` | ⏳ Pending |
| 2 | Firebase web app config | Storefront connecting to the project | `frontend/.env.local` (`VITE_FIREBASE_*`) | ⏳ Pending |
| 3 | Auth providers enabled: Email, Google, Phone; authorised domain | Sign-in | Firebase console | ⏳ Pending |
| 4 | Razorpay **test** key id + secret | Test-mode payments — **blocks Phase 6 sign-off** ([TESTING.md](TESTING.md#razorpay-test-mode-phase-6-sign-off)) | `RAZORPAY_KEY_ID` param, `RAZORPAY_KEY_SECRET` secret | 🟡 Test keys set on the owner's computer; the owner reports a successful test payment (order shown as Paid) on the Spark setup, 12 Dec 2026. Webhook cases 4–5 still need a deployed backend |
| 5 | Razorpay webhook secret (test, later live) | Reliable payment confirmation and refunds | `RAZORPAY_WEBHOOK_SECRET` secret | ⏳ Pending |
| 6 | Razorpay **live** keys (after KYC) | Real payments | same as 4–5 | ⏳ Pending |
| 7 | Shiprocket API user email + password | Serviceability, shipments, AWB, labels, pickup — **blocks Phase 7 sign-off** ([TESTING.md](TESTING.md#shiprocket-phase-7-sign-off)) | `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD` secrets (Spark: `backend/functions/.secret.local`, [backend/README.md Phase 4](../backend/README.md#phase-4-your-real-shiprocket-account)) | 🟡 Account created by the owner; API user and first real shipment still to do |
| 8 | Shiprocket pickup address nickname for the Ludhiana 141008 warehouse | Shipment creation | `SHIPROCKET_PICKUP_LOCATION` param | ⏳ Pending (default `Ludhiana Warehouse` must match exactly) |
| 9 | Shiprocket webhook token | Tracking updates (webhook URL ends in `/courierWebhook`) | `SHIPROCKET_WEBHOOK_TOKEN` secret | ⏳ Pending |
| 10 | Email sender: a Gmail account + App Password, or Resend API key + verified domain | Customer emails (order updates, tax invoice PDF) and admin alerts | `EMAIL_PROVIDER=smtp` + `SMTP_USER` + `EMAIL_FROM`, or `EMAIL_PROVIDER=resend`; the password/key as the `EMAIL_API_KEY` secret ([EMAIL_AND_INVOICES.md](EMAIL_AND_INVOICES.md)) | ⏳ Pending (emails are logged, not sent) |
| 11 | Admin alert email | New-order alerts, customer support messages, low-stock digest | `ADMIN_ALERT_EMAIL` param | ⏳ Pending |
| 12 | Domain name + DNS access | Production URL, SEO, auth domain, email | Firebase Hosting, `SITE_URL`, `VITE_SITE_URL` | ⏳ Pending |
| 13 | Store owner's email | First owner/admin account | `backend/scripts/make-admin.mjs` | ⏳ Pending |
| 14 | Business details: legal name, address, GSTIN, HSN codes, support phone and email | Invoices, footer, legal pages | Admin → Settings; invoice template | ⏳ Pending |
| 15 | Reviewed legal text: privacy policy, terms, returns policy | Compliance | `frontend/src/pages/help/Help.tsx` | ⏳ Pending (current text is a reasonable draft, not legal advice) |
| 16 | Real prices, sizes and stock for the 23 products (photos are the owner's own DATES photos); photos for shirts, t-shirts, jeans, pants, cord sets, capri and caps | Launch | Admin → Products | 🟡 Photos supplied; prices and stock are placeholders |
| 17 | Instagram, Facebook, YouTube profile links | Footer icons (hidden until set) | Admin → Content, SEO & team → Social & analytics | ⏳ Pending (no placeholder links are shown) |
| 19 | Google Analytics 4 measurement ID (`G-…`, public) | Visitor analytics with consent | Admin → Content, SEO & team → Social & analytics | ⏳ Optional (analytics is off until set) |
| 18 | App Check: reCAPTCHA Enterprise site key | Only the real site can call the functions (recommended before launch) | Firebase console → App Check; `VITE_` site key | ⏳ Pending (not wired yet; needs the real project) |

## External verification still to do
These integrations are **implemented and tested only against local test doubles**. Each needs a pass with real credentials ([TESTING.md](TESTING.md)):
- Razorpay: order creation, Checkout (UPI, cards, net banking, wallets), signature verification, payment fetch, webhooks, refunds
- Shiprocket: auth token, serviceability, adhoc order creation, AWB assignment, label, manifest, pickup, tracking, webhook payload format, cancellation
- Email: delivery through the chosen sender (Gmail App Password or Resend with domain authentication); the invoice PDF arrives attached
- Firebase phone auth (reCAPTCHA plus SMS delivery in India) and Google sign-in on the production domain
