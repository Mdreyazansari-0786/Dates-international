# DATES — Premium UI/UX Transformation Report

Visual and UX upgrade of the storefront, sign-in and admin panel. **Nothing about how the site works was changed**: no Firebase config, Firestore structure, security rules, Cloud Functions, prices, stock, cart, checkout, payment, shipping, coupons, routes or admin permissions. Every form keeps its ids, labels, handlers and Firebase calls. All figures on the admin dashboard come from the backend.

- Checkpoint before the work: commit `e39c4be` (local tag `checkpoint-pre-premium-ui`). To roll back the whole transformation: `git revert` the transformation commit, or `git checkout e39c4be -- frontend/src`.
- Tested on the local Firebase emulators with the seeded demo catalogue. Not tested on real phones, on Safari, or against the live Firebase project.

## 1. Design changes

### Palette (`frontend/src/index.css`, `@theme`)

| Token | Value | Use |
| --- | --- | --- |
| `ink` | `#111111` deep black | text, primary buttons, admin sidebar |
| `ivory` | `#F8F5EF` warm ivory | **page background** (was white) |
| `cream` | `#EFE9DF` soft cream | alternate sections, image placeholders |
| `espresso` | `#29221D` | dark campaign sections, footer, admin sign-in |
| `champagne` | `#C6A66A` champagne gold | accents: rules, icons, gold button, text on dark only |
| `champagne-dark` | `#A88953` muted gold | focus outline, decorative fills |
| `bronze` | `#7D6235` (new) | gold-coloured **text** on light backgrounds |
| `smoke` | `#5F5850` (was `#6B6B6B`) | warm grey secondary text |
| `line` | `#E6DFD3` | warm hairlines |

Contrast was computed, not guessed. Champagne on ivory is only 2.1:1, so it never carries text on light backgrounds. Bronze is 5.3:1 on ivory and replaced the three places that used gold text on white (account "Admin panel" link, inventory low-stock number, newsletter hover). The old grey `#6B6B6B` would have dropped to 4.4:1 on cream (below AA), so secondary text became `#5F5850` (5.8:1 on cream, 7.0:1 on white). The axe audit (section 10) confirms no contrast failures on any crawled page.

### Typography

Kept the existing pair, which already matches the brief: **Playfair Display** (serif headings) and **Inter Variable** (sans body). No new font files. New `.kicker` style: a 28 px gold rule before a small-caps label (bronze on light, champagne on dark), used for section eyebrows.

### Glass, surfaces and backgrounds

- `.glass`: at least 66 % white with 20 px blur, a white hairline and a soft espresso shadow. `.glass-dark`: 50 % black with 16 px blur. Without `backdrop-filter` support both become almost opaque, so text never loses contrast.
  - Used only for panels over photos or tinted backgrounds: login panel, newsletter, category and collection labels, product-card details, the brand-story facts and the admin sign-in panel.
  - Never used on tables or long text.
- Section backgrounds, all CSS gradients with no image files:
  - `.bg-lux-ivory`: ivory with soft champagne light.
  - `.bg-lux-cream`: cream with a gold glow.
  - `.bg-lux-dark`: espresso fading to black, with champagne and emerald glows.
  - `.grain`: a 0.5 kB inline-SVG film grain at 7 % on dark sections.
- Inputs (`.field`) use a warm translucent fill and hairline. On focus they get an espresso border plus a champagne ring, so focus doesn't rely on gold alone. `aria-invalid` gives a red border.
- New `.btn-gold` (champagne fill, ink text, 8.2:1) for the single main action on dark imagery: hero "Shop now", promo banner and admin "Sign in". The existing button classes keep their names.

## 2. Skills used

| Skill | How it was used |
| --- | --- |
| `anthropic-skills:ui-ux-pro-max` | Design-system priorities: contrast ≥ 4.5:1, 44 px touch targets, no horizontal scroll, visible labels, errors next to fields, reduced motion. (Invoked earlier in this session for the motion pass; its rules were applied again here.) |
| `anthropic-skills:animate` / `improve-animations` / `animation-vocabulary` | The existing CSS motion system follows them: strong ease-out `cubic-bezier(0.23,1,0.32,1)`, transform/opacity only, hover motion only on fine pointers, a reduced-motion variant for everything. New animations (glass entrance, sliding tab pill, chart bars, aurora, page fade) use the same tokens. |
| `dataviz` | Invoked for the admin charts. Single-series column chart: no legend, bars ≤ 24 px with 4 px rounded tops on one baseline, 2 px gaps, hairline gridlines at 0/half/max, compact ₹ ticks, a hover tooltip per column and a "View as table" fallback. Status counts use horizontal bars with the value at the tip. **The bar colour was validated with the skill's `validate_palette.js`**: the muted gold `#A88953` failed the chroma floor (reads grey), so the charts use `#A8823A`, which passes chroma and 3:1 contrast. |

