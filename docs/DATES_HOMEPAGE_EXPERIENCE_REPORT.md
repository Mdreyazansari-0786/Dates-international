# DATES — Homepage Experience: Campaign Hero, Animated Wordmark & Two Themes

This is a frontend-only change. Firebase configuration, the Firestore structure, sign-in and registration,
the catalogue, prices, variants, inventory, cart, wishlist, search, filters, coupons, checkout, orders,
Razorpay, Shiprocket, admin permissions, routes and every backend function are unchanged. No backend file was
edited. (A later update, section 14, lets the owner edit the campaigns in Admin → Settings. It adds one optional
field to the existing settings document, Firestore rules that check its links, and campaign photos to the media
library's in-use list.)

The git tag `checkpoint-before-homepage-experience` marks the commit before this work (`a01cfe2`). It exists in the
local checkout only, because tag pushes are refused here; `git checkout a01cfe2` restores the previous homepage.

## 1. Reference analysis (inspiration only)

The reference homepage (wrogn.com, viewed at 1440 px) was studied for presentation only. Nothing was copied from it:
no logo, photo, copy, layout file or code.

| What the reference does | What DATES took from it | What DATES does differently |
| --- | --- | --- |
| Opens with a full-width campaign carousel: one large photo of models, a bold condensed headline, dots to change slides | The photography dominates the first screen, and the headline is big, uppercase and short | DATES uses its own on-model product photos as a two-photo spread, with the copy in a column beside them, so text never sits on faces or clothes. The campaign copy is DATES's own |
| Merchandises "looks": a campaign photo is followed by the products in it, with prices | Each campaign names what the models wear ("In this look", live name and price, linked) | DATES reads names and prices from Firestore at runtime, so they are never stale or invented |
| Product rails ("top picks", best sellers) with sale prices and quick links | New Arrivals, Featured, Best Sellers and Trending rails | Cards keep DATES's existing behaviour (colour swatches, wishlist, second photo on hover) and add sizes and a real low-stock line |
| Large photo tiles per category with bold labels | Featured collections tiles and the existing category tiles | Labels sit under the photo, in the DATES type system, not across the image |
| A brand manifesto band with a portrait | DATES already had "Our story"; it stays | DATES's own copy, its Ludhiana story |
| Dark announcement bar, compact header, search and icons on the right | Already present in DATES | The DATES header keeps its centred crest and wordmark, adds the theme switch on the left |

Not taken: the reference's neon colour accents, its celebrity-led photography, its dense discount badges and its
logo position. DATES stays "modern classic luxury": warm neutrals, serif display type for section titles, a bold sans
headline only in campaign moments.

## 2. Design decisions

- **Motion uses CSS, View Transitions and the Web Animations API, not a library.** The only animation-related
  package installed is `three` (used by the 3D campaign stage that was already on the homepage). GSAP and Motion are
  not installed, and the brief said to use the existing stack, so no library was added. Every animation uses
  transform, opacity, clip-path or colour, with the project's existing curves (`--ease-luxe`
  `cubic-bezier(0.23, 1, 0.32, 1)` and `--ease-move` `cubic-bezier(0.77, 0, 0.175, 1)`).
- **Photography is never recoloured.** Both themes only change the surfaces around photos. Product photos, the
  logo, the gold coin crest and the 3D stage's gold keep their colours in both themes.
- **Real data only.** The new sections read the live catalogue. Nothing on the homepage invents a product, price,
  discount, stock level or sales figure. Sections with no data are hidden rather than filled.
- **Accessible first.** Every control is a real button or link with a label, keyboard operable, and every animation
  has a reduced-motion version.

## 3. Hero implementation

> **Update:** the hero has since become a dark, full-width banner carousel that changes every 5.5 seconds (the
> campaigns and their copy are unchanged). Layout, behaviour and test results are in section 15; the description
> below is the earlier version.

Files: `frontend/src/hero/Hero.tsx` (rewritten), `frontend/src/config/heroSlides.ts` (rewritten),
`frontend/src/index.css` ("Hero campaign carousel"), `frontend/src/lib/catalog.ts` (`getProductsBySlugs`, new).

| Campaign | Headline | Text | Main button → | Second button → |
| --- | --- | --- | --- | --- |
| 01 DATES Signature | WEAR YOUR FREEDOM. | Discover a new expression of everyday style with DATES. | Explore Collection → `/collections/featured` | Shop Now → `/collections/bestsellers` |
| 02 Men | DEFINE YOUR OWN STYLE. | Contemporary everyday essentials designed for confidence and individuality. | Shop Men → `/shop/men` | Explore Collection → `/shop/men/jackets` |
| 03 Women | STYLE WITHOUT LIMITS. | Express yourself with effortless fashion and modern silhouettes. | Shop Women → `/shop/women` | Explore Collection → `/shop/women/coats` |
| 04 Kids | SMALL STYLES. BIG PERSONALITY. | Comfort, confidence and playful everyday fashion. | Shop Kids → `/shop/kids` | Explore Collection → `/shop/kids/jackets` |
| 05 New Arrivals | YOUR NEXT LOOK STARTS HERE. | Explore the latest DATES collection. | Shop New Arrivals → `/collections/new` | Explore Collection → `/collections/featured` |

Every campaign carries "DATES — Feel Free" with the gold crest.

Layout:
- **Desktop (1024 px and up):** a copy column of 360–540 px on the left and a spread of two portrait photos on the
  right, filling the hero from the header down. The photos take 66% of the hero's area at 1280 and 1440 px. The
  copy never overlaps a photo. The hero is 580–820 px tall, depending on the screen height.
- **Tablet (768 px):** two photos side by side above the copy.
- **Phone:** one photo above the copy; "In this look" lists the first garment only.

Behaviour:
- Changes campaign every 6 seconds.
- **Transition:** the new photos slide in from the side they come from and are revealed with a clip-path wipe, the
  second photo 90 ms after the first. The old photos drift the other way and fade. Photo transitions take 950 ms
  and the fade 700 ms. Each photo also settles from a 1.08 zoom over 1.5 s.
- **Headline:** the words rise one after another.
- **Pointer depth:** on desktops with a mouse, the photos shift slightly with the pointer.
- **Controls:** previous and next buttons, five numbered indicators (with a progress bar on the current one; each is
  named by its visible number and campaign, for example "02 Men", so voice control users can say what they see),
  ← / → keys and swipe on touch screens.
- **Loading:** only the first campaign's photos load with the page. The other campaigns' photos are added once the
  browser is idle, or as soon as the visitor changes campaign. The second photo of each pair loads lazily, so phones,
  where it is hidden, never download it.
- **Pausing:** a pause / play button. The carousel also pauses while the pointer is over it, while one of its
  buttons has keyboard focus and while the tab is hidden; time already spent on a campaign is kept across pauses.
- **Reduced motion:** the carousel starts paused and campaigns crossfade, with no movement.
- **Screen readers:** campaigns not on screen are hidden from screen readers and the keyboard. A polite live region
  announces the campaign only while the carousel is paused (a carousel that talks over the page on every autoplay
  step is worse than silence).
