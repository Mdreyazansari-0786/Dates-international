# Site images

All photographs on the storefront are **DATES's own photos**, supplied by the owner from the DATES Google Drive folder. There are no stock photos, illustrations or placeholders. Every file is listed with its source in [`docs/IMAGE_LICENSES.md`](../../../docs/IMAGE_LICENSES.md).

| Folder | Contents |
| --- | --- |
| `men/` | 16 product photos of the men's range: on-model shots and flat-lays (varsity jackets, leather bomber, windcheater, parka, denim sherpa, hoodies, sweatshirt, cable-knit) |
| `women/` | 9 product photos of the women's range: belted and double-breasted coats, varsity jacket, hoodies, knit sweater, puffer |
| `kids/` | 7 product photos of the kids' range: puffer, varsity, denim sherpa, zip hoodie, logo sweatshirt |
| `banners/` | 4 stills from the DATES campaign film (men, women, kids, emerald satin) and the hero video poster |
| `models/` | Empty. Reserved for lookbook or model photos that are not tied to one product |
| `fallback.svg` | Shown only if an image fails to load |

## Files per photo

`npm run images:optimise` (`frontend/scripts/optimise-images.mjs`) reads the originals in `frontend/assets-src/` (listed in `frontend/assets-src/sources.json`) and writes, for each photo:

- `<name>-480.avif`, `-800`, `-1200`, `-1600`: AVIF for browsers that support it
- `<name>-480.webp` … `-1600.webp`: WebP for the others
- `<name>.jpg`: JPEG fallback, 1600 px wide

The site never links these by hand: `ResponsiveImage` (`frontend/src/components/media/ResponsiveImage.tsx`) builds a `<picture>` with the AVIF and WebP sizes from the `.jpg` path, so each phone or screen downloads only the size it needs. Fixed page slots (hero poster, category tiles, campaign banners) are set in `frontend/src/config/imageAssets.ts`.

## Where product photos live

The demo catalogue points at the photos in these folders. Photos added later in **Admin → Products** are uploaded to Firebase Storage and saved on the product in Firestore; they do not go into this folder.

## Hero video

The homepage film is not in this folder: see `frontend/public/videos/` (`dates-hero.mp4`, 1280×720, and `dates-hero-mobile.mp4`, 960×540, both H.264). Its poster is `banners/hero-poster.jpg`.
