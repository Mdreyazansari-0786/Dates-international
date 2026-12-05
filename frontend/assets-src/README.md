# Original photography (not served)

Put licensed **original** photos here, one folder per section:

| Folder | Use |
| --- | --- |
| `models/` | Campaign and lookbook photos |
| `men/`, `women/`, `kids/` | Catalogue photos per section |
| `banners/` | Hero poster, category, promo and brand-story banners |

Then list each photo in `sources.json` and run `npm run images:optimise`. The script crops to the chosen
aspect, writes AVIF + WebP at 480/800/1200/1600 px plus a JPEG fallback into `frontend/public/images/<folder>/`,
and regenerates `docs/IMAGE_LICENSES.md`.

## `sources.json` entry

```json
{
  "id": "men-hoodie-charcoal-1",
  "folder": "men",
  "file": "men-hoodie-charcoal-1.jpg",
  "aspect": "4:5",
  "focus": "attention",
  "alt": "Man wearing a charcoal hoodie, studio",
  "usage": "Sample product: Loopback Hoodie",
  "source": {
    "site": "Pexels",
    "pageUrl": "https://www.pexels.com/photo/...",
    "author": "Photographer name",
    "licence": "Pexels License",
    "licenceUrl": "https://www.pexels.com/license/"
  }
}
```

- `aspect`: `4:5` products, `3:4`/`2:3` portraits, `16:9`/`21:9` banners, `1:1` squares.
- `focus`: `attention` (smart crop), `centre`, `north`, `south`, …
- `downloadUrl` (optional) instead of `file`: the script downloads the original once.
- Brand-owned DATES photos: use `"site": "DATES"`, `"licence": "Owned by DATES"`.

Only add photos you are licensed to use. Stock photos are **sample content**: the models are real, but the garments
are not DATES products, so they must stay labelled as samples and be replaced before launch.
