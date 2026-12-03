# Site images

| Folder | Contents | Status |
| --- | --- | --- |
| `models/` `men/` `women/` `kids/` `banners/` | Licensed photos, optimised by `npm run images:optimise` from `assets-src/` (AVIF + WebP at 480–1600 px + JPEG fallback) | Waiting for photos |
| `products/` `editorial/` | **Development illustrations** from `npm run images` (old script). Not photography. | To be deleted once licensed photos replace them |
| `fallback.svg` | Shown when an image fails to load | |

Where every image comes from, and under which licence: `docs/IMAGE_LICENSES.md`. Static image slots are configured in
`web/src/config/imageAssets.ts`. Product photos live in Firestore/Storage and are managed in Admin → Products.
