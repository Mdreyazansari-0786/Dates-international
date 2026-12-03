# Deployment (Firebase)

> Do these steps in order. Do not switch to live payment keys until the **test-mode** checklist in [TESTING.md](TESTING.md) passes on the deployed site.

## 1. Firebase project
1. Create a project in the Firebase console (e.g. `dates-prod`). Upgrade it to the **Blaze** plan: Cloud Functions, outbound API calls to Razorpay/Shiprocket/Resend, scheduled jobs and phone-OTP SMS all need it.
2. Create a **Firestore** database in `asia-south1` (Mumbai), production mode.
3. Enable **Storage**.
4. Enable **Authentication** providers (see [CONFIGURATION.md §7](CONFIGURATION.md#7-firebase-authentication-providers)).
5. Register a **Web app** and copy its config into `web/.env.local` (with `VITE_USE_EMULATORS=false`).

```bash
npm i -g firebase-tools   # or use npx firebase
firebase login
firebase use --add        # pick the project, alias "prod"
```

## 2. Configuration and secrets
- Create `functions/.env.<project-id>` with the non-secret params ([CONFIGURATION.md §2](CONFIGURATION.md#2-cloud-functions-parameters-non-secret)).
- Set every secret with `firebase functions:secrets:set …` ([§3](CONFIGURATION.md#3-cloud-functions-secrets-secret-manager)).

## 3. Build and deploy
```bash
npm run install:all
npm run typecheck
npm run build                       # functions bundle + web/dist + HTML shell for SEO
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
GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json node scripts/make-admin.mjs --project <project-id> owner@yourdomain.com
```
3. Sign out and back in, then open `/admin`. Further admins are added from **Admin → Content, SEO & team** (owner only).

## 5. Catalogue
- **Recommended:** add real products in **Admin → Products** (images upload to Storage).
- To preview with the demo catalogue on a staging project:
  `GOOGLE_APPLICATION_CREDENTIALS=… node scripts/seed.mjs --project <id> --allow-production`. Every demo document is flagged `isDemo: true`. Remove them before launch with `node scripts/seed.mjs --purge-demo --project <id> --allow-production`.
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
1. Run the full [TESTING.md](TESTING.md) checklist with **Razorpay test keys** on the deployed site.
2. Complete Razorpay KYC and activate live mode. Replace `RAZORPAY_KEY_ID` (param) and `RAZORPAY_KEY_SECRET` (secret), and add a **live** webhook with its own secret.
3. Place a real low-value order with live keys, then refund it from the admin panel.
4. Purge demo data and publish the real catalogue.

## Rollback
`firebase hosting:clone <project>:live <project>:live --version <previous>`, or redeploy an earlier git commit. Functions can be redeployed from any commit. Firestore data is not touched by deploys.