Not invoked: `emil-design-eng`, `design:design-system` and `design:accessibility-review`. Accessibility was verified with the project's axe-core audit instead (section 10).

## 3. Libraries

**No new dependencies.** The project has no GSAP and no Motion (framer-motion): GSAP was removed in an earlier pass to keep phones fast. All motion is CSS animations and transitions (off the main thread), the Web Animations API for page transitions and reveals, and one shared IntersectionObserver. three.js is still used only by the desktop campaign stage (already in place, loaded lazily, never on phones). Adding GSAP or Motion would have added 30–60 kB of JavaScript for effects CSS already does.

## 4. Components modified

| File | Change |
| --- | --- |
| `frontend/src/index.css` | Palette tokens, ivory page, `.btn-gold`, warm `.field`, `.chip` fill, `.kicker`, `.glass`/`.glass-dark`, section backgrounds, `.grain`, `.rule-gold`, hero gold rule, glass entrance, segmented-tab pill, `.lift`, `.aurora`, admin `.side-link`, chart bar growth, dark-input autofill; reduced-motion variants for each |
| `hero/Hero.tsx` | Gold "Shop now", gold kicker, gold rule that draws in under the headline, frosted Shop Men/Women/Kids buttons. Video logic untouched |
| `pages/Home.tsx` | Section backgrounds (cream categories, cream featured, dark brand story, ivory newsletter); glass labels on category tiles and collection bands; glass fact strip; glass newsletter panel; pill subcategory links; gold promo button |
| `components/ProductCard.tsx` | Cream image well, hover shadow, frosted "View product" bar with arrow, frosted wishlist button (40 px target), frosted "New" badge. Props, wishlist, colour swatches, links unchanged |
| `components/ProductRail.tsx` | Kicker eyebrow; round frosted scroll buttons (44 px) |
| `components/Header.tsx` | Frosted ivory bar once scrolled; ivory mega menu with kickers; ivory search overlay; pill suggestions |
| `components/Footer.tsx` | Espresso gradient with grain; kicker column titles; pill payment badges |
| `components/Modal.tsx` | Ivory panel, softer shadow, lightly blurred backdrop, kicker title (cart drawer, menus, dialogs) |
| `components/CartDrawer.tsx`, `components/Listing.tsx` | Frosted ivory sticky bars (were white) |
| `components/Newsletter.tsx`, `pages/account/AccountLayout.tsx`, `admin/Inventory.tsx` | Gold text on light → bronze (contrast) |
| `components/auth/AuthShell.tsx` (new) | The one sign-in design both sign-in pages render, plus the shared form pieces (section 6) |
| `pages/Login.tsx` | Customer sign-in on the shared design, with a shorter card (section 6) |
| `admin/AdminSignIn.tsx` | Admin sign-in on the same shared design, with an "Admin portal" badge (sections 6 and 7) |
| `admin/AdminApp.tsx` | New shell: grouped dark sidebar with icons, frosted top bar, page fade, mobile overlay, Sign out |
| `admin/ui.tsx` | Shared panels, stat tiles, tables, buttons, new `StatusBadge` and `HBarChart`, rebuilt `BarChart` |
| `admin/icons.tsx` (new) | Line icons for the sidebar and stat tiles |
| `admin/Dashboard.tsx` | New layout and charts (section 7) |
| `admin/Orders.tsx`, `admin/Shipping.tsx`, `admin/Customers.tsx` | Order status shown as a `StatusBadge` (same words); order numbers no longer wrap |
| `backend/functions/test/integration/orders.test.ts` | Test-only fix for a timing race (section 10). No backend code changed |

## 5. Homepage

Section rhythm, top to bottom:

1. Hero film (dark).
2. Emerald ticker.
3. Emerald 3D campaign stage.
4. New Arrivals (ivory).
5. Shop by Category (cream, with glass labels).
6. Men's / Women's / Kids' bands (ivory, with glass labels on the sticky photo).
7. Featured (cream).
8. Promo (emerald photo, gold button).
9. Best Sellers (ivory).
10. Brand story (espresso and grain, champagne italic, glass fact strip).
11. Newsletter (ivory light with a faint crest, glass panel).
12. Footer (espresso and grain).