- "In this look" shows each garment's current name and price from Firestore (`effectivePrice`, so a sale price is
  shown when there is one), linking to its product page. If a product is unpublished, the hero falls back to a search
  link and shows no price.
- **Admin:** Admin → Settings lists the five campaigns with both photos, headline and the products worn
  (read-only, as before).

## 4. Campaign assets used

All photos are existing DATES on-model product photos in `frontend/public/images` (AVIF and WebP at 480 / 800 / 1200
/ 1600 px wide, chosen by `ResponsiveImage`). Every model wears the product named; every product exists in the
catalogue (all 13 slugs checked against Firestore).

| Where | Photo | Product worn |
| --- | --- | --- |
| Hero 01 Signature | `women/women-blush-hoodie-model.jpg` | Blush Crest Hoodie |
| Hero 01 Signature | `men/men-logo-hoodie-model.jpg` | Palm Crest Hoodie |
| Hero 02 Men | `men/men-leather-bomber-model.jpg` | Leather Bomber Jacket |
| Hero 02 Men | `men/men-windcheater-model-2.jpg` | Hooded Windcheater |
| Hero 03 Women | `women/women-db-coat-model.jpg` | Double-Breasted Long Coat |
| Hero 03 Women | `women/women-varsity-model.jpg` | Varsity Bomber |
| Hero 04 Kids | `kids/kids-varsity-model.jpg` | Kids Varsity Jacket |
| Hero 04 Kids | `kids/kids-puffer-model-2.jpg` | Kids Colour-Block Puffer |
| Hero 05 New Arrivals | `women/women-belted-coat-model.jpg` | Belted Wool Coat |
| Hero 05 New Arrivals | `men/men-parka-model.jpg` | Navy Fur-Hood Parka |
| Winter Layers banner | `women/women-puffer-model.jpg` | Quilted Puffer Jacket |
| Winter Layers banner | `men/men-windcheater-model-1.jpg` | Hooded Windcheater |
| Winter Layers banner | `kids/kids-denim-sherpa-model.jpg` | Kids Denim Sherpa Jacket |

Featured collections tiles use the photo of a product that is in that collection, chosen at runtime from the live
catalogue.

**Missing assets (recommended photography).** DATES has no dedicated campaign shoot yet; the hero uses 864×1080
product photos. The hero would be stronger with:

1. One landscape campaign photo per campaign (5 in total, 3:2 or 16:9, at least 2400 px wide), models wearing the
   DATES pieces named in the table above, with empty space on one side for the copy.
2. A portrait crop of each (4:5, at least 1200 px wide) for phones.
3. A group photo for "Winter Layers" (a woman, a man and a child in DATES outerwear).
4. Photos at least 1600 px wide for the on-model product shots (the current 1080 px height limits sharpness on
   large, high-density screens).

When these exist, upload them in Admin → Settings (section 14), or put them in `frontend/public/images`, run the
image script to make AVIF / WebP sizes, and change the built-in paths in `frontend/src/config/heroSlides.ts` and
`frontend/src/config/homeCampaigns.ts`.

## 5. Navbar wordmark animation

Files: `frontend/src/components/Header.tsx` (`useWordmarkPlay`, `Logo`), `frontend/src/index.css`
("Navbar wordmark").

- **The assembly:** D swings in from the left, A from the right, and T, E, S rise from below, each with a 3D turn
  (perspective 640 px) and a 90 ms stagger.
- **Gold highlight:** each letter arrives in bright gold with a soft glow, passes through brand gold and cools to
  the header's ink as it lands, so a gold light runs across the word while it assembles.
- **The crest:** settles in with a 2D scale and turn only, so the emblem is never squashed or skewed.
- **When it plays:** once, the first time the homepage is shown in a browser session (whether the visit starts
  there or reaches it later). Never on other pages, and never again in that session (`sessionStorage`). The decision
  is made before the first paint, so the letters never appear and then vanish.
- **No layout shift:** letters only animate transform, opacity and colour from their final positions. Measured
  positions are identical before and after the animation at 1280 and 390 px.
- **No navigation delay:** the link works from the first frame.
- **Phones, tablets and touch screens:** a lighter version, flat (translate, opacity and colour only) and shorter
  (0.7 s, 60 ms stagger).
- **Reduced motion:** the letters simply fade in.

## 6. Theme switcher

Files: `frontend/src/context/Theme.tsx` (new, `ThemeProvider` / `useTheme`),
`frontend/src/components/ThemeSwitch.tsx` (new), `frontend/src/components/Header.tsx`, `frontend/src/App.tsx`
(provider), `frontend/index.html` (pre-paint script), `frontend/src/index.css`.

| Role | Beige (default) | Light olive |
| --- | --- | --- |
| Page background | `#F8F5EF` | `#F0F0E5` |
| Section background | `#E8DDCC` | `#E7E8D8` |
| Surface | `#F2EBDD` | `#F8F5EF` warm cream |
| Accent | `#C6A66A` | `#A8AA8B` (fills), `#7D8061` (lines, details) |
| Dark | `#30271F` | `#31332A` |
| Text | `#211C18` | `#292A22` |

- **Where it is:** a Beige / Olive pill in the left corner of the header from 1024 px. Below 1024 px it is a round
  button showing the active swatch, and the menu also has the full switch. The active theme is marked
  (`role="radiogroup"`, `aria-checked`); arrow keys change it.
- **What changes:** the page background, header, buttons, cards, borders, fields, footer, product sections,
  sign-in and registration, account and admin pages, all through the same colour tokens (Tailwind 4 utilities read
  CSS variables, and the olive theme overrides them under `html[data-theme="olive"]`). Shadows and glows that were
  hard-coded warm brown now use theme channels too.
- **What never changes:** product photos, the logo, the gold coin crest, the 3D stage's gold and the printed invoice
  (forced to beige).
- **Transition:** a circular reveal from the switch (View Transitions API, 0.7 s). Browsers without it get a 0.45 s
  colour fade; reduced motion gets a 0.25 s crossfade.
- **Persistence:** first-time visitors get beige. The choice is saved in `localStorage` (`dates:theme`), restored by
  a tiny script in `index.html` before the first paint (no flash of the other theme), and kept in step across open
  tabs.
- **Contrast in olive:** text 12.6:1 on the page, secondary text 5.8:1, gold-text role 5.9:1, ink on the accent fill
  6.1:1. `#7D8061` is used only for lines and details: as text it would be 3.6:1, below AA.

## 7. Homepage sections

The homepage, in order (the footer comes from the layout):

1. Campaign hero (above)
2. Store promises ticker
3. Campaign stage: Women, Men and Kids posters (3D on desktop, flat elsewhere; existing)
4. New Arrivals rail
5. Shop by category tiles, with subcategory links
6. Men's, Women's and Kids' collection bands
7. **Featured collections (new):** New Arrivals, Best Sellers, Editor's Picks and Sale tiles. Each is pictured with a
   product that is really in it, preferring on-model photos and a mix of women, men and kids. The Sale tile only
   appears while some product has a sale price.
