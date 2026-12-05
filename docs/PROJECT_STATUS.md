# DATES — Project status

This is the single development progress document. Every phase updates it before moving on.

Status legend:

| Mark | Meaning |
| --- | --- |
| ✅ Complete | Built and tested locally (Firebase emulators) |
| 🟡 Partial | Built but missing part of the master plan, or quality not yet acceptable |
| 🧪 Not tested for real | Built, tested only against local test doubles, needs real credentials |
| ⛔ Blocked | Cannot continue without an asset, credential or decision from the owner |
| ⬜ Not started | |

**The project is not production-ready.** Real credentials, a real Firebase project and confirmed prices and stock are still missing (see section 4).

Current phase: **Phase 10 — Testing and deployment: ✅ testing complete locally, ⛔ deployment blocked** (see section 15 and [TESTING_REPORT.md](TESTING_REPORT.md)). Phases 2–10 are complete locally. Deploying needs the real Firebase project and the owner's credentials (section 4); then Phase 6 needs the real Razorpay test-mode run, Phases 7 and 9 the real Shiprocket account, and the manual checks in [TESTING.md](TESTING.md). Phone speed is below target (section 15).

---

## 1. Current project audit (Phase 1)

Audit date: 2026-12-03, at commit `eeffa94` on `main`.

### 1.1 Framework and dependencies

| Layer | What is there | Verdict |
| --- | --- | --- |
| Monorepo | Root `package.json` with scripts; `web/`, `functions/`, `shared/`, `scripts/` | Keep |
| Frontend | React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4, React Router 7, Firebase JS SDK 12 (GSAP removed after the final audit; motion is CSS). three.js is back only as a lazy-loaded chunk for the desktop 3D campaign stage (no React Three Fiber; see DATES_AWARDS_LEVEL_FRONTEND_REPORT.md) | Keep. Matches the required stack. |
| Backend | Firebase Cloud Functions v2 (Node 22, region asia-south1), firebase-admin 14, zod 4 for input validation | Keep |
| Data | Cloud Firestore + Firebase Storage, with rules and composite indexes | Keep. Firebase, not MongoDB, as required. |
| Payments | Razorpay: server order creation, HMAC signature check, payment fetch, webhook with event de-duplication, refunds, 30-min expiry + reconciliation | Keep. Never verified with real keys. |
| Shipping | Shiprocket provider: auth token cache, serviceability, rates, adhoc order, AWB, label, manifest, pickup, tracking, webhook, cancel, RTO status mapping | Keep. Never verified with real credentials. |
| Email | Provider abstraction (Resend or log-only) | Keep. Logs only until a key is supplied. |
| Tests | Vitest integration suite against the emulators: 26 tests covering rules, pricing, coupons, stock, payments, webhooks, returns | Keep |
| Legacy | `legacy/runway/`: an older static "Try the Look" page with SVG dummies | Not used by the app. Proposed removal in Phase 2 (section 5, decision D7). |

### 1.2 Health check run for this audit

| Check | Result |
| --- | --- |
| `npm run typecheck` (web + functions) | ✅ Passes, no errors |
| `npm --prefix web run build` | ✅ Passes |
| Integration tests (emulators) | ✅ 26 / 26 pass |
| Earlier Playwright run: sign in → bag → checkout → simulated payment → confirmation → my orders → admin | ✅ Passed against the emulators and mock gateways |
| Running on the owner's Windows PC | ⛔ Not yet. Node.js is not installed there (`node` not recognised). See [INSTALL.md](INSTALL.md). |

No build or runtime errors were found. The problems are the ones below.

### 1.3 Why the previous output was not acceptable (root causes)

1. **No real photography.** All 151 product images and 10 editorial images in `web/public/images/` are **vector illustrations** of garments, drawn by `scripts/generate-images.mjs`, with the DATES badge stamped on them. They are not real photographs of real models. This breaks the Phase 2 rules ("no random illustrations, no generic placeholders").
2. **The 3D hero uses stylised mannequins**, not models wearing clothes. There is no hero video (`public/videos/dates-hero.mp4` does not exist).
3. **The owner could not see the shopping and order flow working.** It only runs with Node.js, Java, the Firebase emulators and the mock gateways set up locally, and that set-up failed on Windows. Nothing is deployed to a real Firebase project, so there is no URL to open.
4. **Status was over-stated.** The old `PROGRESS.md` marked modules "✅ done" when they were only tested against local test doubles. This document replaces it with stricter statuses.

### 1.4 Reusable functionality (keep, do not rewrite)

| Area | What works today (local emulators) |
| --- | --- |
| Catalogue | Men / Women / Kids, 9 product types, filters, sort, search, collections |
| Product page | Gallery, zoom lightbox, size and colour selection, live variant stock, quantity, add to bag, buy now, wishlist, reviews and ratings, related products, PIN-code check, size guide |
| Bag | Add, remove, change quantity, change size/colour (`swapVariant`), coupons, server quote, persists in Firestore for signed-in users |
| Checkout | Contact, address, PIN validation and serviceability, shipping quote, coupon, summary, prepaid (Razorpay) and COD |
| Server rules | Prices, discounts and stock computed only in Cloud Functions; stock reserved transactionally; idempotency keys; an order is marked paid only after a server-side signature check **and** a Razorpay payment fetch |
| Accounts | Email/password with verification, Google, phone OTP (code present; Google and phone need a real project) |
| Customer area | Orders, tracking timeline, invoice, returns, addresses, wishlist, reviews, notifications |
| Admin | Dashboard, orders, shipments, payments, refunds, returns, products (image upload, delete, reorder; first image is the main image), variants and stock, categories, inventory audit trail, coupons, review moderation, customers, sales reports + CSV, support inbox, settings, team roles |
| Extras | Abandoned-cart emails, low-stock digest, rule-based support chatbot, SEO meta, JSON-LD, sitemap, robots.txt |
| Security | Firestore and Storage rules, admin = server-side custom claim, rate limits on serviceability, coupon, order and support endpoints |

### 1.5 Gaps against the new master plan

| # | Gap | Phase |
| --- | --- | --- |
| G1 | Real model photography for Men, Women and Kids, plus caps, windcheaters and cord sets | 2 |
| G2 | Image folders `public/images/{models,men,women,kids,banners}` and `src/config/imageAssets.ts` do not exist. Current folders are `images/products` and `images/editorial`. | 2 |
| G3 | No shared responsive image component. There are 30 plain `<img>` tags with no `srcset`, no AVIF/WebP `<picture>` and no fallback handling. | 2 |
| G4 | No image source and licence register | 2 |
| G5 | Admin cannot **upload** campaign banners; banners are pasted as URLs in Settings. There is no explicit "set as main image" button (reorder only). | 2 / 8 |
| G6 | No hero video and no `public/videos/` folder. The 3D hero shows mannequins. | 3 |
| G7 | Hero copy is not the required "DATES / DEFINE YOUR STYLE. / Discover the latest collection." (it comes from editable settings). | 3 |
| G8 | Homepage order and sections differ from the required 12. There are extra "Trending", "Seasonal" and "Instagram" sections. The Instagram section links to a placeholder profile, which breaks the rule on non-functional links. | 3 |
| G9 | ~~Product type **Capri** is missing~~ Fixed in Phase 4: Capri exists (hidden until it has a product) and the admin can now add products to hidden types. | 4 |
| G10 | Collection names differ from the plan's list. `inventory` = `productVariants` + `inventoryMovements`, `shipping` = `shipments`, `websiteSettings` = `settings`. | 5 (see D4) |
| G11 | Razorpay, Shiprocket, email, Google sign-in and phone OTP have never been tested with real credentials | 6, 7 (⛔) |
| G12 | No Shiprocket reverse-pickup (return) automation; returns are tracked by admin status | 7 |
| G13 | No Lighthouse, accessibility, broken-link or broken-image audit has been run, and there is no written testing report | 10 |
| G14 | Legal pages are drafts; the invoice has no GSTIN or HSN breakdown | 10 (⛔ owner input) |

