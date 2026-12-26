# API and environment configuration

There are two places configuration lives. **Never mix them up.**

| Where | Visible to | Use for |
| --- | --- | --- |
| `frontend/.env.local` (`VITE_*`) | **Every visitor's browser** | Public identifiers only: Firebase web config, region, site URL |
| Cloud Functions params and secrets | Server only | Razorpay secret, webhook secrets, Shiprocket login, email API key |

## 1. Web app (`frontend/.env.local`, copy from `frontend/.env.example`)

| Variable | Production value |
| --- | --- |
| `VITE_USE_EMULATORS` | `false` |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID` | From Firebase console → Project settings → Your apps → Web app. (These are public identifiers, not secrets.) |
| `VITE_FUNCTIONS_REGION` | `asia-south1` |
| `VITE_SITE_URL` | e.g. `https://www.dates.in` |
| `VITE_MOCK_RAZORPAY_BASE` | remove (emulator only) |
| `VITE_LOCAL_BACKEND` | remove. **Spark plan only:** `true` sends the callable functions to the backend running on your computer (`npm run backend:local`) while sign-in and the database use the real project. Template: `frontend/.env.spark.example`; guide: [backend/README.md](../backend/README.md). |

The Razorpay **key id** (public) is not configured in the web app. The server returns it with each order, so it always matches the server's key secret.

## 2. Cloud Functions parameters (non-secret)
Put these in `backend/functions/.env.<project-id>` (template: `backend/functions/env.spark.example`) or answer the prompts on first deploy. Nothing here is secret, but the file is git-ignored because this repository is public and it names your project.

| Param | Example | Purpose |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | `rzp_live_xxxxxxxx` | Public key id (use `rzp_test_…` while testing) |
| `SITE_URL` | `https://www.dates.in` | Links in emails, sitemap, canonical URLs |
| `EMAIL_PROVIDER` | `resend` | `resend` or `smtp` (e.g. Gmail) sends real email. `log` only records to `notifications` with status `skipped`. |
| `EMAIL_FROM` | `DATES <orders@dates.in>` | Resend: an address on a domain verified with Resend. Gmail: the Gmail address itself |
| `SMTP_USER` | `yourstore@gmail.com` | `smtp` only: the account that sends (its password is the `EMAIL_API_KEY` secret: a Gmail App Password) |
| `SMTP_HOST`, `SMTP_PORT` | `smtp.gmail.com`, `465` | `smtp` only; the defaults are Gmail's |
| `ADMIN_ALERT_EMAIL` | `ops@dates.in` | Store-team inbox: new-order alerts, customer support messages (contact form and help chat) and the daily low-stock digest |
| `SHIPROCKET_PICKUP_LOCATION` | `Ludhiana Warehouse` | Must match the pickup location **nickname** in Shiprocket exactly |
| `SHIPROCKET_PICKUP_PINCODE` | `141008` | Origin for serviceability checks |

`backend/functions/.env.demo-dates` holds the emulator-only values (mock gateway URLs). It only applies to the `demo-dates` project.

`MOCK_SHIPROCKET_BASE` (and `MOCK_RAZORPAY_BASE`) only take effect inside the Functions emulator. The Spark setup sets `MOCK_SHIPROCKET_BASE=http://127.0.0.1:7072` to use the Shiprocket dummy API. A deployed function always calls the real APIs.

## 3. Cloud Functions secrets (Secret Manager)
```bash
firebase functions:secrets:set RAZORPAY_KEY_SECRET
firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
firebase functions:secrets:set SHIPROCKET_EMAIL
firebase functions:secrets:set SHIPROCKET_PASSWORD
firebase functions:secrets:set SHIPROCKET_WEBHOOK_TOKEN
firebase functions:secrets:set EMAIL_API_KEY
```
For the emulator, `backend/functions/.secret.local` holds **fake** values that only match the mock gateways (created by `npm run setup`, git-ignored).

## 4. Razorpay
1. Dashboard → Account & Settings → API Keys → generate a **Test** key pair first. Set `RAZORPAY_KEY_ID` (param) and `RAZORPAY_KEY_SECRET` (secret).
2. Dashboard → Webhooks → Add:
   - URL: `https://asia-south1-<project-id>.cloudfunctions.net/razorpayWebhook`
   - Secret: a long random string. Store the same value as `RAZORPAY_WEBHOOK_SECRET`.
   - Events: `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`
   - `payment.authorized` matters only if the account is set to manual capture: the server then captures the payment (after checking the amount) before confirming the order. With automatic capture it is harmless.