So light and dark alternate rather than everything being dark or everything glass.

The hero film was checked in a real browser (Playwright Chromium) at 1280, 768 and 390 px and with "reduce motion" on:

- **Plays and loops in every case:** `autoplay`, `muted`, `loop` and `playsInline` are set, `paused` is false and `currentTime` advances.
- **No controls:** `controls` is false and there are no play or pause buttons anywhere.
- **Fills the frame:** object-fit is cover and the video fills the full width.
- **No sideways scroll** at any of the three widths.
- **Right file per screen:** phones get the 540p encode, the others get the full film.
- **Framing unchanged:** `object-position: 50% 10%` keeps heads in view, and on desktop the film is drawn 14 % wider so the models sit beside the headline.

## 6. Sign-in pages: one shared design (`/login` and the admin sign-in)

**Third version (owner feedback: the admin and customer sign-in pages should look the same, and the customer
form was too long).** Version 1 put a white panel on plain ivory. Version 2 gave both pages a glass and 3D scene,
but with two different layouts, and the customer card was long. Now both pages render **the same component**, so
they cannot drift apart.

- **One design, one file:** `frontend/src/components/auth/AuthShell.tsx`.
  - `AuthShell` draws the layout, photograph, story, glass card, crest, motion and the line under the card.
  - It also exports the shared form pieces: `PasswordInput` (Show/Hide), `FormError`, `LockIcon`, `AuthBadge` and
    `useSubmit` (busy and error state). These were duplicated in both pages before.
  - `Login.tsx` and `AdminSignIn.tsx` only supply their own forms and words. Their Firebase calls are unchanged.
- **Layout (both pages):**
  - **Desktop (1024 px and up):**
    - Left: the campaign photograph, with a kicker, a large headline, a gold rule and one line of copy at the bottom.
    - Right: warm espresso light with film grain and slow-drifting champagne and emerald glows.
    - The 440 px smoked-glass card is centred on the right, with the 3D DATES crest centred on its top edge and one line of links under it.
  - **Phones and tablets:** the same photograph becomes a dimmed backdrop behind the card. The photo band that
    used to push the customer form down has gone.
- **The DATES crest is the card's emblem** (owner feedback: the logo was half hidden behind the card's top-right
  corner):
  - It is centred on the card's top edge, half above the card and half over it, and sits **in front of** the glass, so
    it is always fully visible.
  - Size: 92 px on desktop and tablet, 80 px on phones. The title, subtitle and admin badge are centred beneath it.
  - It is the same 3D coin as before (front and back faces with a stacked gold edge). It now faces the viewer, with a
    gentle sway of ±11° (was −20° to +16°) so the "DATES" lettering stays readable, and a light glint every 8 s.
  - It moves with the card (it no longer drifts with the pointer on its own) and turns up to 12° toward the mouse.
  - It settles onto the card 120 ms after the card appears. Under reduced motion it is still and faces front.
  - Checked at all six sizes on both pages: exactly centred, never clipped, always on screen.
  - The admin page no longer shows a second logo above the card on phones; the crest on the card replaces it.
- **Shared look:**
  - Same glass (28 px blur, gold rim that follows the mouse, pointer light).
  - Same title size (32 px, 28 px on phones), labels, 48 px glass inputs, gold button, red error style, spacing and entrance.
- **Intentional differences:**

  | | Customer `/login` | Admin `/admin` |
  | --- | --- | --- |
  | Above the page | The store header. The route still sits inside the store layout, so routing is unchanged | Nothing: full screen, with the DATES logo in the photo panel on desktop |
  | Above the title | The DATES crest | The same crest, then an **"Admin portal"** badge |
  | Photograph and story | Model in the emerald suit; "Orders, returns and your wishlist, in one place." | Model in the hoodie; "The DATES studio." |
  | Under the card | Terms and privacy links, "Secure sign-in" | "← Back to store", "Secure connection" |
  | Forms | Sign in / Register / Mobile OTP tabs, Google, reset | Email and password, reset |