---

## 2. Proposed folder structure

Changes from today are marked **(new)** or **(moved)**. Everything else already exists.

```
Dates-international/
├─ .env.example                  (new) index of every variable and where it lives
├─ firebase.json  firestore.rules  firestore.indexes.json  storage.rules
├─ shared/                       types, pricing, validation, order status machine (used by web + functions)
├─ functions/                    Cloud Functions (server only; secrets live here)
│  ├─ src/{checkout,shipments,admin,customer,background,seo,dev}.ts
│  ├─ src/lib/{core,razorpay,shiprocket,email,...}.ts
│  └─ test/integration/
├─ scripts/                      seed, make-admin, mock gateways, image pipeline
│  └─ optimise-images.mjs        (new) AVIF + WebP at several widths from licensed originals
├─ assets-src/                   (new) original licensed photos/video, before optimisation (kept out of the web bundle)
├─ docs/
│  ├─ PROJECT_STATUS.md          (new) this file; replaces PROGRESS.md
│  ├─ IMAGE_LICENSES.md          (new) source, author, licence and URL for every image and video
│  └─ ARCHITECTURE.md  CONFIGURATION.md  DEPLOYMENT.md  INSTALL.md  TESTING.md  ...
└─ web/
   ├─ public/
   │  ├─ images/
   │  │  ├─ models/              (new) campaign and lookbook photos
   │  │  ├─ men/                 (new) demo catalogue photos (moved from images/products)
   │  │  ├─ women/               (new)
   │  │  ├─ kids/                (new)
   │  │  └─ banners/             (new) hero poster, promo and category banners (moved from images/editorial)
   │  ├─ videos/dates-hero.mp4   (new) plus dates-hero-mobile.mp4 and a poster image
   │  └─ brand/
   └─ src/
      ├─ config/
      │  └─ imageAssets.ts       (new) one map of every static image: path, widths, alt, aspect, licence id
      ├─ components/
      │  ├─ media/ResponsiveImage.tsx  (new) <picture> AVIF/WebP, srcset, lazy, aspect, fallback
      │  └─ media/HeroVideo.tsx        (new) autoplay/muted/loop/playsInline, poster, reduced-motion
      ├─ hero/  pages/  admin/  context/  lib/   (existing)
      └─ admin/Banners.tsx       (new) upload, order and schedule campaign banners
```

---

## 3. Development plan

Each phase ends with a check and an update to this file. The next phase starts only after the owner approves.

| Phase | Work | Done when |
| --- | --- | --- |
| **1 Audit** (this) | Audit; plan; `.env.example`; this document | Owner approves |
| **2 Images** | Source licensed real-model photography (see D1). Optimise to AVIF/WebP with `optimise-images.mjs`. New folders, `imageAssets.ts`, `ResponsiveImage`. Replace every illustration. Label demo products as demo on the site. Write `IMAGE_LICENSES.md`. Add admin banner upload and a "set as main image" button. Remove `legacy/`. | No illustration is left anywhere; every image has a licence entry; Lighthouse shows no oversized images; admin can upload, reorder, set main and delete images and banners |
| **3 Homepage** | Hero video with poster and mobile version (3D hero kept as the fallback only when there is no video). Exact hero copy and the three buttons. The 12 required sections in the required order. Remove the placeholder Instagram link. | Visual review on mobile and desktop; reduced-motion works; LCP under 2.5 s on a throttled mobile run |
| **4 Shopping** | Add Capri. Re-check product page, bag and checkout against the plan; out-of-stock and unavailable-size blocking; server price validation tests | Customer flow passes in Playwright, including stock edge cases |
| **5 Firebase** | Schema doc with the collection mapping (D4); rules review; rate limits; Google and phone sign-in on a real project | Rules tests pass; sign-in works on the real project (⛔ project needed) |
| **6 Razorpay** | Test mode with real test keys: success, failure, cancel, duplicate callback, webhook | All 5 cases pass on Razorpay test mode (⛔ keys needed) |
| **7 Shiprocket** | Real API: serviceability from 141008, rates, shipment, AWB, label, manifest, tracking webhook, cancel, RTO; reverse pickup for returns | One real test shipment cycle (⛔ account needed) |
| **8 Admin** | Close gaps (banners, SEO management screen review); permission review | Admin test list in the master plan passes |
| **9 Extras** | Re-verify wishlist, reviews, coupons, tracking, returns, abandoned cart, emails, chatbot, sitemap, robots, reports | Each item demonstrably works, or is clearly labelled unavailable |
| **10 Testing + deploy** | Full customer and admin journeys; Lighthouse; axe accessibility; broken links and images; testing report; deploy to the owner's Firebase project | Written testing report; live URL on the owner's project |

---

## 4. Missing assets and credentials

### Assets (owner or licensed sources)

| Asset | Status | Notes |
| --- | --- | --- |
| Real DATES product photographs | ⛔ Missing | Needed before launch. Until then, licensed sample photos are shown and labelled "Sample — not DATES stock". |
| Licensed model photography for the demo catalogue and campaign | ⛔ Blocked in this cloud session | The session's network blocks unsplash.com and pexels.com. Phase 2 needs those hosts allowed, or the owner uploads photos (see D1). |
| Hero campaign video (5–12 s) | ⛔ Missing | From the brand, or a licensed stock clip (same network block applies) |
| DATES logo | ✅ Present | `brand/dates-logo-source.jpg`, badge PNG/WebP. A vector (SVG) logo would give sharper results. |
| Business details: legal name, address, GSTIN, HSN codes, support contacts | ⛔ Missing | For invoices and the footer |
| Reviewed legal text: privacy, terms, returns | ⛔ Missing | Current text is a draft, not legal advice |
| Instagram handle | ⛔ Missing | Section hidden until supplied |

### Credentials

Full table: [PENDING_CREDENTIALS.md](PENDING_CREDENTIALS.md). In short, all of these are still **pending**:

- A Firebase project on the Blaze plan, plus its web config
- Razorpay test keys and webhook secret (live keys after KYC)
- A Shiprocket API user, the exact pickup-location name for Ludhiana 141008, and a webhook token
- Resend API key and a verified sending domain
- Domain name, admin alert email, and the owner's email for the first admin account

