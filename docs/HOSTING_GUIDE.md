# DATES: putting the website live

**Website on Hostinger · backend on Firebase (Blaze plan)**

This guide takes the DATES shop from your computer to the internet, one step at a time. Every command is for **Windows PowerShell**, run in your project folder. A printable copy is in [DATES_Hosting_Guide.pdf](DATES_Hosting_Guide.pdf).

Wherever you see these, type your own value:

| In this guide | Replace with | Where to find it |
| --- | --- | --- |
| `<your-project-id>` | Your Firebase project id | Firebase console → ⚙ Project settings → General → Project ID |
| `yourdomain.in` | Your domain, without `www` | The domain you bought |
| `https://www.yourdomain.in` | The address customers will type | Use the `www.` form (recommended) or the plain one, but always the same one |

---

## 1. What goes where

| Part of the shop | Where it runs | What it does |
| --- | --- | --- |
| **Website**: pages, photos, videos, the admin panel | **Hostinger**, in `public_html` | What visitors see. Plain files plus two small helper files (`.htaccess` and `fn.php`) |
| **Backend**: prices, orders, stock, Razorpay, Shiprocket, emails, invoices, scheduled jobs | **Firebase Cloud Functions** (Blaze plan), Mumbai region | Everything that must be trusted. The browser can never set a price, a discount, a payment status or a stock level |
| **Database, sign-in, product photo uploads** | **Firebase** Firestore, Authentication and Storage | Already used by your Spark setup. Your products, settings and owner account stay exactly as they are |

**Why the backend cannot go on Hostinger.** It is written as Firebase Cloud Functions, which run only on Google's servers. Hostinger's normal web hosting runs PHP websites, not this code. Moving it would mean rewriting and re-testing the payment, stock and security code. Firebase Blaze is the safe and simple choice.

**What `fn.php` does.** Four addresses on your domain need the backend: product pages for Google and WhatsApp previews (`/product/...`), `/sitemap.xml`, `/robots.txt` and the email `/unsubscribe` link. `fn.php` passes only these four to Firebase and returns the answer. It holds no passwords or keys, and nothing else can be reached through it.

**What it costs.**
- **Hostinger:** any normal web hosting plan with PHP works, for example Premium or Business. You do not need the Node.js plan or a VPS.
- **Firebase Blaze:** you pay only for what you use beyond a free monthly allowance. A new shop usually stays inside most of it.
  - There is always a small charge for storing the deployed backend code and the secrets.
  - Set the budget alert in step 3.2 so you always know what you spend.

---

## 2. Before you start

You need:

- [ ] The project on your PC, working with `npm run backend:local` and `npm run dev` (your current Spark setup).
- [ ] The pre-launch list in [GO_LIVE_CHECKLIST.md](GO_LIVE_CHECKLIST.md), section A, done or nearly done: invoice details, store settings, real products, email.
- [ ] A **Hostinger** web hosting plan and your **domain**. The domain is simplest if bought at Hostinger too.
- [ ] A debit or credit card for the Firebase Blaze plan.
- [ ] **Razorpay**: your test keys now. Live keys come later, after KYC (step 10).
- [ ] **Shiprocket**: the API user email and password you already use. Your pickup address must be verified.
- [ ] **Gmail App Password** for sending order emails and invoices ([EMAIL_AND_INVOICES.md](EMAIL_AND_INVOICES.md)).

Time: about 2–3 hours the first time, plus waiting for the domain and SSL (up to a day).

> **Safety rules for the whole guide**
> - Never paste a secret (Razorpay key secret, Shiprocket password, Gmail App Password, webhook secrets, the service-account key) into a chat, an email, a screenshot or any file in the `frontend` folder.
> - Secrets go only into the `npx firebase functions:secrets:set` prompts below.
> - Turn on two-step login for your Google, Hostinger, Razorpay and Shiprocket accounts.

---

## 3. Firebase: switch to Blaze

