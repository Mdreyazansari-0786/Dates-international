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

The site never links these by hand: `ResponsiveImage` (`frontend/src/components/media/ResponsiveImage.tsx`) builds a `<picture>` with the AVIF and WebP sizes from the `.jpg` path, so each phone or screen downloads only the size it needs. Fixed page slots (category tiles, campaign banners, promo photo) are set in `frontend/src/config/imageAssets.ts`; the homepage carousel's five photos are set in `frontend/src/config/heroSlides.ts`.

## Where product photos live

The demo catalogue points at the photos in these folders. Photos added later in **Admin → Products** are uploaded to Firebase Storage and saved on the product in Firestore; they do not go into this folder.

## Homepage carousel

The homepage opens with a five-slide carousel (Signature, Men's, Women's, Kids, New Arrivals). Each slide shows one of the on-model photos in these folders, and the slide names the DATES product the model wears:

| Slide | Photo | Product worn |
| --- | --- | --- |
| Signature | `women/women-blush-hoodie-model.jpg` | Blush Crest Hoodie |
| Men's | `men/men-leather-bomber-model.jpg` | Leather Bomber Jacket |
| Women's | `women/women-db-coat-model.jpg` | Double-Breasted Long Coat |
| Kids | `kids/kids-varsity-model.jpg` | Kids Varsity Jacket |
| New Arrivals | `women/women-varsity-model.jpg` | Varsity Bomber |

## Hero video (no longer shown)

The campaign film that the homepage used to open with is kept in `frontend/public/videos/` (`dates-hero.mp4`, 1280×720, and `dates-hero-mobile.mp4`, 960×540, both H.264), with its poster `banners/hero-poster.jpg`. The carousel replaced it; the files stay so the film can be used again.