- **Customer card made shorter:**
  - **Removed:**
    - the "DATES" kicker above the title;
    - the reset form's second description (the subtitle already says it);
    - the four chips on the photo;
    - the terms line inside the card (it is now under the card).
  - **Tightened:**
    - Each subtitle is now one line.
    - Gaps are 14 px instead of 16 px.
    - The "or" divider takes 16 px each side instead of 24 px.
  - **Register:**
    - From 640 px up, "Full name" and "Email" share a row.
    - "At least 8 characters" sits beside the Password label and is linked to the field with `aria-describedby`.
    - The marketing-consent text is shorter but asks the same thing: new collections, offers and items left in the bag; optional; unsubscribe any time.
  - **Nothing required was removed:** every field, the consent box, the verification email, reCAPTCHA and the reset flow are all still there.

  Measured against the previous version in Chromium, with the development banner subtracted:

  | | Before | After |
  | --- | --- | --- |
  | Sign-in card height (desktop) | 809 px | **609 px** (−25 %) |
  | Register card height (desktop) | 972 px | **636 px** (−35 %) |
  | Register card height (390 px phone) | 984 px | **721 px** (−27 %) |
  | Scroll needed to reach **Sign in** | 0 at all six sizes | 0 at all six sizes; the button sits 71–164 px higher (71 px at 1440, 110 px at 1366, 129 px at 768, 163–164 px on phones; at 1920 both versions centre the card and it is 8 px lower) |
  | Scroll needed to reach **Create account**, 1366 × 657 laptop | 244 px | **0** |
  | Same, 390 × 844 phone (full screen height) | 135 px | **0** |
  | Same, iPhone 13 in Safari (390 × 664 visible) | about 315 px | **about 81 px** |
  | Same, 375 × 667 phone | 312 px | **78 px** |

  These figures include the centred crest, which adds 32 px to the top of the card (577 → 609 px for sign-in).
  On phones the store's announcement bar and header take about 122 px, and Register needs three fields and the
  consent box. Its button still needs about an 80 px scroll on a 375 × 667 screen and in Safari's visible area on an
  iPhone 13. The admin card (461 px) and the customer sign-in card fit without scrolling at every size tested.

- **Motion (light, and all of it off or reduced to a fade under reduced motion):**
  - Card entrance: 450 ms rise.
  - Two glows drift slowly in the background; the crest settles onto the card (550 ms), sways gently and catches a glint.
  - The card turns up to 3.5° toward the mouse and settles flat while the pointer is over it or a field has focus.
  - Inputs get a champagne focus ring; the gold button lifts 1 px with a soft glow on hover.
  - Switching Sign in / Register / Mobile OTP / Reset fades the new title and form up 6 px in 300 ms (`.auth-swap`); the tab pill slides.
- **Contrast:**
  - Every piece of text in both cards and under them was measured against the lightest pixel behind it: 400 items, at 375 / 390 / 768 / 1366 / 1920 px, with motion on and off. This was re-run with the centred crest and its glow in place.
  - **All pass 4.5 : 1; the lowest is 6.8 : 1.**
  - The "Admin portal" badge first measured 3.7 : 1, so its fill was darkened.
- **Unchanged:**
  - **Inputs and buttons:** every id (`#li-email`, `#li-pass`, `#rg-name`, `#rg-email`, `#rg-pass`, `#ph`, `#otp`, `#rs-email`, `#ad-reset-email`, `recaptcha-box`), the `role="tab"` buttons, the button names and the `autocomplete` values. Customer reset also gained `autocomplete="email"`.
  - **Firebase calls and validation:**
    - Calls: `signInWithEmailAndPassword`, `createUserWithEmailAndPassword`, `updateProfile`, `sendEmailVerification`, `RecaptchaVerifier` + `signInWithPhoneNumber`, `sendPasswordResetEmail` (no account enumeration) and `signInWithPopup(GoogleAuthProvider)`.
    - The same validation messages and rules (name, email pattern, 8-character password, Indian mobile number).
  - **Navigation and sessions:** the safe `next` redirect, `?mode=register`, the hand-off of `/login?next=/admin…` to the admin sign-in, and the admin claim and `adminUsers` checks after sign-in. Sessions are unchanged.
  - **Not added:** no simulated sign-in and no bypass. No backend, database or rules files changed. No new dependencies.
- **Files:**
  - `components/auth/AuthShell.tsx` (new);
  - `pages/Login.tsx`;
  - `admin/AdminSignIn.tsx`;
  - `components/auth/Crest3D.tsx`: the pointer drift (`depth`) is now optional and off by default.
  - `index.css`:
    - added `.auth-swap` and `.crest-in`;
    - the crest faces front with a gentler sway and a slightly smaller glow;
    - removed `.fade-photo`, which is no longer used.
  - The other sign-in styles in `index.css` (`.glass-smoke`, `.field-glass`, `.label-glass`, `.alert-glass`, `.note-glass`, `.tilt-stage`) and `lib/useDepthScene.ts` are reused as they were.

