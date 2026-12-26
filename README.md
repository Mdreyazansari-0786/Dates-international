# DATES — premium fashion e-commerce

Production-oriented storefront and back office for **DATES** (Men · Women · Kids), built on React + Firebase with Razorpay payments and Shiprocket shipping. Pickup warehouse: Ludhiana, Punjab 141008.

> **Status:** the full application runs locally against the Firebase emulators and passes the automated suite and site audit ([docs/TESTING_REPORT.md](docs/TESTING_REPORT.md)). It is **not deployed yet** and phone speed is below target. The emulators use local test doubles for Razorpay and Shiprocket. **No real third-party integration has been verified yet.** That needs the credentials listed in [docs/PENDING_CREDENTIALS.md](docs/PENDING_CREDENTIALS.md).

## What's inside

| Area | Highlights |
| --- | --- |
| Storefront (`frontend/`) | React 19 + TypeScript + Tailwind 4 + React Router 7. A full-bleed hero built on the DATES campaign film (desktop and mobile encodes, poster, plays continuously), a 3D campaign stage under it (three.js on capable desktops, loaded on demand; CSS version on phones and with reduced motion), CSS motion and light 3D tilt and parallax effects. Twelve homepage sections plus the campaign stage. Catalogue with filters and sort, search, a product page with zoom, video, live variant stock, PIN-code check and reviews. Bag, wishlist and checkout. Account area with orders, tracking, returns, invoices, addresses and reviews. Help pages and a support chatbot. |
| Auth | Firebase Auth: email/password with verification, Google, phone OTP. |
| Back end (`backend/functions/`) | Cloud Functions (asia-south1). Server-side pricing and coupons, transactional stock reservation, Razorpay order/verify/webhook/refunds, a Shiprocket shipment lifecycle with a tracking webhook, returns and refunds, email notifications, abandoned-cart recovery, a low-stock digest, and SEO (product pages, sitemap, robots). |
| Admin (`/admin`) | Dashboard, orders, shipping actions, refunds, returns, products with an image/video editor, categories, inventory with an audit trail, coupons, review moderation, customers, sales reports with CSV, support inbox, store settings and team roles. |
| Security | Firestore and Storage rules. Admin is a server-side custom claim. Orders, payments and stock are written only by Cloud Functions. No secrets live in the client. |

## Folders

| Folder | What's in it |
| --- | --- |
| [`frontend/`](frontend/) | The website and admin panel (React + Vite) |
| [`backend/`](backend/) | Cloud Functions, Firestore/Storage rules and indexes, seed and admin scripts, the Shiprocket dummy API |
| `shared/` | Types and pricing/order-status logic used by both |
| `tests/e2e/` | Browser end-to-end tests and the site audit |
| `docs/` | Documentation |

## Your real Firebase project on the free Spark plan

Follow **[backend/README.md](backend/README.md)**, step by step: Firebase Authentication + Firestore first, then Razorpay in Test Mode, then the Shiprocket dummy API. On Spark, the backend runs on your computer (`npm run backend:local`), because Spark cannot deploy Cloud Functions.

## Quick start (local, no credentials needed)

```bash
npm run install:all
npm run setup            # creates backend/functions/.secret.local and frontend/.env.local from the examples
npm run mocks            # terminal 1 – local Razorpay / Shiprocket test doubles
npm run emulators:fresh  # terminal 2 – Firebase emulators (auth, firestore, functions, storage)
npm run seed             # terminal 3 – demo catalogue + demo users
npm run dev              # → http://localhost:5173
```

Demo accounts (emulator only): `customer@dates.test` / `dates-customer-123`, and `owner@dates.test` / `dates-owner-123` (admin). Full instructions are in [docs/INSTALL.md](docs/INSTALL.md).

## Documentation

- [backend/README.md](backend/README.md): step-by-step setup on the Firebase Spark plan (Firebase → Razorpay Test Mode → Shiprocket dummy)
- [docs/INSTALL.md](docs/INSTALL.md): local setup and project layout
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): data model, order/payment/shipping flows, security model
- [docs/CONFIGURATION.md](docs/CONFIGURATION.md): API and environment configuration (Firebase, Razorpay, Shiprocket, email)
- [docs/GO_LIVE_CHECKLIST.md](docs/GO_LIVE_CHECKLIST.md): everything left before taking real orders, in order
- [docs/HOSTING_GUIDE.md](docs/HOSTING_GUIDE.md) ([PDF](docs/DATES_Hosting_Guide.pdf)): going live with the website on Hostinger and the backend on Firebase, step by step
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): going live on Firebase
- [docs/EMAIL_AND_INVOICES.md](docs/EMAIL_AND_INVOICES.md): order emails and the tax invoice PDF (Gmail set-up, WhatsApp link)
- [docs/TESTING.md](docs/TESTING.md): automated suite and manual pre-launch checklist
- [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md): latest test results, speed scores and what is not tested yet
- [docs/DATES_FINAL_FUNCTIONAL_AUDIT_REPORT.md](docs/DATES_FINAL_FUNCTIONAL_AUDIT_REPORT.md): functional audit of the order flow (December 2026): root cause of the failed checkout, repairs, results, go-live actions
- [docs/COMPLETE_WEBSITE_AUDIT.md](docs/COMPLETE_WEBSITE_AUDIT.md): what the site contains, how an order moves, issues found
- [docs/PENDING_CREDENTIALS.md](docs/PENDING_CREDENTIALS.md): what the store owner still has to provide
- [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md): honest list of gaps and trade-offs
- [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md): current phase, audit, plan and module status
- [docs/IMAGE_LICENSES.md](docs/IMAGE_LICENSES.md): source and licence of every photo (generated)
- [.env.example](.env.example): every configuration variable and where it goes

