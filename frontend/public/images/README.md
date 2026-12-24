# Site images

All photographs on the storefront are **DATES's own photos**, supplied by the owner from the DATES Google Drive folder. There are no stock photos, illustrations or placeholders. Every file is listed with its source in [`docs/IMAGE_LICENSES.md`](../../../docs/IMAGE_LICENSES.md).

| Folder | Contents |
| --- | --- |
| `men/` | 16 product photos of the men's range: on-model shots and flat-lays (varsity jackets, leather bomber, windcheater, parka, denim sherpa, hoodies, sweatshirt, cable-knit) |
| `women/` | 9 product photos of the women's range: belted and double-breasted coats, varsity jacket, hoodies, knit sweater, puffer |
| `kids/` | 7 product photos of the kids' range: puffer, varsity, denim sherpa, zip hoodie, logo sweatshirt |
| `banners/` | 4 stills from the DATES campaign film (men, women, kids, satin), the collection posters and the old hero poster (kept, no longer shown) |
| `models/` | Empty. Reserved for lookbook or model photos that are not tied to one product |
| `fallback.svg` | Shown only if an image fails to load |

## Files per photo

`npm run images:optimise` (`frontend/scripts/optimise-images.mjs`) reads the originals in `frontend/assets-src/` (listed in `frontend/assets-src/sources.json`) and writes, for each photo:

- `<name>-480.avif`, `-800`, `-1200`, `-1600`: AVIF for browsers that support it
- `<name>-480.webp` … `-1600.webp`: WebP for the others
- `<name>.jpg`: JPEG fallback, 1600 px wide

The site never links these by hand: `ResponsiveImage` (`frontend/src/components/media/ResponsiveImage.tsx`) builds a `<picture>` with the AVIF and WebP sizes from the `.jpg` path, so each phone or screen downloads only the size it needs. Fixed page slots (category tiles, campaign banners, promo photo) are set in `frontend/src/config/imageAssets.ts`; the homepage carousel's built-in photos are set in `frontend/src/config/heroSlides.ts`, and the owner can change them in Admin → Settings.

## Where product photos live

The demo catalogue points at the photos in these folders. Photos added later in **Admin → Products** are uploaded to Firebase Storage and saved on the product in Firestore; they do not go into this folder.

## Homepage carousel

The homepage opens with a carousel of five DATES campaigns. The built-in campaigns below are in `frontend/src/config/heroSlides.ts`; the owner can edit, hide or restore each one in Admin → Settings → Announcement & homepage, and photos uploaded there are stored in Firebase Storage (`content/`), not in this folder. Each campaign is a spread of two on-model photos from these folders (on phones only the first one is shown), and the hero reads each garment's current name and price from the catalogue:

| Campaign | Photo | Product worn |
| --- | --- | --- |
| 01 DATES Signature | `women/women-blush-hoodie-model.jpg` | Blush Crest Hoodie |
| 01 DATES Signature | `men/men-logo-hoodie-model.jpg` | Palm Crest Hoodie |
| 02 Men | `men/men-leather-bomber-model.jpg` | Leather Bomber Jacket |
| 02 Men | `men/men-windcheater-model-2.jpg` | Hooded Windcheater |
| 03 Women | `women/women-db-coat-model.jpg` | Double-Breasted Long Coat |
| 03 Women | `women/women-varsity-model.jpg` | Varsity Bomber |
| 04 Kids | `kids/kids-varsity-model.jpg` | Kids Varsity Jacket |
| 04 Kids | `kids/kids-puffer-model-2.jpg` | Kids Colour-Block Puffer |
| 05 New Arrivals | `women/women-belted-coat-model.jpg` | Belted Wool Coat |
| 05 New Arrivals | `men/men-parka-model.jpg` | Navy Fur-Hood Parka |

These are product photos (864×1080, portrait). Wide campaign photography made for the hero would show the looks even better; the photos it would need are listed in `docs/DATES_HOMEPAGE_EXPERIENCE_REPORT.md` ("Campaign assets").

## Hero video (no longer shown)

The campaign film that the homepage used to open with is kept in `frontend/public/videos/` (`dates-hero.mp4`, 1280×720, and `dates-hero-mobile.mp4`, 960×540, both H.264), with its poster `banners/hero-poster.jpg`. The carousel replaced it; the files stay so the film can be used again.
