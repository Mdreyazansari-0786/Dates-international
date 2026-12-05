# Installation (local development)

## Requirements
- Node.js 22 and npm 10+
- Java 11+ (needed by the Firestore emulator)
- No Firebase project or API keys are needed for local work. Everything runs on the emulators (project id `demo-dates`) and on local test doubles.

## Steps

> **Windows / VS Code (PowerShell):** Windows PowerShell 5 does not support `&&`. Run each command on its own line. Open more terminals with the **+** button in the VS Code terminal panel. `npm run emulators:fresh` compiles the functions before starting, so a fresh download works without a separate build step.

```bash
npm run install:all     # root, frontend/ and backend/functions/ dependencies
npm run setup           # copies backend/functions/secret.local.example → backend/functions/.secret.local
                        # and frontend/.env.example → frontend/.env.local (never overwrites existing files)
```

Then run these in separate terminals:

| Terminal | Command | What it does |
| --- | --- | --- |
| 1 | `npm run mocks` | Starts `backend/scripts/mock-gateways.mjs`: fake Razorpay on :7071 and fake Shiprocket on :7072. These are **test doubles**: they sign responses and fire webhooks the way the real services do, so the server code paths run end to end. |
| 2 | `npm run emulators:fresh` | Auth :9099, Firestore :8080, Functions :5001, Storage :9199, Emulator UI :4000. Use `npm run emulators` to persist data in `.emulator-data/`. |
| 3 | `npm run seed` | Loads categories, 23 demo products (real DATES photos; prices, sizes and stock are placeholders) with variants and stock, coupons (`WELCOME10`, `OUTER15`, `DATES500`), settings, and the demo users. |
| 4 | `npm run dev` | Vite dev server at http://localhost:5173 |

The functions are bundled from `backend/functions/src` into `backend/functions/lib`. After changing back-end code, run `npm --prefix backend/functions run build`; the emulator picks up the new bundle.

### Demo accounts (emulator only)
- Customer: `customer@dates.test` / `dates-customer-123`
- Store owner (admin + owner): `owner@dates.test` / `dates-owner-123`, then open http://localhost:5173/admin

### Paying locally
When the app runs against the emulators, "Pay" opens a clearly labelled **Local payment simulator** instead of Razorpay Checkout. You choose success or failure. The result still goes through the real server checks (HMAC signature and a gateway lookup). The simulator only appears when `VITE_USE_EMULATORS=true` **and** the key is `rzp_test_emulator`, so it can never show in production.

## Project layout

```
frontend/                 Everything the browser runs: React storefront and admin (Vite)
  src/hero                  campaign video hero
  src/stage                 3D campaign stage (three.js, desktop) and its CSS fallback
  src/components/motion     3D tilt, parallax, clip-path reveal
  src/pages                 storefront pages, account area, help
  src/admin                 admin panel (lazy-loaded)
  public/                   served as-is: optimised photos, videos, brand files
  assets-src/               photo originals + sources.json (input of npm run images:optimise), brand/ logo sources
  scripts/                  image optimiser, wordmark builder
backend/                  Everything the server runs (step-by-step Spark guide: backend/README.md)
  functions/                Cloud Functions (TypeScript → esbuild bundle in lib/)
    src/checkout.ts           quote, createOrder, verifyPayment, razorpayWebhook, cancel, expiry job
    src/shipments.ts          Shiprocket shipment / AWB / label / pickup / tracking webhook
    src/admin.ts              admin callables, refunds, returns, dashboard, salesReport, roles
    src/customer.ts           profile, newsletter, reviews, support form, chatbot
    src/background.ts         Firestore triggers, abandoned cart, low-stock digest
    src/seo.ts                server-rendered meta for /product/*, sitemap.xml, robots.txt
    test/integration          emulator test-suite (Vitest)
  firestore.rules, firestore.indexes.json, storage.rules
  scripts/                  seed + demo catalogue, make-admin, local-backend (Spark), mock gateways
shared/                   Types, constants, pricing maths and order-status machine used by both sides
tests/e2e/                Browser end-to-end tests and the site audit (Playwright)
scripts/                  Project tooling: dev-setup, copy-shell
docs/                     Documentation
firebase.json             Firebase CLI project file: points at frontend/dist and the backend folder
```

## Useful commands
| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Type-check web and functions |
| `npm run build` | Build functions, build web, and copy the HTML shell used by the SEO function |
| `npm test` | Build functions and run the integration suite inside a fresh emulator (`firebase emulators:exec`). Run `npm run mocks` first. |
| `npm run test:int` | Run the integration suite against emulators that are already running |
| `npm run e2e:defects` | Browser tests for the four defects fixed after the final audit: help-chat button never covers controls (3 widths), Kids' wording, the signed-in saved bag on slow and failed connections, and the docs (same prerequisites as `npm run e2e`) |
| `npm run e2e:journey` | Browser test of a new customer's whole journey on a phone: register, sign in, browse, filter, sort, search, colour and size, coupon, COD order, confirmation, order progress (same prerequisites as `npm run e2e`) |
| `npm run audit:site` | Crawls the site at phone, tablet and desktop width and reports broken links and images, sideways scrolling, errors, SEO gaps and accessibility problems (axe-core); writes `audit-report.json` (same prerequisites as `npm run e2e`) |
| `npm run e2e:admin` | Browser test of the admin panel: products, photos, variants, stock, orders, shipping, payments, refunds, returns, categories, coupons, reviews, customers, reports, homepage banner and the media library (same prerequisites as `npm run e2e:shipping`) |
| `npm run e2e:extras` | Browser test of the Phase 9 features: wishlist, reviews, return request and courier pickup, notifications, help chat and contact form, social links, analytics consent and events, unsubscribe (same prerequisites as `npm run e2e:shipping`) |
| `npm run e2e:shipping` | Browser test of the admin shipping flow: Shiprocket setup check, courier rates, shipment + AWB, label, tracking update, and the customer's tracking view on mobile (needs `npm run mocks` as well) |
| `npm run e2e:auth` | Browser test of sign-up, email verification, wrong password, password reset, phone OTP, Google, and the /account and /admin guards (same prerequisites as `npm run e2e`) |
| `npm run e2e` | Browser test of the whole customer flow (needs emulators, `npm run mocks`, `npm run seed` and `npm run dev` running, plus Playwright: `npm i -D playwright && npx playwright install chromium`) |
| `npm run images:optimise` | Optimise licensed photos from `frontend/assets-src/` into AVIF/WebP/JPEG and regenerate `docs/IMAGE_LICENSES.md` (see `frontend/assets-src/README.md`) |
