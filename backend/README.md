# DATES backend

Everything the storefront needs from a server lives in this folder.

| Path | What it is |
| --- | --- |
| `functions/` | Cloud Functions (TypeScript, region `asia-south1`). They handle orders and server-side pricing, coupons, stock reservation, Razorpay payments and refunds, Shiprocket shipping and tracking, returns, reviews, support chat, emails and SEO pages. |
| `functions/src/lib/` | Shared server code: config and secrets (`core.ts`), Razorpay client, Shiprocket client, order maths, email. |
| `functions/test/integration/` | Automated tests (Vitest) that run against the offline Firebase emulators. |
| `firestore.rules` | Who may read and write each collection. Orders, payments and stock can only be written by the functions. |
| `firestore.indexes.json` | Composite indexes the queries need. |
| `storage.rules` | Rules for uploaded photos and videos (Cloud Storage; Blaze plan only, see the limits below). |
| `scripts/seed.mjs` | Loads the demo catalogue (labelled `isDemo`), settings and coupons. |
| `scripts/catalog.mjs` | The demo catalogue data used by the seed. |
| `scripts/make-admin.mjs` | Makes an existing account the store owner (admin). |
| `scripts/local-backend.mjs` | `npm run backend:local`: runs this backend on your computer for the Spark plan (below). |
| `scripts/mock-gateways.mjs` | The dummy Shiprocket API (port 7072) and the offline Razorpay simulator (port 7071). |
| `functions/env.spark.example` | Template for your backend settings (copy to `functions/.env.<your-project-id>`). |
| `functions/secret.local.example` | Template for `functions/.secret.local`, where secrets live on your computer. |

`firebase.json` (in the repository root) ties this folder and `frontend/` together for the Firebase CLI. The `shared/` folder in the root holds types and price/status logic used by both sides.

---

## How it works on the free Spark plan

The Spark plan cannot deploy Cloud Functions. So with this setup:

| Piece | Where it runs |
| --- | --- |
| Sign-in (Firebase Authentication) | Your real Firebase project, free |
| Database (Cloud Firestore) | Your real Firebase project, free |
| Backend (all Cloud Functions) | **Your computer**, with `npm run backend:local` (the Firebase Functions emulator, connected to your real project) |
| Storefront and admin | Your computer, with `npm run dev` → http://localhost:5173 |
| Razorpay | The real Razorpay API, in **Test Mode** (no real money) |
| Shiprocket | A **dummy API** on your computer (port 7072) |

So sign-ups, products and orders are stored in your real Firebase project. Checkout, payments and shipping only work on your computer while `npm run backend:local` is running. A gold "Test setup" bar on the site reminds you of this.

### What does not work on Spark (and why)

| Feature | Why | Workaround on Spark |
| --- | --- | --- |
| A public website where other people can check out | Functions must be deployed, which needs Blaze | Test on your computer. Upgrade to Blaze to go live ([docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md)). |
| Uploading photos and videos in the admin panel | Cloud Storage needs Blaze on projects created since October 2024 | The demo catalogue uses the photos in `frontend/public/images`. Banner fields accept a pasted image URL. |
| Background jobs: order emails, sold counts, rating totals, product stock totals, abandoned-cart and low-stock emails | They are database triggers and schedules, which only run on deployed functions | Checkout still checks live stock on the server, so nobody can buy more than you have. Two jobs do run while `backend:local` is open: the 30-minute expiry of unpaid orders (every 10 minutes) and the shipment-status sync (every 3 hours). |
| Razorpay webhooks | Razorpay cannot reach your computer | Not needed for normal payments: after paying, the site asks the backend to verify the payment with Razorpay. |
| Phone OTP sign-in by real SMS | SMS needs Blaze | Add test phone numbers in the console (Authentication → Sign-in method → Phone). |

---

## Before you start (once)

You need Node.js 22 or newer and Git. These steps use **VS Code with PowerShell on Windows**. On macOS or Linux the commands are the same, except where a step shows a separate macOS/Linux line.

Run each command on its own line, in the project folder.

1. Get the latest code and install everything:
   ```powershell
   git pull
   npm run install:all
   npm run setup
   ```
   `npm run setup` creates your local config files from the templates. If you used this project before the folder change, it also moves your old `web/.env.local` and `functions/.secret.local` into `frontend/` and `backend/functions/`. You can then delete the old `web/` and `functions/` folders if they only hold `node_modules`, `dist` or `lib`.

