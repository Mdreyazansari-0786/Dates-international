# Frontend enhancement report: motion and UI polish

Date: 2026-12-05. Scope: visual styling, animation, transitions and interaction feedback only. The existing layout, site structure, navigation, product catalogue, Firebase backend, cart, checkout, payment and shipping logic, and admin functions are unchanged. No click handler or business rule was changed, and no product photograph was replaced.

## 1. Problems reported, and what caused them

| Reported | Cause found | Fix |
| --- | --- | --- |
| Homepage: the left-hand images in the Men's / Women's / Kids' collection bands were badly aligned (heads cut off, a child cut out, blurry) | These images are 1280×720 stills from the campaign film (16:9). On desktop the box stretched to the full height of the 6-product grid (about 390×760 px at 1280 wide, a tall 1:2 strip), so `object-fit: cover` kept only a narrow centre slice of each frame and enlarged it. The `sizes` hint described the box *width* (33vw), so the browser downloaded the 480 px file and stretched it about 1.6× — hence the blur. A 14 % parallax layer cropped the top further. | Desktop box is now a 3:4 portrait that stays in view while the products scroll past (`lg:sticky`). Each still has a focal point measured on the frame (`imageAssets.ts`: men 56 % 10 %, women 52 % 15 %, kids 46 % 30 %). `sizes` now describes the width of the *cropped frame*, so a 1200–1600 px file is used. Parallax reduced from 14 % to 6 %. The same focal point is used for the brand-story image. |
| Footer did not look attractive | Plain layout; the black chat button sat on the black footer, almost invisible, over the payment text | Footer restyled (section 3.7). The chat button now has a champagne ring, so it shows on dark backgrounds, and the footer's bottom row keeps clear of it. |
| Hero: pause button visible; video should play continuously | The pause button was added earlier for WCAG 2.2.2 | Removed, at the owner's request. See section 2 and the accessibility note. |

## 2. Hero video

| Requirement | Result |
| --- | --- |
| Autoplay, muted, loop, playsInline | `autoPlay muted loop playsInline`, plus `disablePictureInPicture` and `disableRemotePlayback` |
| No pause button, no play/pause overlay, no controls | Removed; no `controls` attribute. Checked: 0 buttons inside the hero |
| Plays continuously | It pauses only while it cannot be seen (scrolled off-screen or tab hidden) and resumes by itself. This saves battery and data and is invisible to the visitor. Checked: after 11 s (the film is 10 s) it had looped and was still playing, on desktop and on a phone |
| Autoplay blocked (e.g. iOS Low Power Mode) | The poster stays as a graceful fallback; the film starts on the first tap, scroll or key press. No button is shown |
| Reduced motion | The film is never requested; the static poster is shown. Checked: no `<video>` element is rendered |
| Smooth loading | The poster (responsive AVIF/WebP, preloaded) is painted first; the film is requested on the first interaction or 2.5 s after load, and crossfades in (700 ms) only once it is actually playing |
| Desktop and mobile versions | Existing 720p (desktop) and 540p (phones and Save-Data) encodes are kept |
| Alignment | Measured on the film's frames every 0.5 s: in every shot the models stand between 42 % and 56 % of the frame width, with heads near the top. So: centred horizontally (phones crop the sides), and `object-position: 50% 10%` keeps heads in frame on screens wider than 16:9. On desktop (≥1024 px) the film is drawn 14 % wider than the section and anchored left. That moves the models from the centre to about 60 % across, beside the headline rather than behind it, and trims only plain studio background from the right edge. Aspect ratio is preserved: `object-fit: cover`, never stretched |
| Hero height and layout | Unchanged |

**Accessibility note (please read).** WCAG 2.2 success criterion 2.2.2 (Pause, Stop, Hide) asks that moving content which starts automatically and lasts more than 5 seconds can be paused. Removing the pause button was the owner's explicit decision. Visitors who turn on "reduce motion" in their device settings get the still poster instead, and the film is muted and decorative (`aria-hidden`). To restore full 2.2.2 conformance later, re-add a small pause control: the previous version is in git history (`web/src/hero/Hero.tsx`, before this change).

## 3. Components enhanced

### 3.1 Animation system (CSS only)
GSAP and Framer Motion are not installed (GSAP was removed earlier for phone speed), so no dependency was added. All motion is CSS transitions, CSS keyframes or the Web Animations API, using transform and opacity. The only exception is the fill animation on outline buttons, which uses `background-size`. One curve throughout: `--ease-luxe` = `cubic-bezier(0.23, 1, 0.32, 1)`.

