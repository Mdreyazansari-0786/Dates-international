# Deployment (Firebase)

> **On the free Spark plan** the backend cannot be deployed (Cloud Functions need Blaze). Use [backend/README.md](../backend/README.md) to run it on your computer against your real Auth and Firestore, then come back here when you upgrade.

> **Website on Hostinger?** Follow [HOSTING_GUIDE.md](HOSTING_GUIDE.md) instead (printable: [DATES_Hosting_Guide.pdf](DATES_Hosting_Guide.pdf)). The backend still goes to Firebase as below, and `npm run build:hostinger` makes the website package; `firebase deploy --only hosting` is then not used.

> Do these steps in order. Do not switch to live payment keys until the **test-mode** checklist in [TESTING.md](TESTING.md) passes on the deployed site.

## 1. Firebase project
1. Create a project in the Firebase console (e.g. `dates-prod`). Upgrade it to the **Blaze** plan: Cloud Functions, outbound API calls to Razorpay/Shiprocket/Resend, scheduled jobs and phone-OTP SMS all need it.
2. Create a **Firestore** database in `asia-south1` (Mumbai), production mode.
3. Enable **Storage**.
4. Enable **Authentication** providers (see [CONFIGURATION.md §7](CONFIGURATION.md#7-firebase-authentication-providers)).
5. Register a **Web app** and copy its config into `frontend/.env.local` (with `VITE_USE_EMULATORS=false`).

```bash
npm i -g firebase-tools   # or use npx firebase
firebase login
firebase use --add        # pick the project, alias "prod"
```

## 2. Configuration and secrets
- Create `backend/functions/.env.<project-id>` with the non-secret params ([CONFIGURATION.md §2](CONFIGURATION.md#2-cloud-functions-parameters-non-secret)).
- Set every secret with `firebase functions:secrets:set …` ([§3](CONFIGURATION.md#3-cloud-functions-secrets-secret-manager)).

## 3. Check, build and deploy
Before every deploy, run the local checks (they need no credentials; see [TESTING.md](TESTING.md)):
```bash
npm run install:all
npm run typecheck
npm test                            # 103 server, rules and integration tests on the emulators
# with `npm run emulators:fresh`, `npm run seed`, `npm run mocks` and `npm run dev` running:
npm run e2e && npm run e2e:auth && npm run e2e:shipping && npm run e2e:admin && npm run e2e:extras && npm run e2e:journey && npm run e2e:defects
npm run audit:site                  # broken links/images, sideways scrolling, errors, SEO tags, accessibility
```
Then build and deploy:
```bash
npm run build                       # functions bundle + frontend/dist + HTML shell for SEO
firebase deploy --only firestore:rules,firestore:indexes,storage
# The Storage rules check the adminUsers register in Firestore. On the first deploy the CLI asks to let
# Storage read Firestore for rules: answer yes (or grant it in the console), or admin uploads are refused.
firebase deploy --only functions
firebase deploy --only hosting
```
Index builds can take a few minutes. Queries that need an index fail until they finish.

## 4. First owner account
1. Sign up on the live site with the owner's email.
2. Grant the owner role from a trusted machine with a service-account key that is **never committed**:
```bash
GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json node backend/scripts/make-admin.mjs --project <project-id> owner@yourdomain.com
```
3. Sign out and back in, then open `/admin`. Further admins are added from **Admin → Content, SEO & team** (owner only).

## 5. Catalogue
- **Recommended:** add real products in **Admin → Products** (images upload to Storage). To keep a demo product (it uses the DATES photos), enter its real price, sizes and stock, then press **Mark as a real product** on its page: the "Demo listing" note goes and the purge below keeps it.
- To preview with the demo catalogue on a staging project:
  `GOOGLE_APPLICATION_CREDENTIALS=… node backend/scripts/seed.mjs --project <id> --allow-production`. Every demo document is flagged `isDemo: true`. Remove them before launch with `node backend/scripts/seed.mjs --purge-demo --project <id> --allow-production`.
- Review **Admin → Store settings**: shipping fees, COD limit and fee, return window, support email and phone, announcement, and SEO defaults.

## 6. Webhooks
Register the webhook URLs in Razorpay and Shiprocket ([CONFIGURATION.md §4–5](CONFIGURATION.md)). Test each one from its dashboard, then check **Admin → Orders** and the `webhookEvents` collection.

## 7. Domain
Firebase console → Hosting → Add custom domain → follow the DNS steps. Then:
- add the domain to **Authentication → Authorised domains**,
- set `SITE_URL` (functions param) and `VITE_SITE_URL`, rebuild, and redeploy,
- verify the sending domain with the email provider,
- submit `https://<domain>/sitemap.xml` in Google Search Console.

## 8. Go live
The whole list, in order, with what can be done before Blaze: [GO_LIVE_CHECKLIST.md](GO_LIVE_CHECKLIST.md).

1. Run the full [TESTING.md](TESTING.md) checklist with **Razorpay test keys** on the deployed site.
2. Complete Razorpay KYC and activate live mode. Replace `RAZORPAY_KEY_ID` (param) and `RAZORPAY_KEY_SECRET` (secret), and add a **live** webhook with its own secret.
3. Place a real low-value order with live keys, then refund it from the admin panel.
4. Purge demo data and publish the real catalogue.

## 9. After every deploy (smoke test, 10 minutes)
1. Open the homepage on a phone: the film plays, the menu opens, no "Development mode" bar is shown.
2. Open a product, choose colour and size, add to bag, go to checkout (do not pay unless testing).
3. `https://<domain>/product/<slug>` → View source shows the product title, description and JSON-LD (server-rendered by `seoProduct`).
4. `https://<domain>/sitemap.xml` and `/robots.txt` load.
5. Sign in to `/admin`: dashboard numbers load; **Check Shiprocket setup** passes.
6. Firebase console → Functions → Logs: no new errors.
7. Optional: run Lighthouse (Chrome DevTools → Lighthouse → Mobile) on the homepage, a category page and a product page and compare with the figures in [PROJECT_STATUS.md §15](PROJECT_STATUS.md).

## 10. Monitoring and backups (set once)
- **Budget alert:** Google Cloud console → Billing → Budgets & alerts (e.g. ₹2,000/month) so a bug or abuse cannot run up costs unnoticed.
- **Error alerts:** Cloud console → Logging → Log-based alerts on `severity>=ERROR` for Cloud Functions, emailed to the team.
- **Firestore backups:** Firestore → Disaster recovery: turn on **point-in-time recovery** (7 days) and a **daily scheduled backup** kept for at least 14 days.
- **Uptime check:** Cloud Monitoring → Uptime checks on `https://<domain>/` and `/sitemap.xml`.
- **App Check** (recommended before heavy marketing): Firebase console → App Check with reCAPTCHA Enterprise, then enforce it for Firestore, Storage and Functions. Not wired in the code yet (see [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)).

## Rollback
- **Website:** Firebase console → Hosting → Release history → choose the previous release → **Rollback**. This is instant and does not touch data.
- **Functions and rules:** check out the previous git commit and run `firebase deploy --only functions` (or `firestore:rules`, `storage`).
- Deploys never change Firestore data. To undo a bad data change, restore from point-in-time recovery or a backup (section 10).