8. Featured rail
9. **Winter Layers campaign banner (new):** three jackets on model, edge to edge, each with its live name and price,
   linking to the product and to its jackets page. On phones the photos scroll sideways.
10. Best Sellers rail
11. **Trending rail (new):** products ordered by their real `soldCount` (updated by the backend when orders are
    paid). Products nobody has bought are not "trending", so the rail appears only once at least four products have
    sales.
12. Promotion from Admin → Settings (existing)
13. Our story
14. Newsletter

Featured collections, Winter Layers and Trending render, and fetch their products, only when the visitor scrolls
within about 800 px of them. Until then a placeholder of the same height holds their place, so the page does not
jump.

**Product cards** now also show the sizes the piece is made in (`XS – XXL`; screen readers hear the full list) and
"Only N left" when the product's total stock is at or under the store's low-stock threshold (Admin → Settings,
default 5). "Sold out" was already shown. Props, state, event handlers and links are unchanged.

## 8. Animation system

| Moment | How |
| --- | --- |
| Page entrance | Hero copy and headline words rise in; wordmark assembly on the first homepage view |
| Scroll reveals | `Reveal` (IntersectionObserver + Web Animations API, 60 ms stagger), existing |
| Image masking | `ClipReveal` on banners, existing; clip-path wipe in the hero |
| Product image transitions | Second photo crossfade and a 1.04 zoom on card hover, existing |
| Parallax | Collection bands (`Parallax`), hero depth with the pointer |
| Buttons | Arrow nudge on hover, 0.97 press scale, existing |
| Navigation hover | Underline sweep on header and menu links (`nav-line`, `hover-line`), bronze wave across the wordmark |
| Theme change | Circular View Transition from the switch |
| Loading states | Skeletons for rails, tiles and product grids |
| Carousel | Directional slide + reveal + fade, progress indicator |

No bouncing, flashing or spinning was added. Hover motion is limited to devices with a fine pointer. Every item above
has a `prefers-reduced-motion` version.

## 9. Files modified

| Area | Files |
| --- | --- |
| Theme | `frontend/src/context/Theme.tsx` (new), `frontend/src/components/ThemeSwitch.tsx` (new), `frontend/src/App.tsx`, `frontend/index.html`, `frontend/src/index.css` |
| Header | `frontend/src/components/Header.tsx` |
| Hero | `frontend/src/hero/Hero.tsx`, `frontend/src/config/heroSlides.ts`, `frontend/src/lib/catalog.ts` |
| Homepage | `frontend/src/pages/Home.tsx`, `frontend/src/config/homeCampaigns.ts` (new), `frontend/src/components/ProductCard.tsx` |
| Theme-aware shadows (class names only) | `frontend/src/components/auth/AuthShell.tsx`, `frontend/src/pages/Login.tsx`, `frontend/src/admin/ui.tsx`, `frontend/src/stage/CampaignStage.tsx` |
| Admin | `frontend/src/admin/Settings.tsx`, `frontend/src/admin/CampaignEditor.tsx` (new), `frontend/src/admin/ImageUpload.tsx` (campaign editor, section 14) |
| Campaign settings | `shared/types.ts`, `frontend/src/lib/campaigns.ts` (new), `backend/firestore.rules`, `backend/functions/src/media.ts` (section 14) |
| Tests | `tests/e2e/e2e-admin.mjs`, `tests/e2e/e2e-defects.mjs` (new campaign copy and photo list), `backend/functions/test/integration/admin.test.ts` (campaign rules and photos) |
| Docs | this report, `docs/TESTING.md`, `frontend/public/images/README.md` |

## 10. Mobile and responsive testing

Checked with Playwright (Chromium) on the emulator catalogue. Screenshots were reviewed by eye at each step.

| Check | Widths | Result |
| --- | --- | --- |
| Hero size and photo share | 390, 768, 1280, 1440 | 1280: hero 1280×760, photo spread 845×688, photos 66% of the hero. 1440: 860 px tall, 66%. 768: two photos side by side (768×478) above the copy. 390: one photo (390×488) above the copy. No headline overflow, no sideways scroll |
| All five campaigns | 1280 | Each headline, text, both buttons with the right links, live names and prices of both garments; no console errors |
| Transition | 1280 | Frames at 260 ms and 510 ms show the new photos sliding in from the side with the clip-path reveal, the second photo slightly behind the first, and the headline words rising one after another |
| Swipe | iPhone 13 profile | Swiping left moves to campaign 02 |
| Keyboard | 1280 | ← / → change campaign; the indicator, previous, next and pause buttons are reachable with Tab |
| Reduced motion | 1280, 390 | The hero starts paused (the button reads "Play campaigns") and stays on 01; the wordmark only fades in |
| Header | 390, 768, 1024, 1280, 1440 | No overflow; the logo is exactly centred; at least 23 px between the menu and the logo at 1024 |
| Theme switch | 390, 768, 1280 | Pill on desktop, round button on phones and tablets (visible on iPhone 13), full switch in the menu; keyboard arrows change it; the choice survives a reload with no flash (the attribute is set before the page renders) |
| Wordmark | 1280, 390 | Gold assembly on desktop, the flat version on phones; letter positions identical before and after, so nothing shifts; it does not replay on a second homepage visit in the same session, or play on other pages |
| Whole homepage, both themes | 390, 1280 | No sideways scroll, no console errors; every section present, including Trending once four products have sales |
| 12 pages × 2 themes × 3 widths (72 views) | 390, 768, 1280 | Home, Women, a product page, cart, sign-in, search, account overview, orders, wishlist, admin dashboard, products and settings: no sideways scroll, no console errors, page background follows the theme. No product photo has a filter in either theme (the only filtered image is the small crest badge on cards, whose drop-shadow is the same in both themes) |
| Touch targets | 390 | Previous, next and pause 40×40 px; campaign indicators 36 px wide × 44 px tall; Explore Collection / Shop Now 174×48 px; "In this look" links at least 24 px tall; the theme button 40×40 px |

Not tested: real iPhone and Android devices, Safari and Firefox. The manual checklist in `docs/TESTING.md` lists
what to try on real phones. View Transitions are not available in Firefox or older Safari: there the theme changes
with a 0.45 s colour fade instead of the circular reveal.

## 11. Performance testing

**Method.** Lighthouse 12, homepage `/`, production builds served by `vite preview` (no compression) against the
seeded emulator catalogue. Two builds were measured, alternating runs:
- **before:** the checkpoint `a01cfe2`;
- **after:** this work.

Three runs of each, medians shown. Mobile is Lighthouse's default profile (simulated slow 4G, 4× CPU slowdown);
desktop uses `--preset=desktop`. These are lab numbers on this container, not field data, and the absolute values are
slower than on Firebase Hosting (no gzip here). The before / after difference is what matters.

