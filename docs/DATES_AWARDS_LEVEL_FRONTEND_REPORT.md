# DATES: 3D campaign homepage and premium motion (report)

Scope: the homepage brief "Award-winning 3D fashion homepage & premium motion experience", plus the owner's request that the hero film run continuously without stopping. Checkpoint before this work: commit `7a0c626` (also tagged `checkpoint-before-3d-homepage` locally; pushing the tag was refused by the remote, so use the commit id to roll back).

Nothing in this work touches prices, sizes, stock, product or category data, Firebase, sign-in, cart, wishlist, checkout, payment, Shiprocket, the admin panel, or any route or URL. No campaign or product photo was replaced; the 3D scene uses the existing DATES campaign stills and crest.

## 1. Skills

| | |
| --- | --- |
| Discovered | `ui-ux-pro-max` (searchable UX data, with a GSAP domain and a three.js stack), `animate`, `improve-animations`, `animation-vocabulary`, `emil-design-eng`, `design:accessibility-review`, and unrelated skills (documents, spreadsheets, sales and so on). There is no project `.claude/skills` folder, and no dedicated three.js, React Three Fiber or GSAP skill exists. |
| Used | `ui-ux-pro-max` three.js stack: give the canvas `role="img"` and a label; drive a scroll camera with a lag rather than snapping on enter/leave. `animate` / `emil-design-eng`: use the cheapest tool that works; animate transform and opacity only; gate hover effects to mouse users; ship reduced-motion behaviour with the animation; strong ease-out curve (`cubic-bezier(0.23, 1, 0.32, 1)`, already the site's `--ease-luxe`). `design:accessibility-review` checks: keyboard path, labels, no horizontal page scroll. |

## 2. Libraries

| Library | Decision | Why |
| --- | --- | --- |
| `three` 0.187 | **Added**, loaded on demand only | Needed for real lighting, reflections and extruded 3D type. It sits in its own chunk (`scene-*.js`, 590 kB raw / ~150 kB compressed) that is never requested on phones, tablets, with reduced motion or Save-Data. On desktop it is requested after the page has loaded, when the section is within 400 px of the screen. |
| React Three Fiber / Drei | Not added | The scene is small and fixed. R3F would add ~45 kB and a second React renderer for no visible gain; Drei pulls in much more. |
| GSAP / ScrollTrigger | Not added | GSAP was removed earlier because it cost seconds of CPU on phones. Scroll-linked motion uses CSS scroll-driven animations; the 3D camera reads the section's scroll position each frame and eases toward it (the same effect as ScrollTrigger `scrub: 1`). |
| Motion (Framer Motion) | Not added | No springs, gestures or exit animations are needed that CSS and the browser's animation API do not already cover. |
| `opentype.js` | Added as a **dev** dependency | Used once by `frontend/scripts/build-wordmark.mjs` to turn the Playfair Display letters D-A-T-E-S into outlines (`frontend/src/stage/wordmark.json`, 8 kB). Not shipped to the browser. |

## 3. The 3D campaign stage

A new section, "The DATES campaign · One film. Three collections.", directly under the hero film and the ticker (`frontend/src/stage/`).

**On a capable desktop** (mouse, at least 1024 px wide, motion allowed, no Save-Data, at least 4 CPU cores), a three.js scene:

- **Campaign frames:** the Women, Men and Kids stills from the campaign film, cropped to 3:4 portraits around the faces, in thin gold frames, in a shallow arc that turns toward the centre. The photos are drawn unlit and without tone mapping, so they look exactly like the files.
- **3D typography:** the DATES wordmark extruded from Playfair Display Bold (the site's display face) with a bevel, in champagne-gold metal, behind the frames.
- **Animated identity:** the DATES crest as a gold coin with a metal rim, turning slowly and floating.
- **Lighting:** a soft studio environment for reflections, a warm key light that follows the pointer (a sheen moves across the gold), and an emerald rim light from behind (the campaign's two colours).
- **Camera:** follows the mouse a little and dollies in as the section scrolls past. Both are smoothed so the camera trails the input.
- **Intro:** when the section first appears, the letters rise and turn into place one after another, the frames fly in from depth, then the coin appears.
- **Interaction:** hovering a frame brings it forward and dims the others, and a round "View Women / Men / Kids" cursor replaces the pointer. Clicking a frame opens that category (a drag is not treated as a click). The links under the stage highlight the matching frame on hover or keyboard focus.
- **Accessibility:** the canvas is `role="img"` with a description. The three links under it ("Women · Shop Women →" and so on) are real links: the keyboard and screen-reader path.

**Everywhere else**, a CSS version with the same content and links:

- The three frames as cards. On tablets and desktop the side cards turn toward the centre (CSS perspective) and tilt with the mouse. On phones they form a swipeable row (scroll-snap) inside the section; the page itself never scrolls sideways.
- The DATES wordmark in champagne with a slow light sweep (still with reduced motion).

**Fallbacks:** the CSS version is used for phones and tablets, reduced motion, Save-Data, low-core devices, no WebGL, a chunk that fails to load, and a lost GPU context. A failure while running switches to the CSS version on the spot. All were tested (section 6).

**Performance and clean-up:**

- Pixel ratio is capped at 1.75.
- One WebGL context.
- The render loop runs only while the section is on screen and the tab is visible.
- Resizing is handled with a ResizeObserver; the camera pulls back on narrower screens so the three frames always fit.
- Leaving the page disposes every geometry, material, texture and the environment map, then releases the WebGL context and removes the canvas (tested: no canvas remains after navigating away; coming back builds exactly one).

## 4. Hero film: continuous

The owner asked that the homepage film "run continuously without stop". Changes in `frontend/src/hero/Hero.tsx`:

- The page **never pauses the film**. Before, it paused while scrolled off-screen or in a hidden tab.
- If the browser pauses or stalls it (background tab, power saving, a buffering stall), it is restarted as soon as the page is visible. Triggers: the `pause`, `stalled`, `visibilitychange` and `pageshow` events, plus a light 2-second check.
- If a browser stops at the end instead of looping, it jumps back to the start.
- The film is requested 1.5 s after load instead of 2.5 s, so the poster gives way to the film sooner (the poster is still the first paint). A first try at 0.6 s made the film download overlap the poster on desktop (Lighthouse LCP 0.8 s → 1.2 s), so it was set to 1.5 s.
- Still no pause or play button and no video controls; still muted, `playsInline`, looping; still the 540p encode on phones and Save-Data.
- **Reduced motion (changed at the owner's request, 5 Dec 2026):** the film now plays for everyone, including visitors with the system's "reduce motion" setting on (on Windows: Settings → Accessibility → Visual effects → Animation effects off). Before, those visitors saw only the still poster, which is why the owner's computer showed no film. Only decorative extras stop for them (depth drift, scroll drift, headline entrance). Accessibility note: with no pause control, a looping film that also ignores reduced motion does not meet WCAG 2.2.2 (Pause, Stop, Hide); this is a documented owner decision. Also added: the `muted` attribute is set on the element itself (React only sets the property), since some Safari versions check the attribute before allowing autoplay.
- **New depth effect:** with a mouse, the film and the headline drift a few pixels in opposite directions with the pointer, like a camera move. This is a CSS `translate` transition on two layers, with no animation loop. Off for touch and for reduced motion.
- **New scroll cue:** "The campaign" with a moving line, at the bottom right on desktop, linking to the stage.

Framing of the models (desktop and mobile) is unchanged from the previous fix.

## 5. Motion system: what was already in place and is kept

These came from the previous polish (`docs/FRONTEND_ENHANCEMENT_REPORT.md`) and already cover the rest of the brief:

- Hero headline word-by-word mask reveal.
- Staggered card reveals.
- Clip-path editorial image reveal (brand story).
- CSS scroll-driven parallax on the collection bands and promo banner.
- 3D tilt with glare on category tiles (mouse only).
- Product-card hover zoom and "View product" bar.
- Buttons: fill, press, loading spinner, success state, arrow nudge.
- Header, mega-menu, toast, empty-state and page-transition animations.
- Reduced-motion variants throughout.

The 3D stage adds the custom "View" cursor (the only place a custom cursor is used) and the CSS sheen on the wordmark.

## 6. Testing

All results below are from runs in this development container (headless Chromium, software WebGL), not from real phones.

**Functional checks** (Playwright, against the dev server with the seeded emulators):

| Check | Result |
| --- | --- |
| Hero video present, playing, `loop`, `muted`, no `controls`, no buttons in the hero | PASS |
| Still playing after scrolling to the footer for 2.5 s (time advanced 4.8 s → 9.0 s) | PASS |
| Restarts after an outside `pause()` | PASS |
| Wraps to the start at the end of the clip | PASS |
| 1440 px desktop: one 3D canvas, labelled `role="img"` | PASS |
| Keyboard focus reaches the stage links | PASS |
| "View" cursor shows over a frame; clicking the centre frame opens `/shop/men` | PASS |
| Canvas removed after leaving the page; exactly one canvas after coming back | PASS |
| GPU context loss falls back to the CSS stage | PASS |
| Browser without WebGL shows the CSS stage, no errors | PASS |
| 1280 px: 3D. 768 px and 390 px: CSS version. 1440 px with reduced motion: CSS version | PASS |
| No sideways page scroll at 390 / 768 / 1280 / 1440 px (`scrollWidth` = viewport width) | PASS |
| Console errors on the homepage at every width | none (Chromium's software renderer logs "GPU stall due to ReadPixels" warnings while screenshots are taken; these come from the test, not the site) |

**Regression suites** (each in its own emulator run):

| Suite | Result |
| --- | --- |
| `npm test` (server and rules, emulators) | 81 / 81 passed |
| `e2e` (checkout and payment flow) | 13 / 13 passed |
| `e2e:auth` | 10 / 10 passed |
| `e2e:shipping` | 6 / 6 passed |
| `e2e:admin` | 24 / 24 passed |
| `e2e:extras` | 12 / 12 passed |
| `e2e:journey` | 13 / 13 passed |
| `e2e:defects` (bag, wishlist, saved-bag states) | 20 / 20 passed |
| `audit:site` (79 public pages at three widths + 8 account pages: links, images, alt text, sideways scroll, console and network errors, SEO, axe accessibility) | no issues found |
| Typecheck and production build | pass |

Note: the first `npm test` and `e2e` runs failed because the local Razorpay/Shiprocket mock gateways (ports 7071/7072) had been stopped in the test environment (connection refused). With the mocks running, both passed in full. No code was changed between the runs.

## 7. Performance

Lighthouse 12, homepage `/`, production build served by the Firebase Hosting emulator with the seeded catalogue, three runs each, median shown. Mobile = Lighthouse's default mobile profile (simulated slow 4G, 4× CPU slowdown); desktop = `--preset=desktop`. Lab numbers on this container, not field data.

| Homepage `/` | Before (commit `7a0c626`, 3 runs) | After (final build, mobile 5 runs, desktop 3 runs) |
| --- | --- | --- |
| Mobile performance (median, range) | **82** (81–84) | **82** (78–84) |
| Mobile LCP (median) | 4.1 s | 4.2 s |
| Mobile TBT (median) | 110 ms | 100 ms |
| Desktop performance (median, range) | **99** (99–99) | **98** (98–99) |
| Desktop LCP (median) | 0.8 s | 1.1 s |
| CLS, mobile and desktop | 0 | 0 |
| Accessibility / Best practices / SEO | 100 / 100 / 100 | 100 / 100 / 100 |

The largest element is the hero poster in every run, before and after. Mobile is unchanged on the median: phones never download the 3D chunk. The CSS stage adds three lazily loaded campaign images (about 50 kB on phones). Desktop LCP is about 0.3 s later (still well inside "good", under 2.5 s): the stage's images and the earlier film request now share the network with the poster.

Two regressions found while measuring were fixed before the final runs:

- A 0.6 s film delay overlapped the poster (desktop LCP 1.2 s, one mobile set at median 80). The film now loads 1.5 s after the page.
- The CSS wordmark used a Playfair weight that no other element loads (an extra 23 kB font file). It now uses the weight already loaded for headings.

Mobile runs vary a lot in this container (one intermediate set gave 72–81 for a build that differs only in the film delay), which is why the final mobile figure uses five runs.

Bundle: the homepage code grew by about 3 kB compressed (stage component, styles). The 3D chunk (~150 kB compressed) is separate and is never downloaded on phones, tablets, with reduced motion or Save-Data. On desktop it is requested after the page has loaded.

## 8. Files

- New:
  - `frontend/src/stage/CampaignStage.tsx`: section, capability check, CSS version, links, cursor.
  - `frontend/src/stage/scene.ts`: three.js scene and disposal.
  - `frontend/src/stage/wordmark.json`: generated letter outlines.
  - `frontend/scripts/build-wordmark.mjs`: the generator.
- Changed:
  - `frontend/src/hero/Hero.tsx`: continuous playback, depth effect, scroll cue.
  - `frontend/src/index.css`: hero depth, scroll cue, stage wordmark, cursor, card perspective, reduced-motion variants.
  - `frontend/src/pages/Home.tsx`: one new section after the ticker.
  - `frontend/package.json` and lockfile: `three` added; `@types/three` and `opentype.js` added as dev dependencies.
  - Docs: README, ARCHITECTURE, PROJECT_STATUS, TESTING, FRONTEND_ENHANCEMENT_REPORT.

## 9. Limitations and honest notes

- **Testing conditions:**
  - Tested only in headless Chromium with software WebGL. Not yet checked on real GPUs, on Safari or Firefox, or on real phones.
  - On low-end laptops with integrated graphics the scene may run below 60 fps. It stops rendering whenever it is off screen, but there is no automatic quality reduction yet.
- **What the 3D is made of:** no 3D garment or model files (GLB) exist, so the 3D is made from the brand's own material: typography, the crest, lighting and the campaign photographs on planes. No stock or generated 3D models were used.
- **Video:**
  - The hero film still follows the reduced-motion setting (still poster), as described in section 4.
  - Some browsers (for example iOS Low Power Mode) block autoplay until the first tap or scroll. The film then starts on that gesture.
- **Licence:** the wordmark uses Playfair Display outlines (SIL Open Font License 1.1), which permits this use.
- **Status:** none of this makes the store production-ready. The earlier limitations in `docs/FINAL_AUDIT_REPORT.md` still apply.

## 10. Update (5 Dec 2026): owner's collection posters and the film under reduced motion

- **New Men / Women / Kids images.** The owner supplied three 3:4 posters (864 × 1152): "DATES Men's / Women's / Kids' Collection — One brand. Every generation. — Feel Free". They are registered in `frontend/assets-src/sources.json` as `collection-men`, `collection-women` and `collection-kids` (owner-supplied, listed in `docs/IMAGE_LICENSES.md`) and processed by `npm run images:optimise` into AVIF/WebP at 480 and 800 px. The 1200 and 1600 px entries reuse the native 864 px: the pipeline never upscales.
- **Where they now appear** (`frontend/src/config/imageAssets.ts`, slots `categoryMen/Women/Kids` and `campaignMen/Women/Kids`):
  - the Shop by Category tiles;
  - the mega-menu picture;
  - the three collection bands;
  - the campaign stage (3D frames on desktop, cards elsewhere);
  - the admin sign-in side panel.

  They are 3:4 like those slots, so they show uncropped there. The 16:9 mega-menu picture keeps the poster title and the model's face (focus 50 % 20 %) and gained a dark gradient so "Discover …" stays legible on the light stone.
- **Unchanged images:**
  - product photos (catalogue data);
  - the hero poster and film;
  - the brand-story picture;
  - the promo banner.
- **Stage wording now matches the posters:** "The DATES collections · One brand. *Every generation.*"
- **Hero film:** plays for everyone, including with "reduce motion" (see section 4). Checked at 1440 px and 390 px, with and without reduced motion, and at 768 px: the film is playing, its time advances, there are no controls, and there are no errors.
- **Regression after this update:** `e2e` 13/13, `e2e:journey` 13/13, `e2e:defects` 20/20, `e2e:extras` 12/12, and `audit:site` found no issues across 79 public pages at three widths plus 8 account pages (this includes image loading and alt text). The typecheck and production build pass.