## 7. Admin panel

### Admin sign-in (`/admin` while signed out)

- **Design:** the shared sign-in design from section 6 (`AuthShell`), with an "Admin portal" badge above "Admin sign-in".
- **Photo:** the studio still of the model in the hoodie and emerald blazer.
  - The earlier poster had "DATES WOMEN'S COLLECTION" printed into the image, which ran into the DATES logo on wide screens.
  - On phones the same photo is a dimmed backdrop behind the card.
- **Card contents:** glass inputs, Show/Hide password, Forgot password, a gold "Sign in" with a busy spinner, and light-red errors.
- **Unchanged:** the same Firebase email/password sign-in. Signing in still grants nothing by itself: the admin claim and the `adminUsers` record are checked, and Firestore rules and Cloud Functions enforce every admin action. The "No admin access" screen uses the same dark glass style.

### Shell

- **Sidebar:** black, with the DATES crest and an "Admin" pill. The **same 15 links and labels** are grouped into Overview / Sales / Catalogue / Marketing / People / Store, each with a line icon. The active link gets a champagne marker that grows in and a soft highlight.
- **Sidebar footer:** "View store" and a new **Sign out** button, using the existing `signOut`.
- **Top bar:** frosted ivory with a breadcrumb (DATES Admin / current page), the emulator pill, the user's email and an initial avatar.
- **Page change:** a 320 ms fade-up using the Web Animations API, so nothing re-mounts.
- **Phones:** the sidebar slides over the page with a dimmed, tappable backdrop.

### Dashboard: real data only

Every figure comes from the existing `adminDashboard` Cloud Function, except "Customers". That one is a Firestore `count()` of the `users` collection, which admins can already read under the existing rules, so no rule change was needed. While it loads it shows "—", and if the count fails it says "Could not load the count". It was checked against the emulator database: the tile showed 2, and there are 2 profile documents.

| Asked for | Shown as | Source |
| --- | --- | --- |
| Revenue | "Sales · last 30 days" (headline dark tile), "Today's sales" | `totals.sales30`, `totals.todaySales` |
| Total orders | "Total orders" | `totals.orders` |
| Customers | "Customers" (registered accounts) | Firestore count of `users` |
| Products | "Products" | `totals.products` |
| Pending | "Pending fulfilment" | `totals.pending` |
| Delivered | "Delivered" | `totals.delivered` |
| Low stock | "Low-stock variants" (+ "N out of stock") and the Low stock list | `lowStock` |
| Recent transactions | "Recent orders & payments" table (status badge, payment method and state, total, date) | `recentOrders` |

Charts:

- **"Sales trend · last 30 days":** a column chart of `trend`. When every day is zero it says "No sales recorded in this period." instead of drawing an empty axis.
- **"Orders by status":** pending, delivered and cancelled counts, captioned honestly as counts by current status (they are not a share of one total).
- **"Needs attention":** the panel is kept, with an alert icon on each item.

### Other modules

Every module (orders, order detail, payments, shipping, returns, products, product editor and variants, categories, media, inventory, coupons, reviews, customers, reports, support, settings) renders through the shared `ui.tsx` pieces, so all of them now share the new look:

- **Pages and panels:** serif page titles over a hairline, and white rounded panels with a warm border and a soft shadow.
- **Tables:** an ivory header, row hover and an empty state with an icon. Tables stay plain, with no glass.
- **Buttons:** a gold hairline on hover, plus a press effect.
- **Status:** coloured status badges that always carry the status words.

Search boxes, filters, CSV export and the existing confirmations (`confirm()` before cancelling an order, etc.) are unchanged.

## 8. Animation

- **Kept from before:**
  - hero word rise;
  - clip-path image reveals;
  - scroll reveals;
  - product-card fade-up stagger;
  - 3D tilt on cards and tiles (mouse only);
  - hero parallax and scroll drift;
  - marquee;
  - button fills and presses;
  - nav underline;
  - menus, toasts, the cart drawer slide and the storefront page fade.