**First measurement, and what was changed.** The first version of this work was slower than before on mobile:
- median score 57 against 64;
- LCP 7.1 s against 6.5 s;
- TBT 540 ms against 365 ms;
- 2,382 DOM nodes against 1,837.

The largest element (the first hero photo) was requested late because the page was busy building:
- ten hero photo layers;
- three new sections, each querying the catalogue at start-up.

Two changes fixed it, without removing anything:
1. The hero mounts only the first campaign's photos at load. The other campaigns' photos join when the browser is
   idle (or as soon as the visitor changes campaign). The second photo is lazy, so phones (where its panel is
   hidden) never download it.
2. Featured collections, Winter Layers and Trending render, and query the catalogue, only when the visitor scrolls
   within about 800 px of them. Placeholders keep their height, so nothing visible moves.

**Final measurement** (second round, both builds measured again):

| Metric (median of 3) | Before | After |
| --- | --- | --- |
| Mobile performance score | 64 | 69 |
| Mobile LCP | 7.1 s | 5.1 s |
| Mobile TBT | 339 ms | 349 ms |
| Mobile FCP | 2.7 s | 2.7 s |
| Desktop performance score | 96 | 97 |
| Desktop LCP | 1.30 s | 1.22 s |
| Desktop TBT | 4 ms | 12 ms |
| CLS, mobile and desktop | 0 | 0 |
| DOM nodes at load | 1,837 | 2,125 |

Individual runs vary a lot on this machine (for example, mobile LCP after: 6.3, 5.1 and 4.6 s; before: 7.1, 7.0 and
7.1 s), so treat small differences as noise. The largest element is the first hero photo in every run, before and
after.

**Bundle size (gzip):**

| File | Before | After |
| --- | --- | --- |
| Homepage chunk | 9.2 kB | 11.1 kB |
| Main chunk | 134.5 kB | 135.9 kB |
| CSS | 21.2 kB | 22.6 kB |
| Product card | 2.7 kB | 2.9 kB |
| Hero config | 0.8 kB | 1.1 kB |
| All JS and CSS | 631.2 kB | 636.3 kB |

`index.html` grows by 0.6 kB (uncompressed) for the theme script. No new dependency was added.

## 12. Functional regression results

**Environment.** Everything ran locally:
- Firebase emulators (Auth, Firestore, Functions, Storage), started fresh and seeded with the demo catalogue
  (23 products, 138 variants, 3 coupons);
- the local Razorpay and Shiprocket test servers;
- the Vite dev server.

No real payment credentials were used and no real transactions were made. No backend file, security rule, auth
method, route or data structure was changed by this work.

| Suite | What it covers | Result |
| --- | --- | --- |
| `npm test` | Backend integration tests in the emulators: security rules, orders and server-side pricing, payments, invoices, shipping, admin functions and the Phase 9 extras | 93 of 93 passed (7 files) |
| `npm run e2e:admin` | Admin panel in a browser: products, photos, variants, stock, orders, status changes, shipments, payments, returns and refunds, homepage settings (now checks the five new campaign headlines) | 29 passed |
| `npm run e2e:auth` | Email registration and verification, wrong password, password reset, phone OTP, Google sign-in, protected `/account` and `/admin` | 10 passed |
| `npm run e2e` | Shopping: sold-out sizes, stock limits in the bag, bag kept on sign-in, coupon rejected by the server, server totals, COD order priced from the database, failed payment never marks the order paid, successful payment confirmed by the server | 13 passed |
| `npm run e2e:journey` | The full customer journey on a 390 px screen, from registration to tracking a COD order | 13 passed |
| `npm run e2e:orders` | Order placement and lifecycle (audit journeys A, B and C), payment retries | 23 passed |
| `npm run e2e:shipping` | Shiprocket connection, courier rates, shipment and AWB, label, tracking updates | 6 passed |
| `npm run e2e:extras` | Wishlist, reviews, returns with pickup, notifications, help chat, social links, consent banner, unsubscribe | 12 passed |
| `npm run e2e:defects` | Earlier audit defects: chat button never covers controls, Kids' wording, saved bag loading and retry, image list (now checks the ten campaign photos) | 22 passed, 0 failed |
| `npm run audit:site` | Crawl of every reachable page at 390, 768 and 1280 px: broken links and images, sideways scroll, console errors, automated accessibility checks | 79 public pages and 8 account pages, no issues (see below) |

**The one issue the site audit found, now fixed.** The first audit run flagged one serious accessibility issue. The
hero's campaign indicators were named "Campaign 1: DATES Signature" while they show "01", so their names did not
contain their visible text (WCAG 2.5.3, Label in Name). They are now named "01 DATES Signature" and so on. After the
fix, the full audit was re-run and found no issues.

The admin, shopping and journey suites were run again after the last hero change; all three passed again.

**Checked by hand in the browser** (section 10):
- every campaign's links and live prices;
- that product photos carry no filter in either theme;
- the theme on the sign-in, account and admin pages;
- the keyboard, swipe and reduced-motion behaviour;
- that the Trending rail stays hidden on a store with no sales, and shows products in order of real sales once four
  have sold. This was tested by setting sales counts in the emulator, then resetting it before the suites.

**Not run:** ESLint (the project has no ESLint configuration, and none was added). The TypeScript check
(`tsc --noEmit`) and the production build pass.

## 13. Remaining issues and recommendations

1. **No dedicated campaign photography.** The hero and the Winter Layers banner use product photos (864×1080). A
   campaign shoot (section 4) would make the hero far stronger, especially on large screens.
2. **Trending stays hidden on a new store.** It needs real sales on at least four products. This is deliberate: a
   "Trending" row of products nobody has bought would be invented.
3. **Done: campaign copy and photos are edited in Admin → Settings** (section 14). Campaigns can be edited, hidden
   and restored, but not added, removed or reordered: the homepage has room for five, in a fixed order.
4. **Sizes on product cards are the sizes a piece is made in**, not the sizes currently in stock: per-size stock
   lives in the variants and is shown on the product page. "Only N left" uses the product's total stock against the
   store's low-stock threshold.
5. **Browsers:** tested in Chromium only. Firefox and older Safari have no View Transitions, so the theme changes
   with a colour fade instead of the circular reveal. Test on a real iPhone (Safari) and Android phone using the
   checklist in `docs/TESTING.md`.
6. **Mobile lab performance** is a 69 median score (simulated slow 4G, 4× CPU). It is better than before this work,
   but still under 80. The remaining cost is the client-rendered app (the main chunk and the Firebase SDK must run
   before the hero photo is requested). Pre-rendering the homepage hero, or inlining the first hero photo's URL in
   `index.html` as a preload, would bring the photo forward.
7. **No animation library.** The brief suggested GSAP or Framer Motion "according to the existing stack". Neither is
   installed, so the motion is CSS, the Web Animations API and View Transitions. If a timeline library is wanted
   later, the hero and wordmark keyframes map directly onto GSAP timelines.