2. Sign the Firebase CLI in to your Google account (a browser window opens):
   ```powershell
   npx firebase login
   ```

---

## Phase 1: Firebase (Authentication + Firestore)

### 1.1 Register the web app and copy its config
Firebase console → your project → ⚙ **Project settings** → **General** → **Your apps** → **Add app** → **Web** (`</>`). Name it "DATES web" and leave Hosting unticked. Click **Register app**. Keep this page open: you will need the `firebaseConfig` values in step 1.5.

### 1.2 Turn on sign-in methods
Console, left menu → **Authentication** (under **Project shortcuts**, or **Security → Authentication**; older consoles: **Build → Authentication**) → **Get started** → **Sign-in method**:
- **Email/Password**: enable it.
- **Google**: enable it and choose a support email.

`localhost` is already an authorised domain, so sign-in works on your computer. Under Authentication → **Settings**, set the password policy to at least 8 characters, matching the sign-up form.

### 1.3 Create the database
Console, left menu → **Firestore** (under **Project shortcuts**, or **Databases and storage → Firestore**; older consoles: **Build → Firestore Database**) → **Create database**:
- Edition: **Standard**, if you are asked.
- Location: **asia-south1 (Mumbai)**. It cannot be changed later.
- Rules: **Start in production mode**. The real rules are deployed in step 1.4.

### 1.4 Connect this folder to your project and deploy the rules
```powershell
npx firebase use --add
```
Pick your project and type `default` as the alias. This writes `.firebaserc`, which is git-ignored because it holds your project id. Then deploy the security rules and indexes:
```powershell
npm run deploy:rules
```
You should see `Deploy complete!`. The indexes take a few minutes to build: see **Firestore → Indexes**. This works on Spark. It skips one setting that needs billing: automatic clean-up of old rate-limit counters (`rateLimits.expiresAt`). Nothing depends on it. Do **not** run a plain `firebase deploy`: it would also try to deploy functions and Storage, which need Blaze.

### 1.5 Point the frontend at your project
Copy `frontend/.env.spark.example` to `frontend/.env.local`. If `frontend/.env.local` already exists, replace its contents. Then fill in the values from step 1.1:

| In `firebaseConfig` | Line in `frontend/.env.local` |
| --- | --- |
| `apiKey` | `VITE_FIREBASE_API_KEY=` |
| `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN=` |
| `projectId` | `VITE_FIREBASE_PROJECT_ID=` |
| `storageBucket` | `VITE_FIREBASE_STORAGE_BUCKET=` |
| `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID=` |
| `appId` | `VITE_FIREBASE_APP_ID=` |

Keep `VITE_USE_EMULATORS=false` and `VITE_LOCAL_BACKEND=true`. These values are public by design: Firebase protects your data with sign-in and the rules from step 1.4. Never put a secret in this file. Everything starting with `VITE_` is sent to visitors' browsers.

### 1.6 Backend settings for your project
Copy `backend/functions/env.spark.example` to `backend/functions/.env.<your-project-id>`. Use your real id in the file name, for example `.env.my-store-1a2b3`. Leave `RAZORPAY_KEY_ID` empty for now; it is filled in Phase 2. The file is git-ignored.

### 1.7 A service-account key, for the admin scripts
The seed and make-admin scripts (and, if you like, the backend) need admin access to your project:
1. Console → ⚙ **Project settings → Service accounts → Generate new private key**. A JSON file downloads.
2. Move it **outside the project folder**, for example `C:\dates-keys\dates-service-account.json`. This key has full control of your project: never commit it, share it or paste it anywhere.
3. In each terminal where you run `seed`, `make-admin` or `backend:local`, set:
   ```powershell
   $env:GOOGLE_APPLICATION_CREDENTIALS = "C:\dates-keys\dates-service-account.json"
   ```
   macOS/Linux: `export GOOGLE_APPLICATION_CREDENTIALS=~/dates-keys/dates-service-account.json`

   This lasts until you close that terminal.

If key creation is blocked for your account, install the Google Cloud CLI and run `gcloud auth application-default login` instead.

### 1.8 Load the demo catalogue
```powershell
npm run seed -- --project your-project-id --allow-production
```
This writes the demo products (real DATES photos; prices, sizes and stock are placeholders), categories, settings and coupons. Every demo document has `isDemo: true`. Before launch, remove them with `npm run seed -- --purge-demo --project your-project-id --allow-production`. Your own products are never touched.

