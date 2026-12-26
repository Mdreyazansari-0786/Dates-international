# Go-live checklist

What is left before DATES takes real orders, in order. Each step links to the guide that has the details.

**Where things stand (December 2026):** the shop, admin panel, GST tax invoice (page, PDF, email, WhatsApp link), Razorpay test payments and Shiprocket are built and tested on the local emulators. On your PC (Spark plan, `npm run backend:local`) a Razorpay test payment worked. Nothing has been deployed yet, and no real money or real courier has been used.

Legend: 🟢 you can do it now on your PC · 🔵 needs the Blaze plan (deployed site) · 🟡 needs someone outside (CA, lawyer, Razorpay, Shiprocket)

---

## A. Do now, on your PC (Spark)

### A1. Business details for invoices 🟢
- [ ] **Admin → Settings → Invoice & business details**: legal name, trade name, address, state, GSTIN, PAN, signatory, contact email and phone. Press **Fill suggested HSN codes**, tick "I have checked these details", **Save**.
- [ ] Open any order's invoice and check every line once.

### A2. Store settings that customers see 🟢
The footer, the Contact page and every invoice show the support email and phone. Until you change them they show **placeholders** (`care@dates.example`, `+91 00000 00000`).
- [ ] **Admin → Settings → Store settings**: support email, support phone, announcement bar text.
- [ ] Shipping charges, free-shipping limit, COD fee and COD maximum, return window (days), low-stock level.
- [ ] Homepage promo banner: it says "15% off … with code OUTER15". OUTER15 is a demo coupon (see A4). Keep the coupon, or change the banner.

### A3. Email: order updates and the invoice PDF 🟢
- [ ] Make a Gmail App Password and switch the backend to Gmail: [EMAIL_AND_INVOICES.md](EMAIL_AND_INVOICES.md) (about 10 minutes).
- [ ] Set `ADMIN_ALERT_EMAIL` so new orders and customer messages reach you.
- [ ] Place a COD test order with your own email: the confirmation arrives. **Email invoice** on the order: the PDF arrives. Mark it Shipped: the shipped email arrives.

### A4. Real products 🟢
The 23 products came from the demo catalogue. They use your DATES photos, but **their prices, sizes and stock are placeholders**, and their pages say "Demo listing".
- [ ] For each product: **Admin → Products → the product**: real price (and sale price if any), sizes, colours, description and fabric. Then add the real stock (Variants → stock, or Inventory → Adjust).
- [ ] When a product is right, press **Mark as a real product** on its page. The "Demo listing" note goes, and the product, its sizes and its category are kept for good (the demo clean-up never removes them).
- [ ] Products you do not sell: untick **Published**, or leave them as demo and remove them all at the end with the clean-up below.
- [ ] Coupons: **Admin → Coupons** lists WELCOME10, DATES500 and OUTER15 with a DEMO tag. Turn off any you do not want, or make your own.
- [ ] New products for the categories that have no photos yet (shirts, T-shirts, jeans, pants, cord sets, capri, caps). Uploading photos in the admin panel needs Cloud Storage, which needs Blaze (section B).
- [ ] Once every product you sell is marked real: remove what is left of the demo catalogue (from the project folder, with your service-account key):
  ```powershell
  $env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\your-service-account.json"
  node backend/scripts/seed.mjs --purge-demo --project <your-project-id> --allow-production
  ```
  **Never run `seed.mjs` without `--purge-demo` on your real project again:** loading the demo catalogue writes over products with the same names.