8. **The checkpoint tag is local only** (tag pushes are refused in this environment). The commit `a01cfe2` is on
   `main` and can be restored from there.

## 14. Update: campaigns edited in Admin → Settings

The five hero campaigns and the Winter Layers banner can now be changed by the owner, without a developer.

**Where:** Admin → Content, SEO & team (Settings) → **Announcement & homepage**. The campaigns are shown as five
cards (photos, label, headline, products worn). Choosing one opens its editor below the cards; **Save settings**
publishes every change on the page at once.

**What can be changed, per campaign:**

| Field | Notes |
| --- | --- |
| Show on the homepage | Hidden campaigns are left out and the others are renumbered 01, 02 … At least one stays shown. With one shown, the arrows, numbers and auto-play are not shown |
| Label, headline, text | Up to 24, 40 and 120 characters, sized so the longest still fits beside the photos (checked at 390, 1024, 1280 and 1440 px). A headline over 30 characters is set a little smaller |
| Main and second button | Text (up to 22 characters) and link. A link must be a page on this site (`/shop/men`) or an `https://` address |
| Photo 1 and photo 2 | The product worn (names and prices are read live from the catalogue), the photo, which part of it stays in view when cropped, and a description for screen readers. A product's own photos are offered as one-click choices; a photo can also be uploaded or pasted as a URL |

The Winter Layers banner has the same controls: show / hide, label, headline, text, and three photos, each with
its product, link text and link (used when the product is not published).

**Restore original** (per campaign, and for the banner) brings back the built-in version, which lives in
`frontend/src/config/heroSlides.ts` and `frontend/src/config/homeCampaigns.ts`. When everything matches the
built-in versions, nothing is stored.

**How it is stored.** One optional field, `campaigns`, in the existing `settings/site` document, written by the
existing admin-only Settings save. No collection, existing field, sign-in, permission or other rule changed.
When `campaigns` is absent the built-in versions are shown, so a store that never edits them behaves as before.

**Safeguards:**

- Settings refuses to save, naming the campaign and the field, if a shown campaign has no label, headline, button
  text, photo or photo description, if no campaign is shown, or if any link is not `/…` or `https://…`.
- The Firestore rules refuse the same unsafe links (`javascript:`, `//host`, `http://`), more than five campaigns or
  more than three banner photos, even if someone bypasses the admin page. Only admins can write, as before.
- The homepage checks again: an unsafe link or photo address falls back to the built-in one.
- If the photo chosen is not one of the named product's photos, the editor warns that the price shown with it may
  belong to a different garment.
- The Media page lists campaign photos as in use ("Homepage campaigns · Men photo 1"), so they cannot be deleted
  as unused. Replacing a campaign photo keeps the previous file, because it may be a product's own photo; unused
  uploads can be removed on the Media page.

**No flash of the old campaign.** The hero waits for the store settings before showing a campaign, keeping its
space so nothing moves. Returning visitors see the campaigns from their last visit at once (kept in the browser),
and a first visit waits at most 2 seconds before using the built-in versions. A test recorded every frame of a
first visit after the headline was changed: the old headline never appeared.

**On the Spark plan** (backend on your computer), photo uploads need Cloud Storage, which needs Blaze. Use the
product photo buttons, or paste a site path such as `/images/men/men-parka-model.jpg`. Text, links, products,
photos from the catalogue, show / hide and restore all work on Spark. Run `npm run deploy:rules` once after
pulling, so the new link checks are active in your project.

**Problems found while testing, and fixed:**

1. Saving Settings with untouched campaigns would have stored a full copy of them, because the built-in and the
   saved versions list their fields in a different order. The comparison now ignores field order; the e2e test
   checks that **Restore original** followed by **Save settings** removes the stored copy, and that an unchanged
   campaign offers no **Restore original**.
2. At the original limits (48 / 140 characters) a long headline and text pushed the carousel controls below the
   desktop hero. The limits were lowered, long headlines are set smaller, and the desktop hero now has a minimum
   height instead of a fixed one, so text is never cut off.
3. The thumbnail grid in the card list placed photos in the wrong cells (a `<picture>` element's sources became
   grid cells); each thumbnail now has its own box.
4. A product named on both photos was listed twice under "In this look"; it is now listed once. When only photo 2
   names a product, the list is not shown on phones, where photo 2 is hidden.

**Files:** `shared/types.ts` (campaign types, optional `campaigns` field), `frontend/src/lib/campaigns.ts` (new:
merge, checks, loading), `frontend/src/admin/CampaignEditor.tsx` (new), `frontend/src/admin/Settings.tsx`,
`frontend/src/admin/ImageUpload.tsx` (option to keep the previous file), `frontend/src/hero/Hero.tsx`,
`frontend/src/pages/Home.tsx`, `frontend/src/config/heroSlides.ts`, `frontend/src/config/homeCampaigns.ts`,
`frontend/src/index.css`, `backend/firestore.rules`, `backend/functions/src/media.ts`, tests and docs.

**Testing (emulators, fresh seed, Chromium):**

| Check | Result |
| --- | --- |
| `npm test` (backend integration) | 95 / 95, including 2 new: campaign links checked by the rules (admin may save site and `https://` links; `javascript:`, `//host` and `http://` refused in both buttons and the banner links; over 5 campaigns or 3 banner photos refused; customers cannot write), and a campaign photo listed as in use and refused by the media delete |
| `e2e:admin` | 31 checks, including 2 new: edit a campaign's headline, text, link and photo (a `javascript:` link refused first) and hide another, then the homepage shows exactly that, renumbered; **Restore original** and save removes the stored copy |
| `e2e:auth`, `e2e`, `e2e:journey`, `e2e:orders`, `e2e:shipping`, `e2e:extras` | 10, 13, 13, 23, 6, 12 checks: all passed |
| `e2e:defects` | 22 passed, 0 failed |
| `audit:site` | 79 public pages (phone, tablet, desktop) and 8 account pages: no issues |
| Browser checks (scripted, screenshots reviewed) | Editor at 1280 and 390 px in both themes, no sideways scroll; product-photo picker; upload; mismatch warning; one shown campaign (no arrows, numbers or live region); hidden banner absent; longest allowed copy at 390, 1024, 1280 and 1440 px (no overflow, controls in view); default homepage unchanged (1280×760 hero, both themes, no console errors) |
| Lighthouse, homepage, first visit (3 runs each, same session, previous commit vs this one) | Mobile median 62 → 61, LCP 6.26 → 6.35 s, TBT 454 → 455 ms, CLS 0 → 0. Desktop 97 → 97, LCP 1.18 → 1.22 s. The differences are within run-to-run spread. This machine was slower than for section 11, so compare within this row only. Measured against the local emulator, where the settings arrive quickly; on a slow real connection a first visit can wait up to 2 seconds for them |

**Still to check on the real site:** editing a campaign in your own project and viewing it on a phone (checklist
in `docs/TESTING.md`). Campaigns cannot be added, removed or reordered.

