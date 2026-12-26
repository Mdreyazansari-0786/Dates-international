# DATES — Brand Visual Refinement, Hero Carousel & Tax Invoice

This change refines how DATES looks; it does not rebuild anything. It covers:

- a warm beige palette in place of the green;
- a five-slide homepage carousel in place of the campaign video;
- a 3D letter-assembly wordmark in the header;
- a GST tax invoice, with the store owner's business details entered in admin.

Sign-in, the catalogue, cart, checkout, payments (Razorpay), shipping (Shiprocket), orders and admin permissions work as before. The automated suites listed under [Regression results](#regression-results) check this.

**Checkpoint.** The state before this work is commit `a2d4895` on `main`; a local tag `checkpoint-before-brand-refinement` points to it. The tag could not be pushed from this environment: the git proxy refuses tag pushes. To go back, run `git revert` on the commit that follows `a2d4895`, or check out `a2d4895`.

---

## 1. Files modified

| Area | Files |
| --- | --- |
| Palette and motion | `frontend/src/index.css` |
| Homepage | `frontend/src/hero/Hero.tsx` (rewritten), `frontend/src/config/heroSlides.ts` (new), `frontend/src/pages/Home.tsx`, `frontend/src/config/imageAssets.ts`, `shared/types.ts` (promo default photo), `frontend/src/stage/CampaignStage.tsx`, `frontend/src/stage/scene.ts` |
| Header, footer | `frontend/src/components/Header.tsx` (wordmark), `frontend/src/components/Footer.tsx` |
| Logo | `frontend/public/brand/dates-badge-*.png` / `.webp`, `frontend/public/favicon.png`, `frontend/public/apple-touch-icon.png` (regenerated from the new gold logo) |
| Sign-in pages | `frontend/src/components/auth/AuthShell.tsx`, `frontend/src/pages/Login.tsx`, `frontend/src/admin/AdminSignIn.tsx` (classes only, no logic) |
| Admin | `frontend/src/admin/AdminApp.tsx`, `frontend/src/admin/Settings.tsx`, `frontend/src/admin/InvoiceSettings.tsx` (new), `frontend/src/admin/OrderAdmin.tsx` (Invoice link) |
| Invoice | `shared/invoice.ts` (new), `shared/index.ts`, `shared/types.ts` (`Order.invoice`), `backend/functions/src/invoice.ts` (new), `backend/functions/src/index.ts`, `backend/firestore.rules`, `frontend/src/components/InvoiceView.tsx` (new), `frontend/src/pages/account/Invoice.tsx` (rewritten) |
| Tests | `backend/functions/test/integration/invoice.test.ts` (new), `tests/e2e/e2e-admin.mjs`, `tests/e2e/e2e-defects.mjs` |
| Docs | this report, `docs/SCHEMA.md`, `docs/TESTING.md`, `frontend/public/images/README.md` |

## 2. Theme

The palette tokens live in `frontend/src/index.css` (`@theme`), so every page that uses them changed together: store, sign-in, cart, checkout, account, admin, modals, toasts and the invoice.

| Role | Token | Value |
| --- | --- | --- |
| Primary background (warm beige) | `beige` | `#E8DDCC` |
| Secondary background (ivory) | `ivory` | `#F8F5EF` |
| Surface (cream) | `cream` | `#F2EBDD` |
| Accent (champagne gold) | `champagne` | `#C6A66A` |
| Dark (deep espresso) | `espresso` | `#30271F` |
| Primary text | `ink` | `#211C18` |
| Secondary text | `smoke` | `#6B6055` (see note) |
| Borders | `line` | `#D8C9B5` |
| White | `paper` | `#FFFFFF` |

**Secondary text.** The requested secondary text colour, `#74695D`, has a contrast of 3.99:1 on the beige. That is below the 4.5:1 that WCAG AA requires for normal text. The site therefore uses `#6B6055`, a shade darker in the same hue, which gives 4.56:1 on beige and 5.63:1 on ivory. For the same reason, the bronze used for small gold labels is `#6F5630` (5.13:1). Champagne `#C6A66A` is used for lines, frames, rings and accents, never for small text on beige.

**Where green was removed:**

- the emerald tokens themselves;
- the ticker band and the promo banner on the homepage (the promo banner was green satin);
- the glows in the footer and admin gradients;
- the 3D campaign stage's light;
- the dark-green login and admin sign-in panels;
- the admin sidebar.

The dark areas that remain (footer, admin sidebar, the "brand story" band) are espresso, not green.

**Where green stays.** Green remains only where it means "success": the `ok` colour (`#1F6F43`) on delivered-status badges, the "saved / added" button state and success notes. Product colour names such as "Emerald" in the catalogue are product data and were not changed.

**Glass.** The sign-in card is now a light ivory glass with a champagne rim, with white fields and ink text. Elsewhere, glass stays limited to small overlays: the "Worn here" label on the carousel and the header once you scroll.

## 3. Homepage carousel

`frontend/src/hero/Hero.tsx` replaces the video hero. The slide content is in `frontend/src/config/heroSlides.ts`.

**Layout:**

- **Desktop:** copy on the left; on the right, a large photo in an arched frame with an offset champagne outline.
- **Phones and tablets:** the photo sits above the copy.
- **Copy on each slide:** a collection label, the headline, the text, "DATES — Feel Free", and **Shop Now** and **Explore Collection** buttons.

All five slides' copy sits in the same grid cell, so the hero keeps the same height on every slide. Measured heights, before and after changing slide:

| Width | Height |
| --- | --- |
| 1280 px | 792 px |
| 768 px | 1066 px |
| 390 px | 960 px |

There is no layout shift and no sideways scroll at any width.

| # | Collection | Headline | Text | Shop Now → | Explore Collection → |
| --- | --- | --- | --- | --- | --- |
| 1 | Signature | Express Your Everyday. | Discover effortless fashion designed for your everyday confidence. | Featured | Best sellers |
| 2 | Men's | Confidence in Every Detail. | Contemporary styles designed to make every moment your own. | Men | New in · men |
| 3 | Women's | Style Without Limits. | Discover modern silhouettes and effortless everyday elegance. | Women | New in · women |
| 4 | Kids | Little Styles. Big Personalities. | Comfortable, playful fashion for every little adventure. | Kids | New in · kids |
| 5 | New Arrivals | Your Style. Your Freedom. | Explore the latest DATES collection and discover something new. | New in | Featured |

**Motion.** All animation uses CSS `transform`, `opacity` and `clip-path`.

- **Photos:** the incoming photo slides in from the side it comes from, while its frame opens (`clip-path`) and the image settles from a 1.08 zoom. This takes about 1 s. Going back reverses the direction. The outgoing photo fades and drifts the other way.
- **Text:** the label, each headline word, the text, the tagline and the buttons enter in a stagger of 60–80 ms per element.
- **Depth:** with a mouse, the photo and the gold frame drift a few pixels apart as the pointer moves, and the photo drifts slowly as the page scrolls.

**Controls and behaviour:**

- The carousel autoplays at 6 s per slide. (Update: it is now a dark full-width banner that changes every 5.5 s, including while the mouse is over it; see section 15 of `docs/DATES_HOMEPAGE_EXPERIENCE_REPORT.md`.)
- The active indicator fills as a progress line, and a counter shows the slide number (01 / 05).
- Previous and next buttons are provided.
- The carousel pauses while the mouse is over it, while keyboard focus is inside it, and while the tab is hidden.
- A pause / play button stops it until play is pressed (WCAG 2.2.2).
- The ← and → keys change slide.
- Swipe works on touch screens; the hero leaves vertical page scrolling alone.
- With **reduced motion** on, it starts paused and slides simply crossfade.

**Accessibility.** The carousel follows the W3C carousel pattern:

- `aria-roledescription` is set on the carousel and on each slide;
- hidden slides are `inert` and `aria-hidden`;
- changes are announced politely, only while the carousel is paused.

The page `h1` describes the store, and each slide's headline is an `h2`.

## 4. Campaign photo sources

Every photo is DATES's own product photography from the owner's Google Drive. These are the same files listed in `docs/IMAGE_LICENSES.md` and `frontend/public/images/README.md`. No stock photos were used and no product was invented. Each slide shows a model wearing a garment from the catalogue, and the "Worn here" label names that garment and links to it in search.

| Slide | Photo | DATES product worn |
| --- | --- | --- |
| Signature | `images/women/women-blush-hoodie-model.jpg` | Blush Crest Hoodie |
| Men's | `images/men/men-leather-bomber-model.jpg` | Leather Bomber Jacket |
| Women's | `images/women/women-db-coat-model.jpg` | Double-Breasted Long Coat |
| Kids | `images/kids/kids-varsity-model.jpg` | Kids Varsity Jacket |
| New Arrivals | `images/women/women-varsity-model.jpg` | Varsity Bomber |

The promo banner's default photo is now `images/men/men-denim-sherpa-model.jpg` (Denim Sherpa Jacket), replacing the green satin still. If the old satin image is still saved in the store settings, the site shows the new default instead. A photo uploaded in Admin → Settings is still used as before.

**Missing assets.** No new photography was needed. If you would like a separate wide campaign shoot for New Arrivals (rather than reusing an on-model product photo), add the photo to the Drive folder and it can be swapped in `heroSlides.ts`.

**The old film.** The campaign film files are kept in `frontend/public/videos/` but are no longer shown.

## 5. Header wordmark

The `Logo` in `frontend/src/components/Header.tsx` renders the round DATES crest (the new gold coin, see [Logo](#logo)). Next to it, the word DATES is drawn as five letters, and screen readers still hear "DATES".

**Animation.** On the first page of a visit (once per browser session, using `sessionStorage`):

- the crest turns in like a coin;
- **D** swings in from the left;
- **A** swings in from the right;
- **T**, **E** and **S** rise from below;
- each letter has a slight 3D turn (`rotateY` / `rotateX` under `perspective`).

The animation lasts about 1.6 s, after which the wordmark stays still. Later pages show it static.

Only `transform` and `opacity` animate. Every letter already holds its final place, so the logo's box never changes: it measured the same at 150, 450, 900 and 1700 ms. The home link works from the first frame. A faint champagne edge under each letter gives depth.

On hover, the letters turn bronze in a short wave. With reduced motion on, the letters simply fade in.

### Logo

The owner supplied a new logo: a gold coin on cream with the D-and-palm monogram, "DATES" and "Feel Free". It replaces the earlier green badge everywhere the site shows the logo, because every one of those places loads the same files. They were regenerated from the supplied artwork under the same names, so no code had to change:

| File | Used by |
| --- | --- |
| `frontend/public/brand/dates-badge-64.png`, `-128.webp` | Header, footer, admin sidebar, chat |
| `frontend/public/brand/dates-badge-128.png` | Admin gate, order emails |
| `frontend/public/brand/dates-badge-256.png` / `.webp` | Invoice header, Razorpay checkout, 3D sign-in coin |
| `frontend/public/brand/dates-badge-512.png` / `.webp` | Large faint crest on the homepage, 3D campaign stage, search-engine logo, fallback product image |
| `frontend/public/favicon.png` (64 px) | Browser tab |
| `frontend/public/apple-touch-icon.png` (180 px) | Phone home-screen icon, on the site's beige because iOS shows transparency as black |

The coin is cropped edge to edge with a transparent background, like the old badge. The small sizes are lightly sharpened so the monogram stays legible at 34 px in the header.

**Garments are unchanged.** Garments in the product and campaign photos that carry the older green or embroidered crest are product photography and were not changed.

## 6. Tax invoice

**Where it appears.** The invoice is at `/account/orders/<order>/invoice` (the **Invoice** button on the customer's order page, and a new **Invoice** button on the admin order page).

**Layout.** It follows the usual Indian e-commerce invoice layout. The DATES design and content are its own; no other brand appears.

1. **Identity and invoice details:**
   - DATES crest, wordmark and "Feel Free";
   - **Tax Invoice**;
   - invoice no. and date;
   - order no. and date.
2. **Sold by:**
   - legal name and trade name;
   - registered address;
   - GSTIN and PAN;
   - state and code;
   - contact.
3. **Bill to** and **Ship to:** the customer's name, address, phone, email and place of supply. The supply type is shown as CGST + SGST within Punjab, IGST for other states.
4. **Line items** (cards on a phone, a table on wider screens and on paper):
   - product with colour, size and SKU;
   - HSN, qty, unit price, discount;
   - taxable value, GST %;
   - CGST and SGST, or IGST;
   - line total.

   Shipping and the COD fee appear as their own lines.
5. **Totals:** items, discount, shipping, COD fee, taxable value, tax and **grand total**, plus the amount in words (Indian numbering, e.g. "Rupees One Lakh Twenty Thousand … Only").
6. **Payment:** method, status and the Razorpay payment reference.
7. **Declaration** and "For <legal name> — Authorised signatory". There is a signature line, but no signature image is invented.

**Print and PDF.** **Print / save as PDF** uses the browser's print dialog with an A4 print stylesheet. Buttons are hidden on paper, the tints are kept, and table rows never split across pages.

**How it is issued** (`backend/functions/src/invoice.ts`):

- The first time an eligible order's invoice is opened, by the customer or an admin, the server issues it in one transaction:
  - it takes the next number from an unbroken series per financial year, `DI/26-27/00001`, `DI/26-27/00002` and so on (16 characters at most, as GST requires);
  - it works out every line;
  - it stores the invoice on the order with a copy of the seller details.
- Opening it again shows the same invoice. Later changes to the settings only affect new invoices.
- Orders that never became a sale (awaiting payment, payment failed, cancelled, returned to origin) get no invoice.

**Tax calculation.** Order totals, payment and tax calculations at checkout are **not** changed. DATES prices include GST, so the invoice only splits what the customer paid into taxable value and tax:

- **Taxable value:** taxable = paid × 100 / (100 + rate), rounded to the paisa; the tax is the remainder. CGST and SGST are each half (rounded so they add up exactly).
- **Coupon discount:** shared across the lines it applied to, in exact paise.
- **Shipping and COD fee:** taxed with the goods (composite supply), at the highest rate among them.
- **Rate per garment:** 5% up to ₹2,500 per piece and 18% above. These are the apparel rates in force since 22 September 2025, and they can be changed in settings.
- **Reconciliation:** the server refuses to issue an invoice whose lines do not add up exactly to the order total. The automated tests check this.

**Business details.** No business detail is in the code or the repository.

- **Where they are entered:** the owner enters them in **Admin → Settings → Invoice & business details** (new):
  - legal name and trade name;
  - registered address;
  - state (the GST state code is filled in from it);
  - PAN and GSTIN;
  - contact email and phone;
  - authorised signatory;
  - invoice prefix;
  - GST rates and the ₹2,500 limit;
  - a default HSN and an HSN per category;
  - a confirmation tick.
- **Who can see and change them:**
  - only admins can read them; the Firestore rule `adminConfig/{id}` is admin-read only, and customers are refused;
  - only the store owner can change them (`adminSaveInvoiceSettings`);
  - the invoice counter is server-only.
- **Validation:**
  - PAN format;
  - the GSTIN check digit;
  - the PAN must appear inside the GSTIN;
  - the GSTIN's state code must match the chosen state.

  This catches typing mistakes; it cannot confirm that a GSTIN is registered to DATES.
- **Until every required detail is entered and the confirmation is ticked:**
  - no tax invoice is issued and no number is used;
  - customers see an **Order summary**, with the GST columns and the seller's tax details marked "Pending";
  - admins see a **Draft** that lists what is missing.

## 7. Business details

The owner has shared the GST registration certificate (Form GST REG-06: a regular registration for a proprietorship, with the legal name and the trade name "DATES INTERNATIONAL"). The details are **not** committed to this public repository: the owner enters them once in Admin → Settings → Invoice & business details, which keeps them in Firestore (adminConfig/invoice, readable by admins only). Then:

1. **Legal name / trade name.** For a proprietorship the legal name is the proprietor's own name, exactly as on the certificate; "DATES INTERNATIONAL" goes under trade name. The invoice prints the trade name first, with "Legal name: …" under it, and is signed "For DATES INTERNATIONAL".
2. **Authorised signatory.** For example the proprietor's name with "(Proprietor)". Optional.
3. **HSN codes.** **Fill suggested HSN codes** fills every empty category with a 4-digit heading (enough for a turnover up to ₹5 crore). The headings are 6201 for men's jackets, coats and windcheaters, and 6202 for women's and unisex kids' ones. Hoodies, sweatshirts and knitwear are 6110, T-shirts 6109, trousers and jeans 6203 / 6204, shirts 6205 / 6206 and caps 6505. Please confirm them with your accountant.
4. **GST rates.** 5% / 18% with the ₹2,500 limit are the defaults. Please confirm them with your accountant.
5. **Contact email and phone for invoices.** Use the ones you want customers to see.

**Paste details.** So the owner does not have to type each field, the panel has a **Paste details** box. It takes either a list with one detail per line ("Legal name: …", "GSTIN: …", "Contact phone: …") or the text copied out of the GST registration certificate. **Fill the form** fills the legal name, trade name, address, GSTIN, signatory, email, phone and prefix that it finds. It works out PAN and state from the GSTIN and gives empty categories the suggested HSN codes. Nothing is saved: the owner checks the form, ticks the confirmation and saves. A valid GSTIN typed by hand also fills an empty PAN and state. The parser is `parseBusinessDetails` in `shared/invoice.ts`. It is tested with a list and with the certificate's text in three layouts, using made-up details. An order placed before the details were saved gets its numbered invoice the first time it is opened after saving.

### 7a. Update: a more detailed invoice layout

The invoice now follows the usual GST layout:

- "Tax Invoice · Original for recipient";
- an invoice-details strip (invoice no., invoice date, order no., order date, place of supply with state code, reverse charge);
- Sold by with the trade name and legal name, GSTIN, PAN and state code;
- state codes for bill-to and ship-to;
- quantities in PCS;
- an **HSN-wise tax summary**: shipping and the COD fee are counted with the goods, as part of the same supply;
- total GST in the totals box;
- terms (prices include GST, reverse charge No, B2C supply, computer-generated, E. & O.E.) and "For <trade name>" above the signatory.

It still calculates no tax in the browser: it shows what the server stored when the invoice was issued. An ordinary order prints on one A4 page. Checked with the certificate's details in the emulator, through the real admin form, for an order within Punjab (CGST + SGST) and one to Maharashtra (IGST), at 390, 768 and 1280 px and as a PDF.

Tests for this update:

| Check | Result |
| --- | --- |
| `npm test` (backend integration, incl. a new test of the suggested HSN codes) | 96 passed |
| e2e:admin (now presses Fill suggested HSN codes, checks the saved codes, the line's HSN and the new invoice sections) | 31 passed |
| e2e:auth, e2e, e2e:journey, e2e:orders, e2e:shipping, e2e:extras | 10, 13, 13, 23, 6, 12 passed |
| e2e:defects | 22 passed, 0 failed |
| audit:site | 87 pages, no issues |

## 8. Admin

The admin shell has the same identity as the store:

- espresso sidebar with champagne active icons;
- ivory pages with white cards;
- beige sign-in gate.

Settings lists the five carousel slides with their photos. (Update: the owner can now edit, hide and restore them there; see section 14 of `docs/DATES_HOMEPAGE_EXPERIENCE_REPORT.md`.) The old hero video, poster and text fields are no longer shown, but nothing stored was deleted. The new invoice panel is described above.

## Regression results

All runs used the local Firebase emulators with the demo catalogue, the local Razorpay test simulator and the Shiprocket mock. No real payment, courier or business data was used.

| Check | Result |
| --- | --- |
| `npm run typecheck` (store, admin, functions, tests) | Pass |
| `npm run build` | Pass. The 3D stage chunk was already over Vite's 500 kB notice and loads only on desktop; the invoice page is its own small chunk. |
| `npm test`: backend unit and integration tests in the emulators | **93 passed in 7 files**, including the new `invoice.test.ts` (details below) |
| `npm run e2e:admin` | **29 passed**, including the 4 new invoice steps (details below) |
| `npm run e2e:auth`, `e2e`, `e2e:journey`, `e2e:orders`, `e2e:shipping`, `e2e:extras` | All passed |
| `npm run e2e:defects` | 22 passed |
| `npm run audit:site`: 83 public pages at phone, tablet and desktop width, plus 8 account pages | **No issues.** It checks broken links and images, sideways scrolling, JavaScript and console errors, failed requests, SEO basics, and axe WCAG 2.1 A/AA. |

**What the new invoice tests cover:**

- `invoice.test.ts`:
  - amount in words;
  - the GSTIN check digit;
  - the financial year boundary in IST;
  - exact paise allocation of a coupon;
  - CGST + SGST for Punjab and IGST for another state;
  - the 5% / 18% split;
  - HSN by category;
  - the COD fee line;
  - a coupon that applies to only some lines;
  - an invoice that does not add up is refused;
  - customers cannot read the settings or call the admin functions;
  - a non-owner admin cannot change the settings;
  - a confirmation with problems is refused;
  - the counter is unreadable by customers;
  - no number is used while details are missing;
  - numbers are sequential;
  - opening an invoice again returns the same one;
  - a settings change does not alter an issued invoice;
  - an unpaid online order gets no invoice until payment is verified.
- `e2e:admin` invoice steps:
  - draft with the missing list;
  - the owner fills in the panel and a mistyped GSTIN is caught;
  - an issued invoice shows the number, seller, buyer, IGST for Maharashtra, HSN and signatory, and its total matches the order;
  - it prints to a PDF over 20 kB;
  - reloading keeps the same number;
  - the customer sees their invoice, next in the series, on a 390 px phone with no sideways scroll.

The e2e suites other than `e2e:admin` ran before three last presentation-only changes: the grand-total row layout, the A4 print stylesheet and the short "Save" label on phones. `e2e:admin` ran after all of them.

**Sample invoice check.** An emulator order paid by COD: a ₹1,699 sweatshirt and a ₹2,799 jacket, delivered in Punjab. The seller details were obviously fake test values.

| Line | Paid | Taxable | CGST | SGST | Adds up |
| --- | --- | --- | --- | --- | --- |
| Sweatshirt (5%) | ₹1,699.00 | ₹1,618.10 | ₹40.45 | ₹40.45 | ✓ |
| Jacket (18%, over ₹2,500) | ₹2,799.00 | ₹2,372.03 | ₹213.49 | ₹213.48 | ✓ |
| COD fee (18%) | ₹49.00 | ₹41.53 | ₹3.74 | ₹3.73 | ✓ |
| **Invoice total** | **₹4,547** | | | | = order total ₹4,547 ✓ |

- Number `DI/26-27/00001`.
- "Save as PDF" produced **one A4 page** with the logo, both address blocks, the table, the totals, the declaration and the signatory.

**Responsive checks (390 / 768 / 1280 px)**

| Page | Sideways scroll | Errors | Notes |
| --- | --- | --- | --- |
| Homepage | none at any width | none | Hero height identical on every slide (760 / 1066 / 907 px) |
| Tax invoice | none | none | Cards on phones, table on tablet and desktop, one A4 page in print |
| Customer sign-in, cart, admin dashboard, admin settings (invoice panel) | none | none | Beige, ivory and espresso throughout; no decorative green |

**Motion checks** (measured in the browser):

- **Wordmark:** its box measured the same during the animation; it does not replay on the next page in the same session.
- **Carousel:**
  - it advanced by itself after 6 s;
  - it stayed put while paused;
  - → moved to the next slide;
  - a touch swipe changed the slide;
  - with reduced motion on, it started paused.

## Remaining issues

1. **The invoice business details have not been entered yet.** Until the owner fills in Admin → Settings → Invoice & business details and ticks the confirmation, customers see an order summary, not a tax invoice. The legal name (see section 7) is the only required detail that was not provided.
2. **Confirm with your accountant (CA):**
   - the GST rates (5% / 18% around ₹2,500 per piece);
   - the HSN codes;
   - taxing shipping and the COD fee at the rate of the goods.

   All of these can be changed in settings without code changes.
3. **The invoice date is when it is first opened.** An invoice is numbered the first time the customer or an admin opens it after the order is confirmed; it is not created automatically when payment arrives. To date invoices on dispatch, open **Invoice** on the admin order page when packing. Issuing automatically on confirmation would be a small follow-up.
4. **No credit notes.** A cancelled, refunded or returned order keeps the invoice it was issued with. Partial refunds are not reflected on the invoice.
5. **"Save as PDF" uses the browser's print dialog.** No PDF file is generated on the server, and invoices are not attached to order emails.
6. **Validation catches typing mistakes only.** PAN and GSTIN checks catch typos; they cannot confirm with the GST portal that the GSTIN belongs to DATES.
7. **The carousel was set in code.** Its photos and copy were in `heroSlides.ts`, not editable in admin. (Update: they are now editable in Admin → Settings, with `heroSlides.ts` as the built-in version that "Restore original" returns to.) The old hero fields stay in the database, unused.
8. **The old campaign film is unused.** It remains in `frontend/public/videos/` and can be deleted to save space if it will not be used again.
9. **The checkpoint tag is local only.** `checkpoint-before-brand-refinement` exists only in this environment's copy; the commit `a2d4895` is on `main`.
10. **Secondary text is a shade darker than requested:** `#6B6055` instead of `#74695D`, to meet WCAG AA contrast (section 2).