3. Payment methods (UPI, cards, net banking, wallets) are enabled in the Razorpay dashboard. Checkout shows whatever is active on the account.
4. Run [TESTING.md § Razorpay test mode](TESTING.md#razorpay-test-mode-phase-6-sign-off) in test mode, then switch to live keys.

## 5. Shiprocket
On the Spark plan (backend on your computer), follow [backend/README.md, Phase 4](../backend/README.md#phase-4-your-real-shiprocket-account) instead: the login goes in `backend/functions/.secret.local` and there is no webhook.

1. Create an **API user** (Settings → API → Configure → Create API user). It must be a different email from the main login. Set `SHIPROCKET_EMAIL` / `SHIPROCKET_PASSWORD` secrets. The server exchanges them for a token and caches it.
2. Settings → Pickup addresses: add the Ludhiana warehouse (PIN **141008**) and verify its phone number. Use its **nickname** as `SHIPROCKET_PICKUP_LOCATION` (default `Ludhiana Warehouse`). Then Admin → Settings → **Check Shiprocket setup** confirms the login works and the address exists with PIN 141008.
3. Settings → API → Webhooks: URL `https://asia-south1-<project-id>.cloudfunctions.net/courierWebhook`. Set the token to a random string and store it as `SHIPROCKET_WEBHOOK_TOKEN` (sent in the `x-api-key` header).
   - The function is named `courierWebhook` because Shiprocket refuses webhook URLs containing "shiprocket", "kartrocket", "sr" or "kr". If your Firebase project id contains one of those, use a custom domain (Firebase Hosting rewrite to the function) for the webhook URL.
   - If a webhook is missed, the `syncShipments` job refreshes tracking for active shipments every 3 hours.
4. Until Shiprocket is configured, checkout still works. The PIN check reports "couriers not configured", and admin shipping actions explain what is missing.

## 6. Email (Resend or Gmail)
1. Create a Resend account and verify the sending domain (SPF/DKIM DNS records).
2. Set `EMAIL_PROVIDER=resend`, `EMAIL_FROM`, and the `EMAIL_API_KEY` secret.

Or send from a Gmail account (simplest; about 500 emails a day): `EMAIL_PROVIDER=smtp`, `SMTP_USER`, `EMAIL_FROM`, and a Gmail App Password as the `EMAIL_API_KEY` secret. Step by step: [EMAIL_AND_INVOICES.md](EMAIL_AND_INVOICES.md).

3. Emails sent to customers: welcome, order confirmation, payment failed, packed, shipped (with tracking), the GST tax invoice as a PDF attachment (when the order ships, and on demand from the admin order page), out for delivery, delivered, cancelled, returned to origin, every refund with its amount (full or partial), return updates and courier pickup details, support message confirmation (with a reference), abandoned cart (opt-in only). To `ADMIN_ALERT_EMAIL`: new-order alert, support messages, low-stock digest.
4. Abandoned-cart emails carry a one-click unsubscribe link (`/unsubscribe?t=…`, served by the `unsubscribe` function through the Hosting rewrite in `firebase.json`) and the `List-Unsubscribe` headers Gmail and Yahoo require for bulk senders. Order and delivery emails are not affected by unsubscribing.

## 7. Firebase Authentication providers
Firebase console → Authentication → Sign-in method:
- **Email/Password**: enable.
- **Google**: enable and set the support email. Add your domain under Settings → Authorised domains.
- **Phone**: enable. Phone OTP uses reCAPTCHA (invisible) and needs the **Blaze** plan for SMS beyond the free quota. Add test numbers in the console for QA.
- **SMS region policy** (Authentication → Settings): set it to **allow India only**. This blocks SMS-pumping fraud, where bots trigger paid OTP texts to premium numbers abroad.
- **Password policy** (Authentication → Settings): require at least 8 characters, matching the sign-up form.
- **Email enumeration protection**: leave on (the default). The reset form already shows the same message whether or not the email exists.
- **User account linking**: keep "Link accounts that use the same email" (the default), so a customer who signs up with email and later uses Google with the same address keeps one account and one order history.
- **Authorised domains**: add the live domain (and the `*.web.app` domain while testing). Google sign-in and email links only work on listed domains.
- **Email templates** (Authentication → Templates): set the sender name to DATES and the action URL to your domain.

## Google Analytics 4 (optional)

1. In Google Analytics create a GA4 property and a **Web** data stream for the site. Copy its **Measurement ID** (`G-XXXXXXXXXX`).
2. Paste it in **Admin → Content, SEO & team → Social & analytics** and save. It is a public ID, not a secret, and is not set in any `VITE_` variable. Empty means analytics is off.
3. Visitors see a consent banner. Nothing is loaded from Google and no events are kept until they choose **Allow analytics**; they can change their choice with **Cookie settings** in the footer.
4. Events: `page_view`, `search`, `view_item`, `add_to_cart`, `add_to_wishlist`, `begin_checkout`, `purchase` (once per order, only after the server confirmed payment or COD; `transaction_id` is the order number). Advertising storage stays denied.
5. With the emulators (`VITE_USE_EMULATORS=true`) Google is never contacted; events only go to `window.dataLayer`.

## Social links

Instagram, Facebook and YouTube profile links are set in **Admin → Content, SEO & team → Social & analytics**. Only full `https://` links are accepted. An icon appears in the footer only when its link is set.