## 15. Update: banner-style hero carousel

The hero is now a dark, full-width banner carousel in the style of the reference the owner supplied (a wide
cinematic photo with the text on its dark side, a small line in spaced capitals above one large word, and small
square indicators at the bottom right). Only the layout and style were taken from the reference; every photo,
product and word comes from the DATES campaigns, which are still edited in Admin → Settings (section 14).

**Layout**
- **Desktop (1024 px and up):** the banner sits under the navbar, about 2.5 : 1 (500–760 px tall). The campaign's two
  on-model photos fill the right 60% edge to edge; their left edge fades into a backdrop made from the first photo,
  blurred and darkened, so the banner reads as one picture. The backdrop reuses the first photo's file (same
  `sizes`), so it costs no extra download. The text sits on the dark left side.
- **Text:** the campaign headline is the small line in spaced capitals ("WEAR YOUR FREEDOM."), and the campaign label
  is the large word under it ("MEN", "WOMEN", "KIDS"). The label's size follows its longest word, so a long label
  edited in admin still fits its column. Then the supporting text, the two buttons (a light one and an outlined one),
  and "In this look" with live names and prices. "DATES — Feel Free" with the crest sits bottom left.
- **Tablet:** the two photos side by side; **phone:** the first photo. On both, the photos fade into the dark panel
  where the text starts, so the text never covers a face.
- The banner is dark in both themes, like a photograph. The navbar above it keeps its theme colours.
- **Controls:** bottom right, in a small dark pill: previous, five square indicators (named "01 DATES Signature",
  "02 Men" … for screen readers and voice control), next, and pause / play. The visible "01 / 05" counter and the
  progress line were removed with the old layout.

**Behaviour**
- Changes campaign every **5.5 seconds** (`HERO_SLIDE_MS`), including while the mouse rests on it. The old
  carousel paused on hover; this one keeps going, as asked.
- Still pauses while keyboard focus is inside it (only focus from the keyboard: clicking an indicator does not stop
  it), while the tab is hidden, and after **Pause** (WCAG 2.2.2). With "reduce motion" it starts paused and
  campaigns crossfade.
- Transition: the new campaign wipes in from the side it comes from while its photos settle from a slight zoom; the
  label's words rise one after another.
- Unchanged: ← / → keys, swipe on phones, hidden campaigns inert and hidden from screen readers, a polite
  announcement only while paused, the same height on every campaign, and an empty banner of the final size while the
  store settings load (no flash of the built-in campaigns).
- **Fixed on the way:** pressing ← and → quickly across a change of direction could leave the carousel on the wrong
  campaign (a delayed change overwrote a newer one). This was also in the old hero. The last key pressed now wins.

**Files:** `frontend/src/hero/Hero.tsx`, `frontend/src/index.css` ("Hero campaigns"),
`frontend/src/config/heroSlides.ts` (5.5 s), `frontend/src/admin/CampaignEditor.tsx` (field hints describe where
each text appears), `tests/e2e/e2e-admin.mjs` (reads the new markup, pauses before checking one campaign),
`docs/TESTING.md`.

**Testing (emulators, fresh seed, Chromium):**

| Check | Result |
| --- | --- |
| `npm test` (backend integration) | 95 / 95 |
| `e2e:admin` | 31 checks passed, including the campaign edit shown on the homepage (headline, large label, link, photo) |
| `e2e:auth`, `e2e`, `e2e:journey`, `e2e:orders`, `e2e:shipping`, `e2e:extras` | 10, 13, 13, 23, 6, 12 checks: all passed |
| `e2e:defects` | 22 passed, 0 failed (including the help-chat button never covering the hero controls at 390, 768 and 1280 px) |
| `audit:site` | 79 public pages (phone, tablet, desktop) and 8 account pages: no issues |
| Browser checks (scripted, screenshots reviewed) | All five campaigns at 390, 768 and 1280 px; 360, 1024, 1440 and 1920 px; both themes; the longest copy the editor allows, including one 24-letter word (no overflow, no sideways scroll); no console errors |
| Timing and pausing | The campaign timer fired after 5.50 s on a phone-size page. On a 1280 px desktop page, with the mouse resting on the banner, it kept changing, 5.7–5.8 s apart: in this headless browser the 3D campaign stage under the hero (now partly on screen at load) renders in software and delays the timer; on a machine with a graphics card it renders in a few milliseconds. Keyboard focus inside: no change in 8 s. Paused: no change in 7 s. Reduced motion: starts paused, **Play** starts it |
| Keys, swipe, loading | → ← ← and other fast sequences end on the right campaign; a left swipe on an emulated iPhone moves on; with the settings held back 1.5 s the banner keeps its size (no photos, text hidden, `aria-busy`) and nothing below it moves |
| Lighthouse, homepage, first visit (3 runs each, same session, previous commit vs this one) | Mobile median 63 → 67, LCP 6.32 → 6.06 s, TBT 412 → 303 ms, CLS 0 → 0. Desktop 97 → 97, LCP 1.23 → 1.18 s, TBT 12 → 26 ms (the 3D stage now starts at load on a tall desktop screen), CLS 0 → 0. Compare within this row only |

**Still to check on the real site:** the banner on a real phone and laptop (checklist in `docs/TESTING.md`), and
whether 5.5 seconds feels right; it is one number, `HERO_SLIDE_MS` in `frontend/src/config/heroSlides.ts`.

## 16. Update: one-photo hero, animated navbar logo, new product page

The owner asked for four changes: the product page laid out like a reference video (a fashion store's product page),
one photo per campaign in the hero instead of two, a navbar logo that is visibly animated, and a more professional,
attractive hero. Only layout and style were taken from the reference; every photo, product, price and word on the
DATES site comes from its own catalogue and settings. Nothing was invented: no offer boxes, loyalty points or
"notify me" (the store has no such features), and a discount is shown only when the product really has a sale price.

**Hero: one photo per campaign**
- Tablets and computers: the campaign's first photo fills the right of the banner (about 44% of the screen width tall,
  500–800 px) at almost its own 4:5 shape, so faces and long coats are not cropped. Its left edge melts into a blurred,
  darkened copy of itself behind the text, with a soft vignette. Phones: unchanged layout (the photo on top, fading
  into the dark panel where the text starts).
- The headline line now starts with a short gold rule; "DATES — Feel Free" with the crest moves to the top left.
- **Shop the look:** a dark glass card on the photo (under the buttons on a phone) with the garment's own catalogue
  photo, name and current price, linked to its page. It appears only once the catalogue has answered, so a name is
  never swapped for another.
- **Controls** (bottom left): "01 / 05", one thin line per campaign (the current one fills over the 5.5 s, in step
  with the timer, and resumes where it stopped after Pause), previous / next and pause. The lines keep the names
  "01 DATES Signature", "02 Men" … for screen readers and voice control.
- **Motion:** the photo pulls back slowly from a slight zoom while it is shown (paused with the carousel, so nothing
  moves once Pause is pressed), on top of the existing wipe and the label's rising words. Reduced motion: crossfade
  only, the current line simply full.