| Motion | Where | Timing |
| --- | --- | --- |
| Page entrance | Every page change: the new page fades up 10 px (Web Animations API; nothing is re-mounted, so no state is lost). Not on first load, where the hero has its own entrance | 380 ms |
| Header entrance | Fades down 8 px on load | 500 ms |
| Hero | Headline word by word, then eyebrow, copy and buttons (unchanged) | 0.8–1.1 s |
| Section reveals | Headings, category tiles and story blocks fade up as they scroll into view, staggered (existing `Reveal`) | 900 ms, 60 ms stagger |
| Product cards | Every product card (homepage rails, collection bands, shop grids, search) fades up when it enters the viewport. Cards that arrive together are staggered. One shared IntersectionObserver for the page (`lib/inView.ts`) | 600 ms, 70 ms stagger |
| Parallax | Collection bands (6 %) and the promo banner (CSS scroll-driven, no scroll listeners) | linked to scroll |
| Image hover | Product photos zoom 4 % and crossfade to the second photo; category tiles and the mega-menu image zoom 4 % | 900–1200 ms |
| Loading | Branded loader: DATES crest inside a thin champagne ring that turns | 1.1 s per turn |
| Notifications | Toasts rise in, show a tone icon (the tick draws itself for success) and fade out before they are removed | 320 ms in, 200 ms out |

### 3.2 Buttons (`index.css`)
Same class names, so no markup or handler changed. All variants share one base.
- **Primary (`btn-dark`)**: ink fill. On hover it lifts 1 px, with a champagne hairline and a soft shadow.
- **Secondary (`btn-outline`)**: hairline border. On hover it fills with ink from the bottom edge.
- **Light (`btn-light`)**: paper fill. On hover it lifts to bone.
- **On imagery (`btn-ghost-light`)**: white hairline. On hover it fills with white from the bottom.
- **States on every variant**:
  - Hover is mouse/trackpad only. On touch, the fill shows while the button is pressed.
  - Pressed: scales to 0.97.
  - Keyboard focus: champagne ring.
  - Disabled: 40 % and inert.
  - Loading (`aria-busy="true"`): a spinner appears beside the existing "…ing" text. Applied to sign-in, register, OTP, reset, Google, Apply coupon, Place order / Pay, PIN check, review, contact, chat-support, profile, cancel, return and retry-payment buttons.
  - Success (`data-state="success"`): emerald with a tick.
- **Add to bag**: after a successful add the button turns emerald and a tick draws itself for 1.6 s. Its label and behaviour are unchanged; the existing toast and the bag drawer still appear.

### 3.3 Product cards (`ProductCard.tsx`)
- Fade-up entrance as cards enter the viewport.
- Slower, smoother photo zoom and second-photo crossfade.
- A "View product" bar slides up over the photo on hover (mouse/trackpad only). It is part of the photo link, so there is still one link per product.
- Wishlist heart: soft shadow, slight grow on hover, and a short pop in sale red when saved. The product page heart does the same.
- The product name gets an underline that draws in on hover.
- Prices, sale presentation, badges, images and data are unchanged.

### 3.4 Homepage sections
- **New Arrivals, Featured and Best Sellers rails**: staggered card entrance.
- **Shop by Category**: the existing reveal and tilt are kept. Sub-category chips now fill with ink on hover.
- **Men's, Women's and Kids' collections**: the image fix from section 1, then a staggered card entrance.
- **Promotional banner**: parallax is kept.
- **Brand story**: the clip-path reveal is kept, and the image now uses the focal point.
- **No layout shift**: content stays visible if animations fail, because hidden-until-revealed states only apply when script has marked the page `motion-ok`.

### 3.5 Header and navigation (`Header.tsx`)
- **Load**: entrance animation.
- **Desktop nav**: links get an underline that draws from the left on hover, and stays under the current section. This replaces the 60 % opacity hover.
- **Mega menu**: opens with a short fade-down and a soft shadow.
- **Search**: the overlay fades in, and its suggestion chips fill on hover.
- **Mobile menu**: the drawer slide is kept (existing), and sub-category lists fade down when opened.
- **Bag count and wishlist dot**: pop when they change.
- **Icon buttons**: press feedback.
- **Structure**: unchanged.