Variable names are listed in [`../.env.example`](../.env.example). No credential has been invented, and no secret is in frontend code.

---

## 5. Important technical decisions (for owner approval)

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | **Where the photography comes from** | (a) Best: real DATES photos uploaded by the owner. (b) Until then: real-model photos from **Unsplash or Pexels**. Both licences allow free commercial use, and their image files are downloaded and self-hosted, not hotlinked. Each one is recorded in `IMAGE_LICENSES.md`, and every product using one is labelled as sample content. **Caveat:** those sites do not guarantee model releases, and the clothes are not DATES garments. They are fine for development and editorial mood, **not** for live product listings. AI-generated "models" will not be used. |
| D2 | **Hero** | A licensed or brand video at `public/videos/dates-hero.mp4`: desktop and mobile encodes, a poster image, and a still image under reduced-motion. The R3F 3D scene is used only if no video is available, and gets real lighting and camera work rather than mannequins. |
| D3 | **Image pipeline** | Originals go in `assets-src/` (not served). A script writes AVIF + WebP at 480, 800, 1200 and 1600 px with a JPEG fallback. `ResponsiveImage` uses `<picture>`, `srcset`, `sizes`, `loading="lazy"`, a fixed aspect ratio and a fallback. Admin uploads go to Storage and get resized with the Firebase "Resize Images" extension when deployed. |
| D4 | **Firestore collection names** | Keep the current names: they are already used by the rules, functions and tests. Document the mapping: `inventory` → `productVariants` (stock per size/colour) + `inventoryMovements` (audit trail); `shipping` → `shipments`; `websiteSettings` → `settings`. The other collections in the plan (users, products, categories, carts, orders, payments, coupons, reviews, returns, notifications) already exist under those names. |
| D5 | **DATES logo on product images** | Do not burn a watermark into real product photos. Show the DATES mark as a small overlay on product cards and the gallery instead. That covers uploaded photos too, and keeps originals clean for marketplaces. |
| D6 | **Reuse rather than rewrite** | The commerce engine, security model and admin work and are tested. Phases 2–3 replace the visual layer (images, hero, homepage). Later phases focus on verifying with real credentials. |
| D7 | **Remove `legacy/`** | The old static runway page is unused and full of SVG dummies. Delete it in Phase 2. It stays recoverable from git history. |
| D8 | **Let the owner see it without installing anything** | Optional: deploy a **staging** site to the owner's own Firebase project as soon as one exists, with Razorpay in test mode, so the flow can be checked from a browser. |

---

## 6. Phase log

| Date | Phase | Result |
| --- | --- | --- |
| 2026-12-03 | 1 — Audit | Audit done. Typecheck, build and 26 integration tests pass. Gaps G1–G14 recorded. Plan and decisions D1–D8 approved by the owner. |
| 2026-12-03 | 2 — Images | Image pipeline, folders, `imageAssets.ts`, `ResponsiveImage`, brand-mark overlay, sample labels, banner upload, "set as main" and `legacy/` removal done. Photos were first blocked (stock sites refuse automated searching), then **unblocked by the owner's Google Drive folder of DATES photos**. |
| 2026-12-03 | 2 — Images (photos) | 32 owner photos + 5 campaign stills from the brand film processed into AVIF/WebP/JPEG. Catalogue rebuilt to 23 products matched to what each photo shows. All illustrations deleted. |
| 2026-12-03 | 3 — Homepage | Campaign video hero, 12 sections, motion system and 3D tilt, animation audit fixes. Typecheck, build and 26 integration tests pass. |
| 2026-12-03 | 5 — Firebase | Schema document; admin access now needs the claim and the `adminUsers` record; rate limits on all customer functions; Storage limited to raster images and MP4/WebM; profile-creation and admin-panel fixes; 5 new rules tests (36 total) and a 10-check sign-in browser test. Real project still missing. |
| 2026-12-04 | 10 — Testing | Plan test lists mapped to the suites; new phone journey test (`npm run e2e:journey`, 13 checks) and site audit (`npm run audit:site`: links, images, layout at 3 widths, SEO, errors, axe accessibility). 7 problems fixed (section 15). Lighthouse mobile: home 47, category 62, product 72 (below the 80 target). Deployment guide, smoke test, monitoring and rollback written. All suites pass. Deployment blocked on the real project and credentials. |
| 2026-12-03 | 9 — Extra features | Audit of the 15 features: 11 gaps closed (courier pickup for returns, new-order and refund emails, support emails, unsubscribe link, sitemap, social links, GA4 with consent) and 2 bugs found by the new browser test fixed (section 14). 9 new server tests (80 total) and a 12-check browser test (`npm run e2e:extras`). All suites pass. |
| 2026-12-03 | 8 — Admin panel | Audit of the 16 admin modules: 6 gaps closed (Payments, Shipping & tracking and Media pages; hero video, poster and button editing; safe homepage links; resolving flagged orders) and 4 bugs fixed (section 13). 4 new server tests (71 total) and a 24-check admin browser test (`npm run e2e:admin`). All suites pass. |
| 2026-12-03 | 7 — Shiprocket | Audit found 11 gaps (section 12), all fixed; admin courier picker with rates and a setup check added. 14 new shipping tests (67 total) and a 6-check browser test (`npm run e2e:shipping`). Real account needs the owner's credentials. |
| 2026-12-03 | 6 — Razorpay | Audit found 6 problems (section 11), all fixed. 17 new payment tests covering the plan's five cases (53 total), browser suites still pass. Real test mode needs the owner's keys. |
| 2026-12-03 | 4 — Shopping | Audit against the plan; 6 bugs fixed (see section 9); 5 new server tests (31 total) and a 13-check browser test of the customer flow (`npm run e2e`). All pass. |

---

## 7. Phase 2 — Images: status

| Item | Status | Notes |
| --- | --- | --- |
| Image folders `public/images/{models,men,women,kids,banners}` | ✅ | Created; filled by the pipeline |
| `assets-src/` originals + `sources.json` licence list | ✅ | See `assets-src/README.md` |
| `scripts/optimise-images.mjs` (`npm run images:optimise`) | ✅ Tested | Crops to aspect; AVIF + WebP at 480/800/1200/1600 px; JPEG fallback; writes `docs/IMAGE_LICENSES.md`. Checked with a test image, which was then removed. |
| `src/config/imageAssets.ts` | ✅ | Central list of every static image slot, plus the responsive-source helper |
| `ResponsiveImage` component | ✅ | `<picture>` with AVIF/WebP `srcset`, `sizes`, lazy loading, async decoding, width/height (no layout shift) and a fallback image on error. Used for every storefront photo. |
| DATES mark on product images (D5) | ✅ | Overlay on product cards and the main gallery image |
| Demo labelling | ✅ | The photos are real DATES products, so the card badge was removed. Product pages for `isDemo` items carry a note that price, sizes and stock are placeholders. |
| Admin: upload / multiple / delete / reorder images | ✅ | Existed already |
| Admin: change main image | ✅ | New "Set as main" button |
| Admin: upload campaign banners | ✅ | Promo, seasonal and social-share images upload to Storage (`content/`) with preview; a URL can still be pasted |
| `docs/IMAGE_LICENSES.md` | ✅ | Lists all 37 images as owned by DATES, with the Drive source |
| `legacy/` removed (D7) | ✅ | |
| **Real model photography** (G1) | ✅ | Owner-supplied DATES photos from Google Drive. The PNG originals are not committed (60 MB); `sources.json` holds each Drive download link, and the optimiser re-downloads them when needed. |
| Catalogue rebuilt around the photos | ✅ | 23 products (11 men, 7 women, 5 kids): jackets, windcheaters, coats, hoodies, sweatshirts, knitwear. Subcategories with no photos yet (shirts, t-shirts, jeans, pants, cord sets, capri, caps) are kept but inactive, so no empty pages show. Coupon `DENIM15` replaced by `OUTER15`. |