- **Added:**

  | Effect | Duration and curve | Why |
  | --- | --- | --- |
  | Hero gold rule | draws in over 1.2 s after 0.7 s | entrance |
  | Glass panel entrance | 450 ms, 12 px rise + 1 % scale | login and admin panels |
  | Sign-in form swap | 300 ms, 6 px rise | switching Sign in / Register / Mobile OTP / Reset on both sign-in pages |
  | Segmented-tab pill | 320 ms ease-out | spatial continuity between tabs |
  | Card lift | 2 px, mouse only | admin stat tiles |
  | Ambient aurora | 18–22 s alternate, transform only | dark sign-in backgrounds |
  | Chart bars | 700 ms, 14 ms stagger | grow once on first render |
  | Admin sidebar marker | grows in | active link |
  | Admin page fade | 320 ms | page change |
  | Mobile sidebar slide | — | with backdrop fade |
  | Product-card bar | — | now a floating glass bar that slides up |

- **Reduced motion:** every new animation has a reduced-motion rule. Movement is removed and plain fades are kept; the aurora and chart growth are off. The hero film keeps playing, by the owner's earlier decision.
- **No bouncing or flashing.**

## 9. Responsive testing

Automated, on the final code:

- **Site audit:** every page reachable from the homepage, plus cart, sign-in, register, search and a 404, at **390, 768 and 1280 px**, plus 8 signed-in account pages at phone and desktop. It checks:
  - sideways scrolling;
  - broken links and images;
  - console and JavaScript errors;
  - SEO basics;
  - axe WCAG 2.1 A/AA (desktop on every page, and phone on the home and product pages).
- **Admin sweep:** all 16 admin pages at 1280, 768 and 390 px: no sideways scroll, an `<h1>` present and no console errors. This sweep found that the dashboard overflowed by 133 px at 1280 px. The cause was the "Recent orders" table forcing its grid column wider, and the same two-column layout existed before this work. It now stacks below 1536 px and the panel clips its own scroll.

Screenshots were reviewed at each width: homepage sections, login (sign-in, register, phone, tablet), listing with card hover, product page, cart drawer, admin sign-in, dashboard (desktop, tablet, phone) and orders.

**Sign-in pages (third version).** Customer sign-in, customer register and admin sign-in were each checked at
1920 × 1080, 1440 × 900, 1366 × 657, 768 × 1024, 390 × 844 and 375 × 667 (18 screens):

- **Sideways scroll:** none on any screen.
- **Console errors:** none on any screen.
- **Card width:** the same on both pages at every size (440 px; 358 / 343 px on phones).
- **Buttons in view without scrolling:** the Sign in button on both pages on every screen; Create account on every screen except 375 × 667 and the iPhone 13 Safari view, where it needs about 80 px (section 6).

## 10. Functional tests

Run on the final code with the local emulators, the seeded catalogue and the local Razorpay/Shiprocket mocks. No real payments.

| Suite | Result |
| --- | --- |
| Typecheck + production build (`tsc -b && vite build`) | pass |
| `npm test` (backend unit, rules and integration) | **81 / 81** |
| `npm run e2e` (shopping, cart, checkout, payment) | **13 / 13** |
| `npm run e2e:auth` (sign-in, register, Google, OTP, reset, admin gate) | **10 / 10** |
| `npm run e2e:shipping` | **6 / 6** |
| `npm run e2e:admin` (admin sign-in, dashboard, products, orders, inventory, coupons, settings…) | **24 / 24** |
| `npm run e2e:extras` | **12 / 12** |
| `npm run e2e:journey` | **13 / 13** |
| `npm run e2e:defects` | **22 / 22** |
| `npm run e2e:orders` (full order flow, COD + prepaid, cancel, coupons, stock) | **23 / 23** |
| `npm run audit:site` (390/768/1280, axe, links, images, overflow, console) | **No issues** — 79 public pages × 3 widths + 8 account pages × 2 widths |
| Hero film check (1280, 768, 390, reduced motion) | plays, loops, muted, no controls, no overflow |
| Admin sweep (16 pages × 3 widths) | no overflow, no console errors |

Notes:

- **One flaky backend test.** The first `npm test` run failed one integration test: "checkout — COD … is idempotent" expected the confirmation-email record to be `skipped` but read it while it was still `queued`. Its wait only checked that the record existed, not that the sender had finished. No backend code was touched in this work (the test passed on a re-run), and the wait now waits for the status to leave `queued`. **81 / 81** after the change.
- **Mock gateways must be running.** An earlier `npm test` run, made with the Razorpay/Shiprocket mocks stopped, failed 39 tests on "connection refused". That is the test setup, not the site.

**Re-run after the second sign-in redesign** (glass and 3D scene, section 6). Only frontend files changed. These
suites were run again on the new code:

