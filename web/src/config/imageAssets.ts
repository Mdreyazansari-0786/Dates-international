// Central configuration for every static image on the storefront.
//
// Optimised photos live in /images/{models,men,women,kids,banners}/ and are produced by
// `npm run images:optimise` (scripts/optimise-images.mjs) from originals in assets-src/.
// For each photo the script writes:
//   <name>.jpg              fallback, 1600 px wide
//   <name>-<w>.avif / .webp  for every width in IMAGE_WIDTHS
// Source and licence of every photo: docs/IMAGE_LICENSES.md (generated from assets-src/sources.json).
//
// Product photos are NOT listed here: they are stored per product in Firestore (`products/{id}.images`)
// and uploaded through Admin → Products, so the catalogue never depends on this file.

export const IMAGE_FOLDERS = ['models', 'men', 'women', 'kids', 'banners'] as const;
export type ImageFolder = (typeof IMAGE_FOLDERS)[number];

/** Widths generated for every optimised photo (must match scripts/optimise-images.mjs). */
export const IMAGE_WIDTHS = [480, 800, 1200, 1600] as const;

export interface ImageAsset {
  src: string;
  alt: string;
  /** Intrinsic aspect ratio, used to reserve space and avoid layout shift. */
  width: number;
  height: number;
  /**
   * true while the slot still shows a development illustration instead of a licensed photo.
   * Tracked in docs/PROJECT_STATUS.md; every placeholder must be replaced before launch.
   */
  placeholder?: boolean;
}

const OPTIMISED = new RegExp(`^/images/(${IMAGE_FOLDERS.join('|')})/([a-z0-9-]+)\\.jpg$`);

/** For an optimised local photo, returns its AVIF and WebP srcsets; otherwise null. */
export function responsiveSources(src: string | undefined | null): { avif: string; webp: string } | null {
  if (!src) return null;
  const m = OPTIMISED.exec(src);
  if (!m) return null;
  const base = src.slice(0, -'.jpg'.length);
  const set = (ext: string) => IMAGE_WIDTHS.map((w) => `${base}-${w}.${ext} ${w}w`).join(', ');
  return { avif: set('avif'), webp: set('webp') };
}

/** Shown when an image fails to load. */
export const FALLBACK_IMAGE = '/images/fallback.svg';

const portrait = { width: 1200, height: 1500 };
const landscape = { width: 1600, height: 900 };

// Site imagery slots. Each still points at a development illustration (placeholder: true)
// until licensed photography is supplied; then point `src` at /images/<folder>/<name>.jpg.
export const SITE_IMAGES = {
  heroPoster: { src: '/images/editorial/category-women.webp', alt: 'DATES campaign', ...portrait, placeholder: true },
  categoryMen: { src: '/images/editorial/category-men.webp', alt: "DATES men's collection", ...portrait, placeholder: true },
  categoryWomen: { src: '/images/editorial/category-women.webp', alt: "DATES women's collection", ...portrait, placeholder: true },
  categoryKids: { src: '/images/editorial/category-kids.webp', alt: "DATES kids' collection", ...portrait, placeholder: true },
  newArrivals: { src: '/images/editorial/new-arrivals.webp', alt: 'New arrivals at DATES', ...landscape, placeholder: true },
  brandStory: { src: '/images/editorial/brand-story.webp', alt: 'The DATES studio in Ludhiana', ...portrait, placeholder: true },
  promoBanner: { src: '/images/editorial/promo-banner.webp', alt: 'DATES seasonal campaign', ...landscape, placeholder: true },
  seasonalBanner: { src: '/images/editorial/seasonal-banner.webp', alt: 'DATES seasonal edit', ...portrait, placeholder: true },
  login: { src: '/images/editorial/category-women.webp', alt: '', ...portrait, placeholder: true },
} satisfies Record<string, ImageAsset>;

export type SiteImageKey = keyof typeof SITE_IMAGES;

export const categoryImage = (gender: string): ImageAsset =>
  gender === 'men' ? SITE_IMAGES.categoryMen : gender === 'kids' ? SITE_IMAGES.categoryKids : SITE_IMAGES.categoryWomen;