### A5. Real Shiprocket 🟢🟡
- [ ] [backend/README.md → Phase 4](../backend/README.md#phase-4-your-real-shiprocket-account): API user, pickup address named exactly like `SHIPROCKET_PICKUP_LOCATION` (`Ludhiana Warehouse` unless you change it), wallet recharge.
- [ ] One real shipment: AWB, label, pickup. For the first COD parcel, check that the COD amount in Shiprocket equals the order total.

### A6. Things to confirm with your CA 🟡
- [ ] HSN codes per category and the GST rates (5 % up to ₹2,500 per piece, 18 % above).
- [ ] The invoice format and numbering (DI/26-27/00001 …).
- [ ] How to handle returns and cancellations after an invoice: the site does **not** make credit notes yet; your CA records them.

### A7. Legal pages 🟡
The Privacy policy, Terms, Returns and Shipping pages (`/help/…`) are **drafts**.
- [ ] Have them checked by a lawyer or your CA. India's consumer-protection rules for online sellers expect the seller's legal name and address, customer-care contact and a grievance officer on the site; the privacy policy should match the data protection law. Send the final text and we will put it in.

### A8. Remove the test data, last thing before launch 🟢
Test orders on your real project would show up in reports and the customer's order list, and **test invoices use up invoice numbers** (GST wants one unbroken series).
- [ ] In the Firebase console → Firestore, delete your test **orders** and their **payments**, **paymentAttempts**, **refunds**, **returns**, **shipments** and **notifications** documents.
- [ ] Delete the document **counters → invoice-26-27**, so the first real invoice is DI/26-27/00001. Do this only once no test order with an invoice is left.
- [ ] Delete test customer accounts you made (Authentication → Users, and their `users` document).

---

## B. Go live (needs the Blaze plan)

The Spark setup only works on your PC: other people cannot check out, and payment and courier webhooks cannot reach it. A real shop needs the backend deployed.

**Website on Hostinger:** do B1 to B4 with [HOSTING_GUIDE.md](HOSTING_GUIDE.md) (printable PDF: [DATES_Hosting_Guide.pdf](DATES_Hosting_Guide.pdf)). It replaces the Firebase Hosting and custom-domain steps below with `npm run build:hostinger` and an upload to Hostinger.

### B1. Blaze and deploy 🔵
- [ ] Firebase console → Upgrade to **Blaze**. Then Google Cloud → Billing → **Budget alert** (for example ₹2,000 a month).
- [ ] Turn on **Cloud Storage** (admin photo uploads).
- [ ] Put the secrets in Secret Manager (`npx firebase functions:secrets:set …`): Razorpay key secret and webhook secret, Shiprocket email, password and webhook token, `EMAIL_API_KEY` (the Gmail App Password). [CONFIGURATION.md §3](CONFIGURATION.md#3-cloud-functions-secrets-secret-manager).
- [ ] Remove `MOCK_SHIPROCKET_BASE` from `backend/functions/.env.<project>`.
- [ ] Deploy rules, indexes, storage, functions and hosting: [DEPLOYMENT.md §3](DEPLOYMENT.md#3-check-build-and-deploy).
- [ ] In `frontend/.env.local`, remove `VITE_LOCAL_BACKEND=true` before building, so the "Test setup" bar goes away. (Hostinger: put `VITE_LOCAL_BACKEND=false` in `frontend/.env.production.local` instead, which keeps your PC setup as it is.)

### B2. Domain 🔵
- [ ] Buy the domain (for example dates-something.in) and connect it: Firebase → Hosting → Add custom domain.
- [ ] Add it to Authentication → Settings → **Authorised domains**.
- [ ] Set `SITE_URL` (backend) and `VITE_SITE_URL` (frontend) to `https://<your domain>`, rebuild, redeploy. The links in emails and invoices use it.

### B3. Webhooks 🔵
- [ ] Razorpay (test mode first): webhook URL and secret: [CONFIGURATION.md §4](CONFIGURATION.md).
- [ ] Shiprocket: tracking webhook URL with the token: [CONFIGURATION.md §5](CONFIGURATION.md).

### B4. Full test on the live site, still in Razorpay test mode 🔵
- [ ] The manual checklist in [TESTING.md](TESTING.md): accounts, phone OTP (real SMS works on Blaze), Google sign-in, browsing, checkout, payment success, failure and retry, emails, invoice, shipping, returns and refunds, admin.
- [ ] On a real iPhone (Safari) and an Android phone: checkout and the Razorpay window.

### B5. Real payments 🟡🔵
- [ ] Finish Razorpay **KYC** and activate live mode.
- [ ] Replace the test key id and secret with the **live** ones, and add a **live** webhook with its own secret. Redeploy.
- [ ] One real low-value order with your own card or UPI, then refund it from the admin panel.

### B6. Safety nets 🔵
- [ ] Firestore → Disaster recovery: point-in-time recovery and a daily backup ([DEPLOYMENT.md §10](DEPLOYMENT.md#10-monitoring-and-backups-set-once)).
- [ ] Error alerts on function errors, and an uptime check on the homepage.
- [ ] App Check (reCAPTCHA Enterprise), recommended before you advertise. It is not wired into the code yet; ask for it when you have the real domain.

### B7. Be found 🔵
- [ ] Google Search Console: add the domain and submit `https://<domain>/sitemap.xml`.
- [ ] Optional: Google Analytics ID and Instagram/Facebook/YouTube links in **Admin → Content, SEO & team**.

---

## C. After launch (not blocking)
- Credit notes for returns of invoiced orders (today your CA records them).
- Automatic WhatsApp or SMS messages (needs a WhatsApp Business / DLT-registered SMS account): [EMAIL_AND_INVOICES.md](EMAIL_AND_INVOICES.md#automatic-sms-or-whatsapp-messages-not-built-yet).
- Phone speed: re-measure Lighthouse on the live site ([KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md#performance-measured-in-phase-10-see-project_statusmd-15)).
- A manual screen-reader check, and Firefox.

Everything still open is also listed in [PENDING_CREDENTIALS.md](PENDING_CREDENTIALS.md) and [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