| Suite | Result |
| --- | --- |
| Typecheck + production build | pass |
| `npm run e2e:auth` | **10 / 10** |
| `npm run e2e:admin` | **24 / 24** |
| `npm run e2e:journey` (new customer registers and orders on a phone) | **13 / 13** |
| `npm run e2e:defects` | **22 / 22** |
| `npm run e2e` | **13 / 13** |
| `npm run e2e:orders` | **23 / 23** |
| `npm run audit:site` | **No issues** — 79 public pages × 3 widths + 8 account pages × 2 widths (the crest image-size tweak, CSS only, landed while it ran) |
| Sign-in screens at 390 / 768 / 1280 / 1920 px | no sideways scroll, no console errors |
| Panel turn | turns toward the mouse; flat when the pointer is over it or a field has focus |
| Reduced motion | no transforms, no coin sway, no glint |

`npm test` (backend), `e2e:shipping` and `e2e:extras` were not re-run: they do not touch these pages.

**Re-run after the third sign-in version** (one shared design, shorter customer card, section 6). Only frontend
files changed. Run with the local emulators, the seeded catalogue and the Razorpay/Shiprocket mocks:

| Suite | Result |
| --- | --- |
| Typecheck + production build (`tsc -b && vite build`) | pass |
| `npm run e2e:auth` (sign-in, register, Google, OTP, reset, admin gate) | **10 / 10** |
| `npm run e2e:admin` | **24 / 24** |
| `npm run e2e:journey` (new customer registers and orders on a phone) | **13 / 13** |
| `npm run e2e:defects` (includes the chat button never covering `/login` controls at 390 / 768 / 1280) | **22 / 22** |
| `npm run e2e` (shopping, cart, checkout, payment) | **13 / 13** |
| `npm run e2e:orders` | **23 / 23** |
| `npm run e2e:shipping` | **6 / 6** |
| `npm run e2e:extras` | **12 / 12** |
| `npm run audit:site` (390/768/1280, axe, links, images, overflow, console) | **No issues** — 79 public pages × 3 widths + 8 account pages × 2 widths |
| Sign-in behaviour script (36 checks, both pages) | **36 / 36** |
| Text contrast, both cards (418 text items, 5 widths, motion on and off) | all ≥ 4.5 : 1 (lowest 6.5 : 1) |
| Sign-in screens, 3 views × 6 sizes | no sideways scroll, no console errors |

The behaviour script covered:

- **Customer:**
  - Show/Hide password (type and `aria-pressed`).
  - The wrong-password error and the required email field.
  - All three register validation messages and the phone-number validation.
  - Tab switching with its animation, and Forgot password through to "a reset link is on its way" and back.
  - Sign-in leading to `/account`, `?next=/cart`, `?mode=register`, and the `/login?next=/admin` hand-off.
- **Admin:**
  - The "Admin portal" badge, Show/Hide password and the wrong-password error.
  - Reset with an unknown email gives the same answer as a known one.
  - The owner reaches the dashboard; a customer account gets "No admin access".
- **Both pages:**
  - One `<main>` and one `<h1>`.
  - The card turns toward the mouse and settles flat once a field has focus.
  - Under reduced motion: no turn, no crest sway and no drifting light.

`npm test` (backend) was not re-run: no backend, rules or functions file changed.

**Re-run after the crest was centred on the card** (section 6). Frontend layout and CSS only:

| Suite | Result |
| --- | --- |
| Typecheck + production build | pass |
| `npm run e2e:auth` | **10 / 10** |
| `npm run e2e:admin` | **24 / 24** |
| `npm run e2e:journey` | **13 / 13** |
| `npm run e2e:defects` (chat button vs `/login` controls at 390 / 768 / 1280) | **22 / 22** |
| `npm run e2e:orders` | **23 / 23** |
| `npm run e2e:extras` | **12 / 12** |
| `npm run audit:site` | **No issues** — 79 public pages × 3 widths + 8 account pages × 2 widths |
| Sign-in behaviour script | **36 / 36** |
| Crest placement, 3 views × 6 sizes | exactly centred on the card, never clipped, always on screen |
| Text contrast, both cards (400 items) | all ≥ 4.5 : 1 (lowest 6.8 : 1) |

`e2e` (shopping), `e2e:shipping` and `npm test` were not re-run for this change: they do not use the sign-in pages' layout.

## 11. Performance