Browser check (Playwright, emulators): home, shop, product page and admin pages had 0 broken images and 0 app console errors. The only console message is `apis.google.com` being blocked by this sandbox's network proxy (Firebase Auth loads it), which is not an app bug. Banner uploads and "Set as main" work.

## 8. Phase 3 — Homepage and motion: status

| Item | Status | Notes |
| --- | --- | --- |
| Hero video | ✅ Tested | Owner film `Dates_HeroBanner.mp4` re-encoded to 720p (1.8 MB) and 540p mobile (0.85 MB), no audio track, fast start. Poster crossfades to video. Autoplays muted on desktop and mobile (checked in Chromium). |
| Hero copy and buttons | ✅ | "Define your style." / "Discover the latest collection." (editable in Admin → Settings). Shop now → New arrivals, plus Men, Women and Kids. All visible above the fold at 390 × 664 and 1440 × 900. |
| Video accessibility and performance | ✅ Tested | Plays continuously, no pause button (owner's decision, see FRONTEND_ENHANCEMENT_REPORT.md); never paused by the page, restarted if the browser pauses or stalls it; reduced motion = poster only, film never loaded (checked); 540p on phones and Save-Data; gradients keep the text legible |
| Homepage sections (12) | ✅ | Hero, marquee band, New arrivals, Shop by category, Men/Women/Kids collection bands, Featured, Promo (OUTER15), Best sellers, Brand story, Newsletter, Footer. The placeholder Instagram section was removed. |
| Brand palette | ✅ | Emerald `#0f4a3b` / `#0a3329` and champagne, taken from the film and the crest |
| Motion and 3D effects | ✅ | 3D tilt with glare on product cards and category tiles (mouse only), background parallax, clip-path reveal, staggered scroll reveal, word-by-word headline reveal, press feedback, marquee. See ARCHITECTURE → Motion system. |
| Animation audit fixes | ✅ | `--ease-luxe` changed to a strong ease-out; bag progress bar animates `transform`, not `width`; chat button no longer uses `transition-all`; modal now has a scale-and-fade entrance; hover effects limited to fine pointers; reduced motion keeps colour and opacity changes only. |
| three.js removed | ✅ | Removed the R3F scene and three packages (smaller install, no WebGL cost) |
| Lighthouse / LCP on throttled mobile | 🧪 Not measured | Needs a deployed build; the poster image is preloaded at high priority |
| Safari / iOS autoplay | 🧪 Not tested | Only Chromium is available here; the video is muted + playsInline, which iOS requires |

Checks run: typecheck ✅, web build ✅, 26/26 integration tests ✅, Playwright desktop + mobile + reduced-motion screenshots ✅.

## 9. Phase 4 — Shopping: status

### Checked against the master plan

| Area | Status | Notes |
| --- | --- | --- |
| Categories Men / Women / Kids | ✅ | |
| Product types: jackets, hoodies, shirts, t-shirts, caps, windcheaters, cord sets, jeans, pants, capri | ✅ | All exist as subcategories. Types with no DATES photo yet are hidden until their first published product (see fix 1). |
| Product fields: name, description, SKU, price, sale price, category, sizes, colours, images, stock, variants, status, SEO title and description | ✅ | Stock is per size/colour variant |
| Product page: main image, gallery, zoom, size, colour, quantity, live stock, add to bag, buy now, wishlist, description, reviews, related | ✅ | Plus PIN-code delivery check and recently viewed |
| Sold-out or unavailable sizes cannot be added | ✅ Tested | Server refuses too (fix 2 closes the last browser gap) |
| Bag: add, remove, quantity, change size and colour, coupon, subtotal, delivery, discount, payable total | ✅ Tested | |
| Bag saved for signed-in customers | ✅ Tested | Stored in Firestore `carts/{uid}`; a guest bag is merged in at sign-in |
| Prices and discounts validated on the server | ✅ Tested | The server prices every line from the database. Client-sent prices, totals, statuses and user ids are dropped (new test). The current price applies even if it changed after the item went in the bag (new test). |
| Checkout: contact, mobile and email, address, PIN-code check, delivery option, coupon, summary, payment choice, place order | ✅ Tested | |
| Prepaid and Cash on Delivery | ✅ Tested (test double) | Online payment goes through the local Razorpay test double. The order is marked paid only after the server verifies it; a failed payment never is. Real Razorpay test keys are Phase 6 (⛔ keys needed). |

### Bugs found and fixed

1. **Capri and the other hidden types could not be used.** The admin product editor only listed visible categories, so no product could be added to a hidden type. It now lists them all, marked as hidden. Saving a published product into a hidden type makes it visible in the shop.
2. **The bag could exceed stock.** The product page and wishlist did not count what was already in the bag (3 in the bag + 3 more with 4 in stock = 6). Adding is now capped at stock minus what is in the bag, and the page says when you already have all of it.
3. **Profiles were not created for Google, phone or returning sign-ins.** The app sent `name: null` and the server rejected it, so those customers had no profile and their addresses were silently not saved. Both sides are fixed, with a regression test.
4. **Everything looked sold out while stock loaded.** The product page and the bag's size list showed every size struck through as "sold out" until stock data arrived. They now show "Checking availability…" instead.
5. **An invalid coupon could not be removed at checkout**, which blocked the order. A "Remove code" link now appears next to the error.
6. **The product page promised same/next-day delivery**, which breaks the Phase 7 rule. It now points to the courier's estimate for the customer's PIN code. The bag drawer's Checkout button is now also disabled while an item is sold out, matching the bag page.

### Tests

- `npm run test:int` / `npm test`: **31 integration tests pass** (5 new: client-sent prices ignored, current DB price charged, unpublished/disabled/mismatched items and bad quantities refused, duplicate lines merged before the stock check, profile created with null fields).
- `npm run e2e`: **13 browser checks pass** (Playwright, against the emulators) covering sold-out and disabled sizes, quantity caps, a stock drop while in the bag, sign-in keeping the bag, invalid coupon, COD order (DB price, stock reserved), saved address, failed payment (not paid), successful payment (paid only after server check).

### Not tested here

- Real Razorpay test mode (Phase 6, needs keys), real Shiprocket rates and serviceability (Phase 7, needs an account), Google and phone sign-in against a real Firebase project (Phase 5).
- Safari and Firefox; only Chromium is available in this environment.

## 10. Phase 5 — Firebase backend and customer accounts: status

| Plan item | Status | Notes |
| --- | --- | --- |
| Email and password sign-in | ✅ Tested (emulator) | Register, verification email and link, wrong password, password reset, sign-in |
| Google sign-in | ✅ Tested (emulator, partly) | The Google account path and profile creation pass. The pop-up itself could not run here: it loads `apis.google.com`, which this sandbox blocks. The test runs the pop-up automatically wherever that host is reachable. |
| Phone OTP | ✅ Tested (emulator) | Send code, wrong code refused, right code signs in, profile has the number |
| Customer profiles | ✅ Tested | Created by `ensureProfile` for every sign-in method (the Phase 4 fix covers Google and phone) |
| Collections and schema document | ✅ | [SCHEMA.md](SCHEMA.md): every collection, its fields, who can read or write it, and the mapping to the plan's names (decision D4) |
| Security rules | ✅ Tested | Customers cannot write orders, payments, stock, coupons, prices or system fields; they read only their own orders, returns and refunds |
| Admin role-based access | ✅ Tested | Claim **and** `adminUsers` record, checked by functions, Firestore rules, Storage rules and the admin UI (fix 1) |
| Customer-specific order access | ✅ Tested | |
| Server-side validation | ✅ | zod on every function; rules validate product, coupon, cart and profile writes |
| Protected admin routes | ✅ Tested | Signed-out visitors go to sign-in; customers see "No admin access"; the owner gets in |
| Storage rules | ✅ Tested | Admin-only uploads; raster images ≤10 MB and MP4/WebM ≤60 MB (fix 3) |
| Input validation | ✅ | |
| Rate limiting | ✅ Tested | Every customer function now has a limit (fix 2). Table in SCHEMA.md. |
| **Sign-in on a real Firebase project** | ⛔ Blocked | Needs the owner's Firebase project (Blaze plan) with the providers set up as in [CONFIGURATION.md §7](CONFIGURATION.md#7-firebase-authentication-providers) |

### Fixes

1. **Removing an admin was not immediate.** The admin flag lives in the sign-in token for up to an hour, and the rules and functions trusted it. Admin access now also needs the `adminUsers` record, which removal deletes, and removal signs the person out everywhere. The admin screen checks the same thing.
2. **Some customer functions had no rate limit**: order quotes, payment verify and retry, cancel, returns and profile creation. All now have one.
3. **Storage accepted any `image/*` or `video/*`**, including SVG, which can carry script. It now takes JPEG, PNG, WebP and AVIF images and MP4 or WebM video only, matching the upload screen.
4. Admin product edits are now validated like new products (name, URL slug, published flag).
5. Clear messages for more sign-in errors: blocked pop-up, account already using another method, SMS quota, network failure, and others. Before, these showed raw Firebase codes.
6. Setup notes added for the real project: India-only SMS region (blocks SMS-pumping fraud), password policy, account linking, authorised domains, and the Storage-reads-Firestore permission.

### Tests

- `npm test`: **36 integration tests pass**. The 5 new ones cover: a removed admin is blocked while the token still says admin, owner removal, product edit validation, rate limiting, and Storage upload rules.
- `npm run e2e:auth`: **10 browser checks pass** (sign-in flows and route guards).
- `npm run e2e`: the 13 shopping checks still pass with the new rules.

### Still to do on the real project (blocked)

- Turn on the sign-in providers and check each one live, including real SMS and the Google pop-up.
- Deploy the rules and approve the Storage → Firestore permission; create the owner with `scripts/make-admin.mjs`.
- Recommended before launch: **App Check** (reCAPTCHA Enterprise), so only the real site can call the functions. It needs a site key from the project.

## 11. Phase 6 — Razorpay: status

| Plan item | Status | Notes |
| --- | --- | --- |
| Server-side order creation | ✅ Tested (test double) | `createOrder` prices from the database, reserves stock and creates the Razorpay order with the server's total |
| Razorpay checkout | ✅ Tested (test double) | Browser gets only the order id, amount and public key id |
| Payment signature verification | ✅ Tested | HMAC-SHA256 of `order_id|payment_id`, constant-time compare, then a fresh lookup with Razorpay |
| Webhook verification | ✅ Tested | HMAC-SHA256 of the raw body; wrong signature → 401, nothing stored |
| Success and failure handling | ✅ Tested | Failures recorded in `paymentAttempts`; the order stays open for a retry, then expires after 30 minutes |
| Duplicate payment protection | ✅ Tested | A second payment for a paid order is recorded and flagged for refund (fix 4) |
| Idempotent order processing | ✅ Tested | Concurrent verifies, both webhooks and replays confirm once |
| Payment transaction records | ✅ | `payments`, `paymentAttempts`, `refunds`, `webhookEvents` ([SCHEMA.md](SCHEMA.md)) |
| No secret keys in the browser | ✅ | Key secret and webhook secret are Cloud Functions secrets only |
| Paid only after server verification | ✅ Tested | Also: only **captured** payments count (fix 3) |
| **Five cases on real Razorpay test mode** | ⛔ Blocked | Needs the owner's test keys and webhook secret on the deployed functions. Steps: [TESTING.md § Razorpay test mode](TESTING.md#razorpay-test-mode-phase-6-sign-off) |

### Fixes

1. **A webhook could be lost.** The "already handled" marker was saved before processing, so if processing failed, Razorpay's retry was answered "duplicate" and the payment was never recorded. The marker is now kept only after success.
2. **The webhook trusted an order id from the payment's notes**, which the browser controls. Orders are now found only by their Razorpay order id.
3. **"Authorized" payments were treated as paid without being captured.** On a manual-capture account that money is auto-refunded after a few days, while the order shipped. The server now captures the payment (after checking the amount) and counts only captured payments, on the browser, webhook and reconciliation paths. Webhooks use Razorpay's current view of the payment, not the event's snapshot.
4. **A second payment for an already-paid order was silently ignored**, so the customer was charged twice with no trace. It is now recorded and the order is flagged for a refund.
5. **A wrong amount threw an error and left no record**; on the webhook this meant endless retries. The payment is now recorded, the order is not confirmed and is flagged for a refund, and the webhook is acknowledged.
6. The old "webhook replay" test never replayed an event. Real replay tests now exist, using a new mock endpoint that resends an exact event.

### Tests

- `npm test`: **53 integration tests pass**, including 17 in `payments.test.ts` for the plan's five cases (list in [TESTING.md](TESTING.md)).
- `npm run e2e` (13 checks) and `npm run e2e:auth` (10 checks) still pass.

### Not tested here

- Real Razorpay test mode: UPI, cards with 3-D Secure, the real webhook payloads and dashboard resend. Our test double follows Razorpay's documented API and signatures, but only the real account proves it.

## 12. Phase 7 — Shiprocket shipping: status

| Plan item | Status | Notes |
| --- | --- | --- |
| Authentication | ✅ Tested (test double) | API-user login on the server; token cached 9 days in `system/` (no browser access); re-login on 401 |
| Pickup address configuration | ✅ Tested (test double) | Ludhiana **141008** via `SHIPROCKET_PICKUP_LOCATION`; Admin → Settings → **Check Shiprocket setup** confirms it exists with that PIN |
| PIN code serviceability | ✅ Tested | Product page and checkout preview; **enforced again in `createOrder`** (fix 1) |
| Courier availability and shipping rates | ✅ Tested | Admin sees usable couriers with rate and days, and picks one (fix 2) |
| Shipment creation, AWB generation | ✅ Tested | Locked against double clicks (fix 3); readable errors |
| Shipping labels, manifests | ✅ Tested | Stored on the shipment; open from the order screen |
| Order tracking | ✅ Tested | Admin and customer views; scheduled re-sync for missed webhooks (fix 7) |
| Webhooks | ✅ Tested | URL renamed so Shiprocket accepts it (fix 6); constant-time token check |
| Shipment cancellation | ✅ Tested | Cancel and re-create; cancelling an order cancels its shipment (fixes 4, 5) |
| Delivery status updates | ✅ Tested | Forward-only; failed delivery, lost, damaged and pickup problems flagged (fix 8) |
| RTO handling | ✅ Tested | Prepaid → refund flag; COD → no cash collected; stock back once on RTO delivered (fix 9) |
| Prepaid and COD shipments | ✅ Tested | `payment_method` COD/Prepaid sent; only COD couriers used for COD (fix 10) |
| No same/next-day promise unless a courier confirms | ✅ Tested | Express sold only with a 1-day courier and shipped with it; a slower courier needs an explicit override that flags the express-fee refund (fix 11) |
| Credentials on the server only | ✅ | Secrets in Secret Manager; nothing in `VITE_*` |
| **Real Shiprocket account** | ⛔ Blocked | Needs the owner's API user, pickup address and webhook token. Steps: [TESTING.md § Shiprocket](TESTING.md#shiprocket-phase-7-sign-off) |

### Fixes

1. **Orders to PIN codes no courier serves were accepted** if the browser check was skipped, and so was COD where no courier collects cash. `createOrder` now checks on the server. If Shiprocket is down, the order is still taken (as standard) and flagged for the admin, so a courier outage doesn't stop sales.
2. **The admin could not see couriers or rates**; the "recommended" courier was always used, even for COD orders it might not support. The order screen now lists the usable couriers with rate and delivery days.
3. **A double click could create two Shiprocket orders.** Creation is now locked per order.
4. **A cancelled shipment could not be re-created** (the old AWB blocked it). It can now, with a new courier reference, and updates for the old AWB no longer move the order.
5. **A customer could cancel an order after its AWB was assigned** and the courier would still pick it up. Cancelling an order now cancels the shipment first, and is refused once the parcel is with the courier.
6. **Shiprocket would refuse our webhook URL**: a third-party guide quoting Shiprocket's docs says URLs containing "shiprocket" or "sr" are refused. The endpoint is now `courierWebhook`.
7. **A missed webhook left tracking stale forever.** A job re-checks active shipments every 3 hours.
8. **A courier "CANCELED" update would have cancelled the customer's order and released its stock.** It now only marks the shipment cancelled. Failed delivery, lost, damaged and pickup exceptions flag the order for the admin. Status names like "IN TRANSIT-AT DESTINATION HUB" are now understood.
9. **RTO gave no instruction.** RTO now flags the order: refund for prepaid, "COD not collected" for COD. Stock returns once when the parcel is back.
10. COD orders now only use couriers that collect cash.
11. **Express could ship with a slow courier.** Express orders now default to the next-day courier, and choosing a slower one needs an explicit override that flags an express-fee refund.

### Tests

- `npm test`: **67 integration tests pass**, including 14 in `shipping.test.ts` (list in [TESTING.md](TESTING.md)).
- `npm run e2e:shipping`: **6 browser checks pass**: setup check, courier rates, shipment + AWB with the chosen courier, label, tracking update on the admin screen, customer tracking on a phone-sized screen.
- `npm run e2e` (13) and `npm run e2e:auth` (10) still pass.

### Not tested here

- The real Shiprocket API: exact field names, real courier rates, the real webhook payload, label/manifest PDFs, and **whether the COD amount Shiprocket collects equals our order total**. We send `sub_total` as the item subtotal before discount, with the discount, shipping and COD fee as separate fields; Shiprocket's docs don't make the arithmetic clear, so check 6 in the runbook confirms it.

### (Resolved) How photography was unblocked

The owner shared a Google Drive folder. The options below remain the way to add more photos:

1. **Pexels API key (free):** add it in the cloud environment settings under *Network secrets* for host `api.pexels.com`. Photos and the hero video are then picked through the official API.
2. **Send photos:** put real DATES photos (or stock photos you downloaded from Unsplash or Pexels) in a Google Drive folder, or upload them to `assets-src/<folder>/`, with the photo page link for each stock photo.
3. **Admin upload:** product photos can be uploaded directly in Admin → Products once a Firebase project exists.

---

## 13. Phase 8 — Admin panel: status

The admin panel is at `/admin`. It loads only for admins, and every action is checked again on the server. Screenshots: `docs/screenshots/admin-payments.png`, `admin-shipping.png`, `admin-media.png`.

| Module (plan) | Status | Where / notes |
| --- | --- | --- |
| 1 Dashboard | ✅ Tested | Today's and 30-day sales, orders, pending fulfilment, low stock, a "needs attention" list and a sales trend |
| 2 Product management | ✅ Tested | Add, edit, publish, delete; prices; flags; specifications and care; per-product SEO |
| 3 Category management | ✅ Tested | Subcategories with image, order, visibility and SEO |
| 4 Image management | ✅ Tested | **New Media page**: every upload with the product or section using it, photo problems, deleting unused uploads (fix 3). Upload, alt text, colour tag, reorder and main image happen on each product |
| 5 Inventory management | ✅ Tested | Per-variant stock with a reason and history (`inventoryMovements`), low-stock filter, CSV |
| 6 Order management | ✅ Tested | List, search, filters, CSV; order screen with timeline, status changes limited to allowed steps, refunds |
| 7 Payment management | ✅ Tested | **New Payments page**: verified payments, payments flagged for refund, failed attempts, refunds, CSV (fix 1) |
| 8 Shipping and tracking | ✅ Tested (test double) | **New Shipping & tracking page**: ready to ship, awaiting pickup, in transit, problems, RTO, delivered, cancelled; tracking refresh (fix 2). Courier choice, AWB, label, manifest, pickup, cancel on the order screen |
| 9 Customer management | ✅ Tested | Search, profile, addresses, order history, marketing consent, CSV |
| 10 Coupons and discounts | ✅ Tested | Percent/fixed, cap, minimum, dates, usage limits, category/product limits, first order only; the server applies them |
| 11 Returns and refunds | ✅ Tested | Approve/reject → picked up → received (restock) → refund (Razorpay, or recorded manual refund for COD) |
| 12 Reviews | ✅ Tested | Pending/approved/rejected; approving updates the product rating |
| 13 Homepage banners | ✅ Tested | Announcement; hero text, **button, desktop and phone video and poster** (fix 4); promo and seasonal banners with uploads |
| 14 SEO management | ✅ Tested | Store defaults and share image; per-product and per-category title and description |
| 15 Sales reports | ✅ Tested | Date range, daily/weekly/monthly, gross, discounts, refunds, cancellations, net, AOV, prepaid vs COD, top products, CSV |
| 16 Website settings | ✅ Tested | Shipping fees, free-shipping threshold, COD fee and limit, return window, low-stock threshold, abandoned-cart delay, support contacts, Shiprocket setup check |
| Role-based permissions | ✅ Tested | Two roles: **owner** (also manages the admin team) and **admin**. All 13 admin server functions check the admin claim and the `adminUsers` record first; Firestore and Storage rules do the same. Finer staff roles (e.g. packing staff who cannot refund) are not built; they can be added if the owner wants them |

The plan's "Admin must be able to" list is covered by `npm run e2e:admin` in a real browser: add/edit products, upload real photos, colours/sizes/variants, update stock, view new orders, change status, generate shipments, view payment status, process returns and refunds, manage banners.

### Gaps closed and bugs fixed

1. **No payment management screen.** Payments were visible only one order at a time. Added the Payments page; payment and failed-attempt records now carry the order number (older records show "Open order") and the failed-attempts table shows the Razorpay payment id for matching with the Razorpay dashboard.
2. **No shipping overview.** Added the Shipping & tracking page, which groups shipments by stage and highlights problems and RTO.
3. **No image management.** Added the Media page and two admin functions (`adminMediaAudit`, `adminMediaDelete`). Deleting a product used to leave its photos in storage; they now show under *Unused uploads* and can be deleted. The server refuses to delete anything still in use or outside `products/` and `content/`.
4. **The hero video, poster and button were fixed in code.** They are now editable under Content, SEO & team, with video uploads up to 60 MB (Storage rules updated). Empty fields fall back to the built-in campaign film.
5. **Homepage links were not checked.** A `javascript:` link could have been saved as a banner button. The form checks links, and the Firestore rules now accept only `/…` (same site) or `https://…`.
6. **A flagged order could only be cleared by refunding it.** Added **Mark resolved** with a required note; the flag and note are kept in `attentionLog` (`adminResolveAttention`).
7. **Bug: saving a product failed with "permission denied" after its stock changed** while the editor was open. The editor sent back its stale copy of server-kept counters (`totalStock`, ratings, sales), which the rules rightly refuse. The editor no longer writes them. Found by the new browser test.
8. Return action buttons read "Approved"/"Rejected" (a status); they now read "Approve"/"Reject".
9. The media audit showed "undefined" for products without a name; it now shows "Unnamed product <id>".

### Tests

- `npm test`: **71 integration tests pass**, including 4 new in `admin.test.ts` (resolving flags, order numbers on payment records, homepage link rules, media audit and safe delete).
- `npm run e2e:admin`: **24 browser checks pass** (list in [TESTING.md](TESTING.md)).
- `npm run e2e` (13), `npm run e2e:auth` (10) and `npm run e2e:shipping` (6) still pass; typecheck and production build pass.
- The new pages were checked at phone width (390 px): no sideways scrolling; wide tables scroll inside their box.

### Not tested here

- Real Firebase Storage and real large video uploads (tested on the Storage emulator with small files).
- Razorpay refunds against the real API (test double only; covered by the Phase 6 runbook).
- The local emulator holds leftover test products from the server tests, so its Media page shows many "no photos" warnings; `npm run emulators:fresh` clears them. A real project will not have them.


---

## 14. Phase 9 — Additional e-commerce features: status

Each of the 15 features in the plan was checked against the code, then in a real browser (`npm run e2e:extras`). "Test double" means the local stand-in for Shiprocket (`scripts/mock-gateways.mjs`); emails are recorded in `notifications` but not sent locally (`EMAIL_PROVIDER=log`).

| Feature (plan) | Status | Where / notes |
| --- | --- | --- |
| 1 Wishlist | ✅ Tested | Guests keep a wishlist on the device; it merges into the account on sign-in (`wishlists/{uid}`). Heart on cards and product page, Account → Wishlist |
| 2 Customer reviews | ✅ Tested | Signed-in customers only, one per product, held for moderation; "Verified purchase" added by the server when the customer has received the item |
| 3 Ratings | ✅ Tested | Average and count kept by the server from approved reviews only; star breakdown on the product page |
| 4 Coupons | ✅ Tested | Checked and applied on the server (Phase 4 and 8 tests) |
| 5 Order tracking | ✅ Tested (test double) | Account → Orders: timeline, courier, AWB, latest scan, courier link; also in the help chat for the customer's own orders |
| 6 Return and refund requests | ✅ Tested (test double) | Customer requests from a delivered order within the return window → admin approves → **admin books the courier pickup (new)** → the courier scan marks it picked up → received (restock) → refund. Account → Returns & refunds shows the pickup AWB and each refund |
| 7 Abandoned cart recovery | ✅ Tested | Every 30 minutes; only signed-in customers who opted in; one reminder per cart; stops if they ordered. **The email now has a one-click unsubscribe link (new)** |
| 8 Email notifications | ✅ Tested (log mode) | Welcome, every order status, **refunds with the amount (new)**, return pickup details (new), support acknowledgement (new), abandoned cart; store-team alerts for **new orders (new)**, support messages (new) and low stock. Listed for the customer under Account → Notifications |
| 9 Order confirmation | ✅ Tested | Confirmation page and email only after the server confirms payment or COD |
| 10 Shipping notifications | ✅ Tested (test double) | Packed, shipped, out for delivery, delivered and returned-to-origin (RTO) emails from courier updates |
| 11 Basic chatbot / support | ✅ Tested | Help chat: order status (own orders only), returns, refunds, shipping, sizes, product search; hands over to a contact form. **Customers now get a reference number and a confirmation email; the team gets the message by email (new)** |
| 12 SEO metadata | ✅ Tested | Per-page title, description and share image; products served with JSON-LD by `seoProduct` |
| 13 Sitemap | ✅ Tested | `/sitemap.xml`: home, shops, categories, products, **collections and help pages (new)**. A broken `/contact` link was removed |
| 14 Robots.txt | ✅ Tested | `/robots.txt` blocks admin, account, checkout, cart and `/unsubscribe`; points to the sitemap |
| 15 Analytics and sales reports | ✅ Tested | Admin Reports (Phase 8). **Google Analytics 4 added (new)**: off until the store enters a measurement ID; visitors are asked first; page views, searches, product views, add to bag, wishlist, checkout and purchase |

"Do not show non-functional buttons": the footer Instagram link pointed to a placeholder; social icons now show only for links the store has entered. Every new button (book pickup, cookie settings, unsubscribe) works and is tested.

### Gaps closed and bugs fixed

1. **Return pickups had to be arranged outside the system** (gap G12). Admin → Returns now has **Book courier pickup** for approved returns. It creates a Shiprocket return order (customer → Ludhiana warehouse) and AWB, emails the customer the pickup details, and shows the AWB to admin and customer. Courier scans move the return to "picked up". A second booking is refused; a failed booking shows the reason and a **Retry** button.
2. **The store team got no email for new orders.** A new-order alert (order number, total, COD/prepaid, express) now goes to `ADMIN_ALERT_EMAIL` once the order is confirmed.
3. **Refund emails had no amount, and partial refunds sent none.** Every refund now sends one email with the amount, for full and partial refunds, Razorpay or manual.
4. **Support messages were only stored.** The customer gets a reference and a confirmation email; the team gets the message by email.
5. **Abandoned-cart emails had broken product images and no unsubscribe.** Images now use full URLs; the email has a personal one-click unsubscribe link (with the `List-Unsubscribe` headers mail providers use) and a link to email preferences.
6. **The sitemap linked to `/contact`, which does not exist**, and left out collections and help pages. Fixed.
7. **Placeholder Instagram link in the footer.** Replaced by Instagram, Facebook and YouTube links set in Admin → Content, SEO & team; only `https://` links are accepted (form and Firestore rules).
8. **No analytics.** Added GA4 with a consent banner and a "Cookie settings" link in the footer; nothing loads and no events are kept until the visitor agrees. Purchases are reported once per order, only after the server confirmed it. The privacy policy now explains this.
9. **A tracking link in emails was inserted unescaped.** It is now escaped and must be `https://`.
10. **Bug: marking a return received twice at the same moment restocked twice.** The status check, restock and update now happen in one transaction.
11. **The customer returns page said "15 days" even if the store changed the window.** It now uses the store setting.
12. **Bug: customers could not request a return without filling "Details (optional)"** — the server rejected the empty field. The same problem affected cancelling without a reason, the contact form without an order number, and admin stock and refund changes without a note. All now accept an empty field. Found by the new browser test.
13. **Bug: analytics events on a page opened directly could be lost** if the product loaded before the store settings, and product views were counted twice in development. Events from visitors who agreed are now held until the settings load, and each product view is counted once. Found by the new browser test.

### Tests

- `npm test`: **80 integration tests pass**, including 9 new in `extras.test.ts` (order confirmation and new-order alert, partial refund email, support emails, return pickup booking and courier scan, double "received", empty optional fields, unsubscribe link, sitemap and robots, social link and analytics ID rules).
- `npm run e2e:extras`: **12 browser checks pass** (list in [TESTING.md](TESTING.md)).
- `npm run e2e` (13), `npm run e2e:auth` (10), `npm run e2e:shipping` (6) and `npm run e2e:admin` (24) still pass; typecheck and production build pass.

### Not tested here

- **Shiprocket's return-order API against the real account.** The request follows Shiprocket's public API (`/orders/create/return`, then AWB with `is_return`), but the exact fields could not be confirmed from their documentation in this environment. Checked only against the test double; see [TESTING.md](TESTING.md) § Shiprocket for the real check.
- **Real email delivery** (Resend) and how the emails look in Gmail and Outlook.
- **Real Google Analytics.** Locally, events are checked in the page's `dataLayer`; nothing is sent to Google. The store needs its own GA4 measurement ID.

---

## 15. Phase 10 — Testing and deployment: status

Full results: [TESTING_REPORT.md](TESTING_REPORT.md).

| Plan item | Status | Notes |
| --- | --- | --- |
| Customer tests (13 items) | ✅ Tested (payment, tracking and returns against test doubles) | Mapped item by item in TESTING_REPORT §2. New `e2e:journey` covers register, sign-in, browse, filter, sort, search, colour/size, valid coupon, COD, confirmation and order progress on a phone |
| Admin tests | ✅ Tested | `e2e:admin` (24 checks) |
| Mobile and desktop responsiveness | ✅ Tested | `audit:site` at 390, 768 and 1280 px; one sideways-scroll bug fixed |
| Speed | 🟡 Partial | Lighthouse mobile: home 47, category 62, product 72. Improved (product was 48), but below the 80 target. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) |
| Broken images and links | ✅ Tested | `audit:site`: 79 public pages and 8 account pages, none |
| Forms | ✅ Tested | All browser suites |
| Firebase rules | ✅ Tested | Integration tests |
| Payment and shipping flows | 🧪 Not tested for real | Test doubles only; real checklists in TESTING.md |
| Error handling | ✅ Tested | No JavaScript errors, console errors or failed requests on any page; failure paths in the suites |
| SEO | ✅ Tested | Title, description, canonical and one `<h1>` on every indexable page; Lighthouse SEO 100 |
| Accessibility | ✅ Automated only | axe-core WCAG 2.1 A/AA: no violations after 2 fixes; Lighthouse 98–100. No screen-reader test yet |
| Deployment instructions | ✅ Written | [DEPLOYMENT.md](DEPLOYMENT.md): pre-deploy checks, deploy, smoke test after every deploy, monitoring and backups, rollback |
| Deployment | ⛔ Blocked | Needs the real Firebase project (Blaze plan), Razorpay keys, Shiprocket account, Resend key and domain (section 4) |