### 1.9 Start the backend and the site (two terminals)
Terminal 1, the backend (set `GOOGLE_APPLICATION_CREDENTIALS` first, as in step 1.7):
```powershell
npm run backend:local
```
It checks your setup, prints ✓ or ! for each item, builds the functions, starts the dummy Shiprocket API and the Functions emulator, and shows `All emulators ready!`.

Then it tests itself: the backend reads your store settings from Firestore. Wait for one of these lines:
- `✓ Self-test passed: the backend read your Firestore in … ms using …`. Everything is connected. The site's checkout and admin will work.
- `✖ Self-test FAILED`, followed by the error and what to do. Until this is fixed, checkout and the admin Dashboard fail with "internal [0]" or "deadline-exceeded". The most common fix is setting `GOOGLE_APPLICATION_CREDENTIALS` in this terminal (step 1.7) and starting `npm run backend:local` again.

Two kinds of message are expected here:
- Firebase warns that calls "will affect production". The functions read and write your real Firestore.
- Eight lines say "function ignored because the pubsub/firestore emulator does not exist". These are the background jobs that cannot run on Spark (see the limits above). The backend runs the unpaid-order clean-up and the shipment sync itself on a timer instead.

To check the whole chain at any time, open a third terminal and run `npm run backend:doctor`. It prints ✓ or ✖ for the frontend settings, the backend settings, the backend, the database, the browser connection (CORS), the dummy Shiprocket API and a real PIN-code check, with a fix for each ✖.

Terminal 2, the site (open a second terminal with the **+** button in VS Code):
```powershell
npm run dev
```
Open http://localhost:5173.

### 1.10 Create your account and make it the store owner
1. On the site: **Sign in → Create account**. Use your own email, then verify it from the email Firebase sends.
2. In a terminal with `GOOGLE_APPLICATION_CREDENTIALS` set:
   ```powershell
   npm run make-admin -- --project your-project-id you@example.com
   ```
3. Sign out and sign back in, then open http://localhost:5173/admin.

### ✓ Phase 1 is done when
- The home page and shop show the demo catalogue: the products are read from your Firestore.
- Sign-up, sign-in, Google sign-in and password reset work.
- In the console, **Authentication → Users** lists your account and **Firestore → users** has your profile.
- `/admin` opens for you and refuses a normal customer account.
- A Cash on Delivery order goes through: **Firestore → orders** shows it, and stock in `productVariants` goes down. COD is offered for most PIN codes up to the limit set in Admin → Settings (see the test PIN codes in step 3.2).

---

## Phase 2: Razorpay in Test Mode

### 2.1 Get test keys
1. Sign up at https://dashboard.razorpay.com. Test Mode needs no business verification.
2. Switch the dashboard to **Test Mode** (toggle at the top).
3. **Account & Settings → API Keys → Generate Key**. You get a **Key Id** (`rzp_test_…`) and a **Key Secret**. The secret is shown only once, so keep the downloaded copy safe.

### 2.2 Key Id → backend settings
In `backend/functions/.env.<your-project-id>`:
```
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxx
```

### 2.3 Key Secret → the local secrets file
Open `backend/functions/.secret.local` in VS Code and replace the placeholder on the `RAZORPAY_KEY_SECRET=` line with your Key Secret. Save the file.
- This file is git-ignored and stays on your computer.
- **Never** put the secret in `frontend/.env.local`, in any `VITE_` variable, in a commit, or in a chat or ticket.
- Leave `RAZORPAY_WEBHOOK_SECRET` as it is (webhooks cannot reach your computer).
- The automated tests keep working with your real test secret in this file. The offline simulator signs with whatever secret the file holds.

### 2.4 Restart the backend
In terminal 1 press **Ctrl+C**, then run `npm run backend:local` again. You should now see:
```
✓ Razorpay: Test Mode key rzp_test_xxxx…
✓ Razorpay key secret: set in backend/functions/.secret.local (value not shown)
```
The script refuses `rzp_live_` keys: this setup is for Test Mode only.

### 2.5 Pay successfully
On the site: add a product to the bag → **Checkout** → choose online payment → **Pay**. Razorpay's own window opens and shows **Test Mode**. Choose **UPI** and enter `success@razorpay`.
Expected:
- The confirmation page shows, and in My orders the order is **Paid / Payment confirmed**.
- In Firestore, `orders/<id>` has `status: payment_confirmed`, and there is one new document in `payments`.
- In Razorpay → Test Mode → **Transactions → Payments**, the payment is **Captured**.