### 3.1 Upgrade the plan
1. Open the [Firebase console](https://console.firebase.google.com) → your project.
2. Bottom left, next to **Spark**, click **Upgrade** → choose **Blaze**.
3. Create a billing account and add your card. Confirm.

### 3.2 Budget alert (do not skip)
1. In the upgrade screen, or at [console.cloud.google.com](https://console.cloud.google.com) → **Billing → Budgets & alerts → Create budget**:
   - Projects: your project.
   - Amount: for example **₹1,000** a month.
   - Alerts at 50 %, 90 % and 100 %, by email.
2. An alert **warns** you. It does not stop charges. If one arrives unexpectedly, look at **Billing → Reports** and the Functions logs.

### 3.3 Turn on Storage (product photo uploads)
1. Firebase console → **Build → Storage → Get started** → production mode → location **asia-south1 (Mumbai)** if offered → **Done**.
2. Copy the bucket name shown at the top (it ends in `.firebasestorage.app` or `.appspot.com`).
3. Check `frontend\.env.local` has it as `VITE_FIREBASE_STORAGE_BUCKET=`.

### 3.4 Allow your domain to use sign-in
Firebase console → **Authentication → Settings → Authorised domains → Add domain**, then add:
- `yourdomain.in`
- `www.yourdomain.in`
- Hostinger's temporary address, if you want to test on it before the domain works (shown in hPanel).

Without this, Google sign-in and phone OTP fail with *auth/unauthorized-domain*.

### 3.5 Phone sign-in protection
Authentication → **Settings → SMS region policy** → allow **India** only. This blocks bots from sending paid OTP texts abroad.

---

## 4. Backend settings for the live site

### 4.1 Normal settings (not secret)
Open your backend settings file:
```powershell
notepad backend\functions\.env.<your-project-id>
```
Make these lines look like this (keep the other lines):
```ini
SITE_URL=https://www.yourdomain.in
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
EMAIL_PROVIDER=smtp
SMTP_USER=yourstore@gmail.com
EMAIL_FROM=DATES <yourstore@gmail.com>
ADMIN_ALERT_EMAIL=yourstore@gmail.com
SHIPROCKET_PICKUP_LOCATION=Ludhiana Warehouse
SHIPROCKET_PICKUP_PINCODE=141008
```
- **`SITE_URL`** must be exactly the address customers use. It goes into emails, the sitemap and Google's links.
- **`RAZORPAY_KEY_ID`**: keep your **test** key until step 10.
- **`SHIPROCKET_PICKUP_LOCATION`** must match your pickup address nickname in Shiprocket letter for letter.
- **Delete** the line `MOCK_SHIPROCKET_BASE=...` if it is still there.
- Save and close.

### 4.2 Secrets (stored in Google Secret Manager)
On Spark, your secrets were in `backend\functions\.secret.local` on your PC. The live backend cannot read that file. Store each secret once in Google's Secret Manager.

**First, make two random strings for the webhooks.** Run this twice and keep each result in a safe place, such as a password manager:
```powershell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 40 | ForEach-Object { [char]$_ })
```

**Then set the six secrets.** Run each command. When it asks for the value, paste it and press **Enter**. The value stays hidden as you paste: that is normal.
```powershell
npx firebase functions:secrets:set RAZORPAY_KEY_SECRET
npx firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
npx firebase functions:secrets:set SHIPROCKET_EMAIL
npx firebase functions:secrets:set SHIPROCKET_PASSWORD
npx firebase functions:secrets:set SHIPROCKET_WEBHOOK_TOKEN
npx firebase functions:secrets:set EMAIL_API_KEY
```

| Secret | What to paste |
| --- | --- |
| `RAZORPAY_KEY_SECRET` | Razorpay → API Keys → Key Secret (the test one for now) |
| `RAZORPAY_WEBHOOK_SECRET` | Your first random string (you also type it into Razorpay in step 8) |
| `SHIPROCKET_EMAIL` | The Shiprocket **API user** email |
| `SHIPROCKET_PASSWORD` | That API user's password |
| `SHIPROCKET_WEBHOOK_TOKEN` | Your second random string (you also type it into Shiprocket in step 8) |
| `EMAIL_API_KEY` | The 16-letter Gmail App Password, without spaces |

If the CLI asks to enable the Secret Manager API, answer **Yes**.

---

## 5. Check and deploy the backend

Run these in order, in your project folder:
```powershell
npx firebase login
npx firebase use
npm run install:all
npm run typecheck
npm run build
```
- `npx firebase use` must print **your** project id. If not, run `npx firebase use --add` and choose it.
- `typecheck` and `build` must finish without red errors.

**Deploy the database rules, indexes and Storage rules:**
```powershell
npx firebase deploy --only firestore:rules,firestore:indexes,storage
```
If it asks to let Storage read Firestore for its rules, answer **Yes**. Without this, admin photo uploads are refused.

**Deploy the backend:**
```powershell
npx firebase deploy --only functions
```
- The first deploy takes 5–15 minutes.
- If it asks to enable APIs (Cloud Build, Artifact Registry, Cloud Scheduler, Eventarc and others), answer **Yes**.
- If it asks how many days to keep container images, accept the suggested number. This avoids storage charges.
- If it stops with *"secret ... not found"*, set that secret (step 4.2) and run the deploy again.

**Check:** Firebase console → **Build → Functions** lists the DATES functions in **asia-south1** with no warnings.

> **From now on, do not run `npm run backend:local` with your real project.** The live backend does that job. Running both would send some emails and scheduled jobs twice.
>
> To try changes safely on your PC, use the offline test setup in [TESTING.md](TESTING.md): `npm run emulators:fresh`, `npm run seed`, `npm run mocks`, `npm run dev`. It uses fake data and fake payments.

---

## 6. Build the website package

### 6.1 Website settings for the live build
Create the file `frontend\.env.production.local`:
```powershell
notepad frontend\.env.production.local
```
Notepad asks to create it: click **Yes**. Put in exactly these two lines and save:
```ini
VITE_LOCAL_BACKEND=false
VITE_SITE_URL=https://www.yourdomain.in
```
Everything else (your Firebase web config) still comes from `frontend\.env.local`, which you do not change. Your PC setup keeps working as before. These files are never uploaded to GitHub.

### 6.2 Make the package
```powershell
npm run build:hostinger
```
- First it **checks your settings**, then builds, checks the built files for secrets, and packs everything.
  - Every line should start with **✓**.
  - A line with **!** is a warning to read.
  - A line with **✗** stops the build and says exactly what to fix.
- At the end it prints: **`✓ hostinger-site.zip is ready`**. The zip is in your project folder.
- It also shows the backend address it will use, `https://asia-south1-<your-project-id>.cloudfunctions.net`. Check that the project id is yours.

---

## 7. Hostinger: domain, SSL and upload

Menu names in hPanel can change a little over time. Look for the closest match.

### 7.1 Connect the domain
- **Domain bought at Hostinger:** add the website for that domain in **hPanel → Websites → Add website**. Choose an empty or custom website, not a website builder or WordPress. The domain connects automatically.
- **Domain bought elsewhere:** in your domain company's panel, change the **nameservers** to the two Hostinger shows you in hPanel. It can take a few hours, up to 24, to start working.

### 7.2 Free SSL (the padlock)
hPanel → your website → **Security → SSL** → install the free SSL for `yourdomain.in`. Wait until it shows **Active**.

You do not need Hostinger's "force HTTPS" switch: the package already sends every visitor to `https://`.

### 7.3 PHP version
hPanel → **Advanced → PHP Configuration** → choose **PHP 8.2 or newer** → Save.

### 7.4 Upload the website
1. hPanel → **Files → File Manager** → open **`public_html`**.
2. Delete what Hostinger put there, such as `default.php` or an old `index.php`. Keep the folder itself.
3. Click **Upload** → choose **`hostinger-site.zip`** from your project folder → wait until it finishes.
4. Right-click the zip → **Extract** → extract into **`public_html` itself**, not into a new folder.
5. Check that `public_html` now directly contains **`index.html`**, **`fn.php`**, **`.htaccess`** and the folders **`assets`**, **`images`**, **`videos`**, **`brand`**.
   - `.htaccess` starts with a dot, so File Manager may hide it. Turn on **Show hidden files** in its settings if you do not see it.
6. Delete `hostinger-site.zip` from `public_html`.

### 7.5 Clear the cache
If your plan has the Hostinger **CDN** or **Cache Manager** turned on: hPanel → **Performance** → purge or flush all cache.

Do this after every upload.

---

## 8. Webhooks

Razorpay and Shiprocket send updates **directly to Firebase**, not through Hostinger.

### Razorpay (in Test Mode first)
Dashboard → **Account & Settings → Webhooks → Add new webhook**:
- **URL:** `https://asia-south1-<your-project-id>.cloudfunctions.net/razorpayWebhook`
- **Secret:** your first random string (the same as `RAZORPAY_WEBHOOK_SECRET`).
- **Events:** `payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`.

### Shiprocket
**Settings → API → Webhooks**:
- **URL:** `https://asia-south1-<your-project-id>.cloudfunctions.net/courierWebhook`
- **Token** (sent as `x-api-key`): your second random string (the same as `SHIPROCKET_WEBHOOK_TOKEN`).

If a tracking update is missed, the backend also refreshes tracking every 3 hours by itself.

---

## 9. Test the live site (still test mode: no real money)

Use a phone and a computer. Tick each one:

- [ ] `https://www.yourdomain.in` opens with a padlock.
- [ ] `http://yourdomain.in` and `yourdomain.in` both jump to `https://www.yourdomain.in`.
- [ ] There is **no "Test setup" bar** at the top of the page.
- [ ] Open a category, then refresh the page (F5). It still loads.
- [ ] Create an account with email; sign in with Google; try phone OTP.
- [ ] Open a product → right-click → **View page source**. The product name appears in `<title>` near the top.
- [ ] `https://www.yourdomain.in/sitemap.xml` lists your products with your domain. `/robots.txt` loads.
- [ ] Place a **Cash on Delivery** order.
- [ ] Place an **online** order. In Razorpay's Test Mode window choose **UPI** and enter `success@razorpay`.
  - The order shows **Paid** in **Admin → Orders**.
  - Razorpay → Webhooks shows the deliveries as successful.
- [ ] The order confirmation email arrives (check spam the first time).
- [ ] **Admin → Settings → Check Shiprocket setup** passes.
  - Only create a shipment for an order you really want to send. With your real Shiprocket account it books a real courier, so cancel it in Shiprocket straight after a test.
- [ ] Admin: upload a product photo. It saves and shows on the product page.
- [ ] Firebase console → **Functions → Logs**: no red errors from your tests.

Something wrong? See section 13.

---

## 10. Switch on real payments

Only after everything in section 9 passes:

1. Finish **KYC** in Razorpay and switch the dashboard to **Live Mode** → **API Keys → Generate**.
2. In `backend\functions\.env.<your-project-id>` set `RAZORPAY_KEY_ID=rzp_live_...`.
3. Store the live secret (paste the **live** Key Secret when asked):
   ```powershell
   npx firebase functions:secrets:set RAZORPAY_KEY_SECRET
   ```
4. In **Live Mode**, add the webhook again, same URL and events, with a **new** random string. Store that string:
   ```powershell
   npx firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
   ```
5. Deploy the backend again:
   ```powershell
   npm run build
   npx firebase deploy --only functions
   ```
   The website does not need a new upload: it receives the key from the backend.
6. Place one small **real** order, then refund it from **Admin → Orders**.
7. Remove the test orders and demo data: [GO_LIVE_CHECKLIST.md](GO_LIVE_CHECKLIST.md), step A8.

---

## 11. Every update after launch

| You changed | Do this |
| --- | --- |
| Only the **website** (files in `frontend`) | `npm run build:hostinger` → upload and extract the new zip into `public_html` (overwrite) → purge the cache |
| The **backend** (files in `backend` or `shared`) | `npm run build` → `npx firebase deploy --only functions` |
| Database or Storage **rules** | `npx firebase deploy --only firestore:rules,firestore:indexes,storage` |
| Not sure | Do all of them: backend first, then the website |

Before each update, run `npm run typecheck`. For bigger changes, also run the automated tests in [TESTING.md](TESTING.md).

**Going back to an older version:**
- **Website:** keep each zip you upload, renamed with the date (for example `site-2026-12-26.zip`). To go back, upload and extract the previous one.
- **Backend:** check out the previous git commit and run `npx firebase deploy --only functions`.
- Deploys never change your data.

---

## 12. Safety settings (once, in the first week)

- **Firestore backups:** Firebase console → Firestore → **Disaster recovery**. Turn on point-in-time recovery and a daily backup kept for at least 14 days.
- **Error emails:** Google Cloud console → **Logging → Log-based alerts**, for errors from Cloud Functions, sent to your email.
- **Uptime check:** Google Cloud console → **Monitoring → Uptime checks** on `https://www.yourdomain.in/`.
- **Hostinger backups:** check that automatic backups are on for your plan.
- **Two-step login** on Google, Hostinger, Razorpay and Shiprocket.
- **The service-account key** (the JSON file) gives full control of your project.
  - Keep it outside the project folder and never share it.
  - If you no longer run the admin scripts, delete it in Firebase console → Project settings → Service accounts.
- **Team:** give staff their own admin login from **Admin → Content, SEO & team**. Never share the owner login.

---

## 13. Troubleshooting

| What you see | What to do |
| --- | --- |
| `build:hostinger` shows **✗ VITE_LOCAL_BACKEND is true** | Create `frontend\.env.production.local` (step 6.1) |
| **✗ VITE_SITE_URL** or **SITE_URL does not match** | Use the same `https://...` address in both files, then deploy the functions again (step 5) |
| The site shows a Hostinger page instead of DATES | `index.html` is not directly in `public_html`, or `default.php` is still there (step 7.4) |
| Refreshing a page like `/shop/men` gives *404* | `.htaccess` is missing or was extracted into a sub-folder. Show hidden files and check (step 7.4) |
| `/sitemap.xml` says *"The shop is busy"* | The backend is not reachable. Check Firebase → Functions shows the functions, and the backend address printed by `build:hostinger` has your project id |
| Checkout or sign-up shows an error | Firebase console → Functions → Logs shows the reason. Usually a secret is missing (step 4.2): set it and deploy the functions again |
| Google sign-in: *auth/unauthorized-domain* | Add the domain in Authorised domains (step 3.4) |
| No emails arrive | Check `EMAIL_PROVIDER=smtp`, `SMTP_USER` and the `EMAIL_API_KEY` secret (a Gmail **App Password**, not your normal password), then deploy the functions. See [EMAIL_AND_INVOICES.md](EMAIL_AND_INVOICES.md) |
| Razorpay webhook deliveries fail | The secret in Razorpay and `RAZORPAY_WEBHOOK_SECRET` must be the same. Set it again, then deploy the functions |
| You still see the old version | Purge the Hostinger cache (step 7.5), then press **Ctrl + F5** in the browser |
| Admin photo upload is refused | Storage is not turned on, or the rules were not deployed (steps 3.3 and 5) |

---

## 14. What has been tested, and what has not

The results below are from the run on 26 December 2026, on the offline test setup. That setup uses fake data, fake payments and a fake courier, never real money.

**Tested and passing:**

| Check | Result |
| --- | --- |
| Server, database-rule and payment tests (`npm test`) | 103 of 103 passed |
| Browser tests, run against the **Hostinger package** on an Apache + PHP 8.3 web server | |
| • Admin panel | 34 checks passed |
| • Sign-in and accounts | 10 checks passed |
| • Shopping and payments | 13 checks passed |
| • Customer journey | 13 checks passed |
| • Orders | 23 checks passed |
| • Shipping | 6 checks passed |
| • Extras | 12 checks passed |
| • Earlier defects | 22 checks passed |
| Site audit | 79 public pages + 8 account pages: no broken links or images, no errors |
| Hostinger package, server checks | Page addresses, product pages for Google, sitemap, robots, unsubscribe (both steps), HTTPS and www redirects, caching, security headers |
| Hostinger package, attack checks | Other backend functions, path tricks, folder listing and reading `.htaccess` are all refused |
| If the backend is down | Product pages still open; the sitemap shows a "try again" message |
| Secrets | None in the built website files or in GitHub. `build:hostinger` refuses to pack a build that contains one |
| Known vulnerabilities in installed packages (`npm audit`) | 0 |

**Not tested here (do these yourself, steps 9 and 10):**
- Your real Firebase project on Blaze, your real Hostinger server and your domain.
  - The package was tested on Apache. Hostinger's LiteSpeed server reads the same `.htaccess` rules.
- Real Razorpay payments, the real Shiprocket courier and real email delivery.

**Still recommended before heavy advertising:**
- **Firebase App Check** to block bots. It is not wired into the code yet; see [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
- A professional security test (penetration test).

The tests lower the risk a lot, but no website can be called 100 % safe. Keep the backups, alerts and two-step logins from section 12 switched on.