### Fixes

1. **Account pages scrolled sideways on phones** (about 760 px wide on a 390 px screen). Fixed.
2. **Product cards:** the photo link and the title link were both read to screen readers, and the photo link's name did not match its content. The photo link is now skipped by screen readers and the keyboard; "sold out" and "new" are read with the name.
3. **"Sold out" label contrast** too low. Fixed.
4. **Product page layout shift** of 0.30 (the footer showed first, then jumped down). Now 0.
5. **Fonts from Google Fonts blocked the first paint.** Now served from the site (same fonts, open licence).
6. **Product photo appeared late.** The server-rendered product page now preloads the right-sized photo and shows a responsive picture before the app starts.
7. **Code size.** Scroll reveals use the browser's own animation (no GSAP), the homepage is its own bundle, Firebase Storage loads only in the admin panel. (Later, after the final audit, GSAP was removed altogether: motion is now CSS.)

### Tests

- New `npm run e2e:journey`: 13 checks on a 390 px phone, including that the coupon discount and stock reservation are stored by the server and that a first-order coupon is refused the second time.
- New `npm run audit:site`: crawls the site at three widths and fails on broken links or images, missing alt text, sideways scrolling, JavaScript or network errors, SEO gaps, and axe accessibility violations.
- `npm test` (80), `e2e` (13), `e2e:auth` (10), `e2e:shipping` (6), `e2e:admin` (24), `e2e:extras` (12) all pass after the fixes.

### Not tested here

Real Razorpay, Shiprocket, Resend and Google Analytics; Safari and Firefox; a manual screen-reader pass; speed on the deployed site; load testing. See TESTING_REPORT §5.