Also try a test card from Razorpay's docs (search for "Razorpay test cards"), going through the test 3-D Secure page.

### 2.6 Failed payment
Pay with UPI `failure@razorpay`. Expected: "Payment failed". The order stays **Awaiting payment**, and **Retry payment** on the order page opens the same order and can succeed.

### 2.7 Closed payment window
Close the Razorpay window without paying. Expected: the order stays **Awaiting payment**, and retry works.

### 2.8 Release stock held by unpaid orders
Orders left unpaid for 30 minutes are cancelled and their stock returned. On a deployed backend this runs every 10 minutes. On Spark, `backend:local` runs it every 10 minutes while it is open, and once when it starts. To run it now:
```powershell
Invoke-RestMethod "http://127.0.0.1:5001/your-project-id/asia-south1/devTools?job=expire"
```

### What Test Mode on Spark does not cover
Webhooks (Razorpay telling the server about a payment on its own) need a public URL. Re-test them after deploying on Blaze, using the runbook in [docs/TESTING.md](../docs/TESTING.md#razorpay-test-mode-phase-6-sign-off), cases 4 and 5.

---

## Phase 3: Shiprocket dummy API

### 3.1 It is already switched on
`backend/functions/.env.<your-project-id>` contains `MOCK_SHIPROCKET_BASE=http://127.0.0.1:7072`. `npm run backend:local` starts the dummy for you. The terminal shows `mock Shiprocket → http://127.0.0.1:7072`, and the setup check prints `✓ Shiprocket: dummy API`. Leave the `SHIPROCKET_*` lines in `.secret.local` as the setup created them: the dummy accepts them.

The dummy behaves like Shiprocket's API: login, serviceability and rates, order creation, AWB, label, manifest, pickup, cancellation, returns and tracking. It runs only on your computer, sends nothing to any courier, and keeps its data in memory until you stop `backend:local`.

### 3.2 PIN-code check
On any product page, enter a PIN code in the delivery check. The dummy answers like Shiprocket would, and some PIN codes are set aside to test the edge cases:

| PIN code | Dummy answer |
| --- | --- |
| Most codes, e.g. `110001` | Two couriers, Cash on Delivery available |
| `141xxx` (Ludhiana) | Next-day local courier, prepaid only |
| `98xxxx` | Deliverable, but no Cash on Delivery |
| `99xxxx` | Not serviceable |
| `97xxxx` | The courier API fails (to check the error message) |

### 3.3 Ship an order (admin)
Admin → **Orders** → open a paid or COD-confirmed order:
1. **See couriers & rates** → pick a courier.
2. **Create shipment & AWB** → an AWB number appears on the order.
3. **Label**, **Manifest** and **Request pickup** succeed against the dummy. The label and manifest links are placeholders: there is no real PDF behind them.

### 3.4 Simulate the courier's tracking updates
Real Shiprocket sends tracking updates to the backend. With the dummy, you trigger them yourself, using the AWB from step 3.3:
```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:7072/simulate/track -ContentType "application/json" -Body '{"awb":"PUT-AWB-HERE","status":"IN TRANSIT"}'
```
macOS/Linux: `curl -X POST http://127.0.0.1:7072/simulate/track -H "Content-Type: application/json" -d '{"awb":"PUT-AWB-HERE","status":"IN TRANSIT"}'`

Repeat with `"OUT FOR DELIVERY"` and then `"DELIVERED"`. The result should say `webhookStatus: 200`.

Expected: the order moves to Shipped, then Out for delivery, then Delivered in the admin panel. The customer sees the same history on their order page (**My orders** → the order → **Shipment**).

### ✓ Phase 3 is done when
A paid order goes all the way from **Create shipment & AWB** to **Delivered**, and both the admin panel and the customer's order page show the tracking history.

### Later: a real Shiprocket account
Create an API user in Shiprocket (Settings → API). Put `SHIPROCKET_EMAIL` and `SHIPROCKET_PASSWORD` in `backend/functions/.secret.local`, and delete the `MOCK_SHIPROCKET_BASE` line. Real tracking webhooks also need a public URL (Blaze). See [docs/CONFIGURATION.md §5](../docs/CONFIGURATION.md#5-shiprocket).

---

## Every day after setup

| Terminal | Command |
| --- | --- |
| 1 | `$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\dates-keys\dates-service-account.json"` (if you use a key), then `npm run backend:local` |
| 2 | `npm run dev` → http://localhost:5173 |
| 3 (when something fails) | `npm run backend:doctor` |

After a `git pull`, also run `npm run deploy:rules` once: new database indexes and rules only take effect when deployed.

## Troubleshooting

| You see | Do this |
| --- | --- |
| "Online payment is not configured yet. Please choose Cash on Delivery." | `RAZORPAY_KEY_ID` is empty: Phase 2, steps 2.2–2.4. |
| Razorpay "Authentication failed" in the backend terminal | Key Id and Key Secret do not match, or one is from Live Mode. Generate a fresh Test Mode pair and repeat 2.2–2.4. |
| Checkout, the PIN check or the newsletter spin and then fail | The backend is not running: start `npm run backend:local` in terminal 1. |
| "internal [0]", "deadline-exceeded", "The backend on this computer did not answer" or "took too long to answer" (checkout, PIN check, admin Dashboard) | The backend is running but cannot reach your Firestore. Read the self-test line in terminal 1, or run `npm run backend:doctor` in another terminal: the ✖ line says what to fix. Usually: set `GOOGLE_APPLICATION_CREDENTIALS` (step 1.7) in terminal 1 and restart `npm run backend:local`. |
| Self-test: "none of its functions loaded", or doctor: "Function … does not exist, valid functions are:" with nothing after it | The backend started but its code did not load, so every call fails ("internal [0]"). The self-test prints the error the code threw. If it names a package or module: stop the backend, run `npm run install:all`, start it again. If it says "Timeout": add the project folder to your antivirus exclusions and restart. Otherwise send a screenshot of the self-test message. |
| Self-test: "Could not refresh access token", "metadata", "Compute Engine" or credentials "none" | The backend has no credentials. Set `GOOGLE_APPLICATION_CREDENTIALS` (step 1.7) in terminal 1 and restart it. |
| Self-test: `PERMISSION_DENIED` | The key or login is for a different Google account or project. Create the key from this project (step 1.7). |
| Self-test: `NOT_FOUND` | The Firestore database does not exist yet (step 1.3), or the project id in `.firebaserc` is wrong. |
| Self-test: "Firestore did not answer within 20 seconds" while using a service-account key | Something on this computer blocks Google: a VPN, proxy, firewall or antivirus web filter. Allow `firestore.googleapis.com` and `oauth2.googleapis.com`, or try another network, then restart the backend. |
| Self-test mentions `firebase login` | The backend is using your Firebase CLI login, which can expire. Set `GOOGLE_APPLICATION_CREDENTIALS` (step 1.7), or run `npx firebase login --reauth`, then restart. |
| "Missing or insufficient permissions" | Rules not deployed (`npm run deploy:rules`), or you are not signed in. |
| "The query requires an index" (also in terminal 1, from the unpaid-order clean-up) | Run `npm run deploy:rules` and wait for **Firestore → Indexes** to finish building. Do this again after each `git pull` that changes `backend/firestore.indexes.json`. |
| Backend terminal: "Could not load the default credentials" or `PERMISSION_DENIED` | Set `GOOGLE_APPLICATION_CREDENTIALS` (step 1.7) in that terminal, or run `npx firebase login` again, then restart the backend. |
| `Missing backend/functions/.env.<id>` | Step 1.6. |
| "No Firebase project selected" | Step 1.4 (`npx firebase use --add`). |
| `deploy:rules`: "Project … has billing disabled" | You have an older copy of the project. Run `git pull`, then `npm run deploy:rules` again. |
| Port 5001 or 7072 already in use | Another backend or `npm run mocks` is still running: close that terminal. |
| `auth/unauthorized-domain` | Authentication → Settings → Authorised domains: add the domain you are using. |
| Admin photo upload fails | Cloud Storage needs Blaze (see the limits above). |

## Going live

Upgrade the project to **Blaze** (pay as you go, with a free monthly allowance for functions). Then follow [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md). With Blaze, the backend runs in Google's cloud, so remove `VITE_LOCAL_BACKEND=true` from the frontend config before building.

## Automated tests (offline, no project needed)

```powershell
npm run mocks
npm test
```
Run `npm run mocks` in one terminal and `npm test` in another. The tests use the offline demo project `demo-dates` with its own emulated Auth, Firestore and Storage, and never touch your real project. See [docs/TESTING.md](../docs/TESTING.md).