- **Admin:** the data is unchanged (each campaign still stores two photos, so nothing saved is lost). The editor
  calls photo 1 the banner photo and photo 2 a spare, shows one photo per campaign tile, and has **Swap photos**.

**Navbar logo**
- The letter assembly still plays once, the first time the homepage is shown in a visit. On top of that the header
  logo (store and checkout) now moves gently on every page: every 8 seconds the crest turns once like a gold coin (a
  front and back face with a thin gold edge, CSS 3D) with a glint across it, then a gold light sweeps across the
  letters. Hover with a mouse: the coin flips (a transition, so leaving mid-turn turns it back smoothly) and the
  letters lift 2 px. Reduced motion (for example Windows' "Animation effects" off): the logo stays still, following
  the site's rule that visitors who ask for less motion get no looping animation; hovering still turns the letters
  bronze. If the logo never moves on a computer, check that setting first.

**Product page**
- **Photos:** desktop, every photo of the chosen colour (and the product video) in a two-column grid; an odd number
  makes the first span both columns; the first carries "New in" or "Best seller" when the product has that flag. The
  mouse magnifier and the full-screen view are kept; the full-screen view now also has previous / next, ← / → and Esc.
  Phones: a swipeable row with dots; tablets: the same row with about one and a half photos showing, so the price and
  **Add to bag** stay near the top.
- **Both columns stick** on a desktop with a measured top, so whichever is shorter stays in view while the other
  scrolls, even when it is taller than the window, and the two end together.
- **Details column:** name (lighter, like the reference) with a share button (the device's share sheet, or the link
  copied); price, and on a sale "MRP" struck through and "(N% OFF)" in green; "Inclusive of all taxes"; the colour
  swatches; "Select size" boxes with "Size guide", sold-out sizes struck through with "Sold out" under them and low
  stock with "N left" (the accessible names are unchanged: "M — sold out", "L — only 2 left"); the availability line,
  quantity, **Add to bag**, wishlist and **Buy now** exactly as before; "Check delivery" restyled with a pin icon and
  **Check** inside the field (same courier check).
- **Key highlights:** a two-column list from the product's own data: colour chosen, category, its specifications
  (material, fit, origin, style code) and the SKU of the chosen size.
- **Wash care:** the product's care lines as tiles, each with a care symbol picked from its words (wash tub, hand
  wash, no bleach, tumble dry, line dry, iron or steam, dry clean, heat, hanger); a line starting "Do not" is crossed
  out. Hidden when a product has no care lines.
- **Product information:** rows with an icon in a square that open with +: description (open), free shipping over the
  threshold set in Admin → Settings, the return window set in Settings (both were hard-coded before), secure
  payments, and a Reviews row (rating and count, or "No reviews yet") that jumps to the reviews below.
- **Accessibility kept:** the size buttons, wishlist, quantity, PIN check, colour swatches and review form keep their
  names and states; the photo dots on phones are 28 px targets; the "New in" / "Best seller" tag sits outside the zoom
  button, so each photo button's visible text matches its name ("Zoom image 1").
- Reviews, the review form, "You may also like", "Recently viewed", the size guide, analytics, SEO data and the
  structured data are unchanged.

**Files:** `frontend/src/hero/Hero.tsx`, `frontend/src/components/Header.tsx` (Logo), `frontend/src/pages/Checkout.tsx`
(live logo), `frontend/src/pages/Product.tsx`, `frontend/src/components/product/CareIcon.tsx` (new),
`frontend/src/components/Icons.tsx` (share, pin, document), `frontend/src/index.css` ("Hero campaigns", "Navbar
wordmark", "Product page"), `frontend/src/admin/CampaignEditor.tsx`, `docs/TESTING.md`.

**Testing (emulators, fresh seed, Chromium):**

| Check | Result |
| --- | --- |
| `npm test` (backend integration) | 95 / 95 |
| `e2e:admin` | 31 checks passed, including a campaign edit shown on the homepage (headline, label, link, photo) |
| `e2e:auth`, `e2e`, `e2e:journey`, `e2e:orders`, `e2e:shipping`, `e2e:extras` | 10, 13, 13, 23, 6, 12 checks: all passed |
| `e2e:defects` | 22 passed, 0 failed |
| `audit:site` | The first run found three problems from this change, all fixed: the logo link's visible text no longer matched its name (the gold sweep's copy of "DATES" was real text; it is now CSS content), the "New in" tag inside the zoom button (moved outside), and a sold-out size's grey text below 4.5 : 1 contrast (darker grey). Re-run: 79 public pages (phone, tablet, desktop) and 8 account pages, no issues. `e2e`, `e2e:journey` and `e2e:defects` re-run after the fix: passed |
| Lighthouse accessibility / best practices | 100 / 100 on the homepage and two product pages (one photo, three photos), phone and desktop, after enlarging the phone photo dots (they were 20 × 24 px). SEO shows 92 locally only because the preview server has no `robots.txt` (the real site serves it from a function); same in the previous version |
| Lighthouse performance, previous commit vs this one, same session | Homepage phone, median of 7 runs: 69 → 67, LCP 6.00 → 6.16 s, TBT 244 → 290 ms, CLS 0 → 0 (individual runs 63–71 vs 57–69, so within run-to-run noise). Homepage desktop, 3 runs: 97 → 97, LCP 1.16 → 1.21 s, CLS 0. Product page phone, 3 runs: 80 → 78, LCP 4.38 → 4.23 s, TBT 148 → 181 ms, CLS 0 → 0. Compare within this row only |
| Browser checks (scripted, screenshots reviewed) | Hero at 390, 768, 1280 and 1440 px in both themes: no sideways scroll, no console errors; after picking a campaign the next change came 5.51 s later; the line fills in step with the timer and Pause holds the photo and the line. Logo frames: the coin turns edge-on with its gold edge, then the light crosses the letters; with reduce motion no logo animation runs. Product page at 390, 768, 1280 and 1440 px: no sideways scroll, no errors; a one-photo product and a three-photo product on sale (₹3,799, MRP ₹4,499, 16% OFF); a sold-out size; the full-screen view (next photo, Esc); both columns sticking and ending together; Add to bag |

**Still to check on the real site:** the coin turn in Safari on an iPhone or Mac (CSS 3D), the phone's own share sheet
from the share button, and the product page and hero on a real phone and laptop (checklist in `docs/TESTING.md`).

## 17. Update: owner feedback on the product page, hero and logo

The owner checked section 16 on their own computer and reported four problems. All four were real.