### 3.6 Admin sign-in (`admin/AdminSignIn.tsx`, `AdminApp.tsx`, `Login.tsx`)
- **Where it shows**: any `/admin…` address while signed out now shows a dedicated sign-in page. The admin panel sits outside the shop layout, so this page is full-screen. Links to `/login?next=/admin…` go straight to it. After sign-in you stay on the admin page you asked for.
- **Desktop**: two columns.
  - Left: the DATES campaign still (emerald suit) with an emerald and black gradient, the DATES logo, "Brand management portal", "The DATES studio." and a champagne rule.
  - Right: an ivory background with a soft champagne glow, and a white sign-in card.
- **Phone**: one column with the logo centred above a compact card.
- **Form**:
  - Email and password fields with a champagne focus ring.
  - Show/hide password button (`aria-pressed`).
  - "Forgot password?" opens an inline reset form. It gives the same answer whether or not the account exists, so it doesn't reveal who has an account.
  - The Sign in button has a loading spinner.
  - Errors show in an alert box with a red edge.
  - Links: "Back to store" and a "Secure connection" note.
- **Entrance**: the card and text rise in, and the image settles from a slight zoom.
- **Security unchanged**:
  - It is the same Firebase email/password sign-in.
  - After sign-in, `AdminApp` still checks the admin claim and the `adminUsers` record.
  - Firestore rules and Cloud Functions still enforce every admin action.
  - A non-admin account still gets "No admin access". That screen was restyled and gained a "Use another account" (sign out) button.
- **Remember me**: not added. Firebase already keeps the session on the device until sign-out, and the existing login has no such option.

### 3.7 Footer and small interactions
- **Footer (`Footer.tsx`)**:
  - Same links and contact details, with a champagne hairline and a soft emerald glow.
  - A "Feel free." brand line in Playfair italic.
  - Column headings with a small champagne diamond, and links with a draw-in underline.
  - Social icons (when set in Admin) sit in round outlined buttons that lift and turn champagne on hover.
  - Payment methods as outlined chips, and a new **Back to top** button.
  - The bottom row leaves room on the right (desktop) and below (phone) for the floating chat button.
- **Chat**: the launcher has a champagne ring and soft shadow, and the panel grows out of the launcher's corner.
- **Newsletter**: on focus the underline turns champagne and a second line draws across, and the Subscribe hover is underlined.
- **Toasts**: entrance and exit animation, tone icon, champagne edge.
- **Empty bag (page and drawer) and empty wishlist**: the bag or heart icon sits in a champagne ring, and the title, text and buttons rise in one after another (`EmptyState.tsx`). The wording is unchanged.

### 3.8 Reduced motion
- The film is not loaded.
- Entrances become short fades with no movement.
- Card reveal and parallax are off, and the heart and badge pops are off.
- Button fills switch instantly.
- The global rule in `index.css` strips transform transitions.
- Content is never left hidden.

## 4. Files

New:
- `web/src/admin/AdminSignIn.tsx`
- `web/src/components/EmptyState.tsx`
- `web/src/lib/inView.ts`
- `docs/FRONTEND_ENHANCEMENT_REPORT.md`

Modified:
- `web/src/index.css`
- `web/src/hero/Hero.tsx`
- `web/src/pages/Home.tsx`
- `web/src/config/imageAssets.ts`
- `web/src/components/ProductCard.tsx`
- `web/src/components/Header.tsx`
- `web/src/components/Footer.tsx`
- `web/src/components/Layout.tsx`
- `web/src/components/ChatWidget.tsx`
- `web/src/components/Newsletter.tsx`
- `web/src/components/CartDrawer.tsx`
- `web/src/context/Toast.tsx`
- `web/src/admin/AdminApp.tsx`
- `web/src/pages/Login.tsx`
- `web/src/pages/Product.tsx`
- `web/src/pages/Cart.tsx`
- `web/src/pages/Checkout.tsx`: `aria-busy` only
- `web/src/pages/account/Wishlist.tsx`
- `web/src/pages/account/OrderDetail.tsx`: `aria-busy` only
- `web/src/pages/account/Profile.tsx`: `aria-busy` only
- `web/src/pages/help/Help.tsx`: `aria-busy` only
- Docs: `README.md`, `docs/ARCHITECTURE.md`, `docs/PROJECT_STATUS.md` and `docs/TESTING.md`, for the hero film's new behaviour

No backend, Firestore rules, Cloud Functions, cart, checkout, payment or shipping logic was modified.