**Lighthouse was not run this time.** Downloading Lighthouse from npm was blocked by this
session's permission system, so I did not work around it. The figures below are **not Lighthouse
scores**; they were measured with the Playwright/Chromium already installed, using Chrome DevTools
Protocol throttling. The last real Lighthouse run (previous report, before this redesign) gave
**mobile 82 / desktop 98**.

Method: production builds of the pre-redesign checkpoint and of the current code, served locally
with `vite preview`, cache disabled, median of 3 runs.
Mobile = 390×844, 4× CPU slowdown, 150 ms latency, 1.6 Mbit/s down.
Desktop = 1280×800, no throttling. Both builds talk to the same local emulator data.

| Page | Profile | LCP before → after | CLS before → after | Transferred before → after | CSS before → after |
| --- | --- | --- | --- | --- | --- |
| `/` | mobile | 4360 → 4908 ms\* | 0.001 → 0.001 | 487 → 491 KB | 16 → 19 KB |
| `/login` | mobile | 3212 → 1380 ms† | 0 → 0 | 478 → 482 KB | 16 → 19 KB |
| `/shop/women` | mobile | 3288 → 3228 ms | 0.045 → 0.045 | 416 → 420 KB | 16 → 19 KB |
| `/` | desktop | 268 → 304 ms | 0 → 0 | 1016 → 1020 KB | 16 → 19 KB |
| `/login` | desktop | 208 → 120 ms† | 0 → 0 | 503 → 508 KB | 16 → 19 KB |
| `/shop/women` | desktop | 180 → 184 ms | 0.006 → 0.006 | 416 → 420 KB | 16 → 19 KB |

\* On the mobile homepage the LCP element is the **first frame of the hero film** (it replaces the
poster image once the video starts). The hero video logic was not changed. A follow-up run of 6
loads each gave before 4356–5476 ms (median ≈ 4940) and after 4320–5576 ms (median ≈ 5000), so
this difference is run-to-run noise, not a regression. The poster image itself painted at about
1.8–2.2 s in both builds.

† **The `/login` LCP figures are not comparable, so they are not an improvement.**
- Before, the LCP element was the emulator-only "demo accounts" line.
- After, the sign-in panel fades in, so Chrome only reported the small development banner.
- A direct check is more useful: the time until the email field is in the page and fully opaque
  (mobile profile, 5 runs).
  - The field is added to the page at the same moment in both builds (about 3.15 s).
  - Before: fully opaque immediately (median 3.19 s).
  - After: the panel's entrance animation makes it fully opaque about 0.36 s later (median
    3.55 s); it is already 90 % opaque after about 0.25 s.
- That entrance was 0.7 s and is now **0.45 s**; this measurement led to the change.

What changed in weight:
- CSS grew by about **3 KB compressed** (glass, backgrounds, segmented tabs, admin bars).
- JavaScript on the public pages is unchanged (±1 KB).
- No new images, fonts or libraries were added; the newsletter crest reuses the existing
  `dates-badge-512.webp`.
- Admin bundles (loaded only for admins): `AdminApp` 19.2 KB (6.3 KB gz), shared admin `ui`
  9.4 KB.

Layout shift stayed at or below the previous values on every page measured.

Animation cost:
- All new motion is `transform`/`opacity` only.
- `backdrop-filter` is limited to the header, the toolbar, the cards' quick-add strip, and the
  glass panels.
- The aurora glows are two pseudo-elements; they are switched off under reduced motion.

## 12. Remaining issues and things not done

- **Product cards have no one-tap "Add to bag".** A size must be chosen first, so the card keeps "View product" and adding to the bag stays on the product page, which is unchanged. A quick-add with a size picker would be new functionality and was not added.
- **The hero has no separate "Explore collection" button.** The Shop Men / Women / Kids buttons serve that purpose, and the primary button is the store's own CTA from Admin → Content.
- **Admin modules got the new look through the shared components only.** Large forms such as the product editor and settings were not laid out again. No new pagination or custom confirm dialogs were added; the existing native `confirm()` prompts remain.
- **The "Customers" tile counts every profile in `users`,** which includes staff accounts that also shop.
- **Not tested:** real phones, Safari/iOS, the live Firebase project, real Google sign-in and real SMS OTP (all were tested only through the Firebase emulators).
- **Glass on old browsers.** Glass relies on `backdrop-filter`. Browsers without it get near-opaque panels (by design, for readability).
- **Separate open issue from the functional audit:** on the owner's PC the local backend's functions do not load (doctor shows 404 with an empty function list). The exact error is still needed: run `git pull`, restart `npm run backend:local` and share the red "✖ Self-test FAILED" message.