| Reported | Cause | Fix |
| --- | --- | --- |
| The product page's main photo is too long | With an odd number of photos the first spanned both columns at 4:5, about 950 × 1,180 px on a laptop, much taller than the window | Photos keep their own 4:5 shape in a six-column grid: two side by side, three as one large photo beside two stacked ones, four as two rows of two, a single photo centred and no taller than the window. On a 1536 × 730 laptop: three photos 628 px tall in all, one photo 586 px |
| The product photos are not proper | The large first photo asked the browser for a third-of-the-screen image, so it was enlarged and soft; the tiles were also uneven | Each tile now asks for the right image size (large, small, half, single), so photos are sharp; the grid is even, like the reference (which uses equal portrait tiles, two across). Phones keep the swipe row; tablets show about one and a half photos, a single photo at the same size |
| The hero photo is cut at the top | Four effects each trimmed the top: the drift layer reached 4% above the frame, the pull-back zoomed from the centre (1.10), the pointer depth scaled from the centre and moved up to 10 px, and the frame was slightly wider than the photo (0.86 instead of 0.8). Together about 12%, enough to cut the hair on photos with little room above the head | The frame is exactly 4:5; the pull-back (now 1.08) and the pointer depth grow from the top edge; the photo no longer drifts with the scroll, and the pointer depth moves it only sideways (8 px). Measured at 390, 768, 1280 × 720, 1366 × 768, 1536 × 730 and 1920 × 960: the photo's top edge stays on the frame's top edge, also mid-zoom with the pointer over it |
| The navbar logo animation does not work | Two reasons. (1) With Windows' "Animation effects" off, which asks websites for reduced motion, the site-wide rule stopped every looping animation, so the logo stayed still. (2) With animations on, it moved for only about 2 s in every 8 s, and between sweeps the parked gold light still tinted the D | Every 5 s: the coin turns (1.2 s) with a glint, then the gold light sweeps the letters (1.8 s); between sweeps the light is parked fully off the letters. With reduced motion: no turning or travelling, but the letters warm to gold and back and the coin glows (opacity only), every 5 s. That rule sits in the same CSS layer as the site-wide rule, the only way its `!important` can win there. On the homepage's first visit the cycle starts after the letters assemble |

**Testing (emulators, fresh seed, Chromium):** the hero and product-page measurements above; the logo recorded in real
time (no seeking) with motion on (coin angle and light position change on the 5 s cycle) and with reduced motion
(glow opacity 0 → 0.9 → 0 over 5 s); frame strips of the turn, the sweep and the plain resting logo reviewed; product
pages with one, two and three photos at 390, 768, 1024, 1280 × 720 and 1536 × 730 with no sideways scroll and no
console errors.

## 18. Update: motion when "Animation effects" is off, hero type, menu pictures

The owner's screenshots showed the logo letters evenly gold, the carousel paused and no text movement. That combination
only happens when the computer asks websites for reduced motion (Windows: Settings → Accessibility → Visual effects →
Animation effects off). The site honoured that request by stopping almost all motion, so on the owner's PC the hero did
not play, the text did not move and the logo only glowed.

**Policy change: reduced motion means gentler, not none.** A site-wide CSS rule stops every looping animation and
every transform transition under reduced motion. Elements marked `bm` ("brand motion": the hero copy, its progress line,
the navbar logo) and the `::before`/`::after` of elements marked `bm-fx` are now left out of that rule. Their own rules
give them a gentle version: fades, short drops and rises (10–12 px), light sweeps. They get no zoom, no 3D spin and no
parallax. Homepage sections fade in (no movement) and product cards fade in. The carousel plays in every mode and keeps
its Pause button (WCAG 2.2.2: moving content can be paused).

| Request | Change |
| --- | --- |
| Hero carousel must keep playing | It autoplays every 5.5 s in every motion mode, round and round. It pauses only on Pause, while keyboard focus is inside it, or while the tab is hidden. The progress line fills in both modes |
| Smoother, eased carousel | The incoming campaign cross-fades over the outgoing one (1.1 s, soft ease-in-out) with a gentle 12 % wipe from the side it comes from. The outgoing photo stays opaque underneath until it is covered, so there is never a dark dip. The sideways slide was removed; the slow pull-back zoom stays (with motion only). Reduced motion: a 1.1 s cross-fade |
| Hero text more professional, coming in from up and down | The label is now set in the brand serif (Playfair Display, already loaded): the first words in white, the last word in gold italic on its own line ("DATES / *Signature*", "New / *Arrivals*", "*Men*"). This matches "One brand. *Every generation.*" further down. The headline drops in from above behind a line while its gold rule draws out. The label rises from below word by word, and the gold word catches a light sweep. Then the text, buttons and "Shop the look" card rise in. The label is sized from its longest word's measured width, so admin-edited labels always fit (checked at 390–1920 px) |
| Logo not animated | With motion: the coin turns every 5 s, a glint crosses it and a gold light sweeps the letters. With reduced motion: the sweep and the glint now run too (light, not movement); only the coin's turn is left out |
| Logo should assemble professionally | The new assembly: the coin flips in from its back (1.5 turns), then D-A-T-E-S rise one after another from a line under the word, arriving in gold and cooling to ink; a gold sweep follows. It runs when the homepage opens, including after a refresh, but not when coming back from another page. The old assembly swung D in from the left and A from the right while T, E and S rose; it was replaced by this one. Reduced motion: the coin fades in and the letters rise a short way |
| Menu category pictures not shown properly | The mega menu showed the collection poster cropped to 16:9, cutting the DATES title at the top. The panel was 95 % opaque, so the hero's white text showed through. Now the panel is solid, the poster is shown whole at 3:4, and a second card shows that collection's campaign photo, linked to the garment it shows ("Shop the look · Hooded Windcheater") |
| Homepage more animated | Section titles (promotion, Our story, newsletter, banner) rise from behind a line as they scroll in. Under reduced motion, sections and product cards now fade in instead of appearing instantly |

**Testing (emulators, fresh seed, Chromium, 1536 × 730 unless noted):**
- Hero and logo frames were captured at fixed times in both motion modes and reviewed: the headline drops, the label rises and the gold word shines; the logo assembles, then the sweep runs.
- The carousel changed campaign on its own (01 → 02 after 6.5 s) with reduced motion.
- A campaign change was sampled in real time in both modes: a smooth cross-fade with no dark frame.
- Label fit was checked at 390, 768, 1024, 1280 and 1920 px for all five campaigns: no overflow and no sideways scroll. The width estimate covers real Playfair widths for 11 test words, including all-caps and M/W-heavy words.
- The mega menu was checked at 1536 and 1024 px for Women, Men and Kids: no overflow.
- After scrolling the homepage in both modes, only cards waiting off-screen in horizontal rails are still hidden. There were no console errors.

- The full regression ran on fresh emulators and passed: e2e:admin 31, e2e:auth 10, e2e 13, e2e:journey 13, e2e:orders 23, e2e:shipping 6, e2e:extras 12, e2e:defects 22 / 0 failed. The site audit found no issues on 79 public pages (phone, tablet, desktop) and 8 account pages.
- Lighthouse performance on the homepage, median of 3 runs against the previous commit's build: mobile 72 (previously 71), desktop 97 (previously 98). LCP, CLS and TBT were unchanged within run-to-run noise.
