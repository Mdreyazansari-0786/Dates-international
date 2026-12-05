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

export { IMAGE_FOLDERS, IMAGE_WIDTHS, responsiveSources, type ImageFolder } from '@shared/images';

export interface ImageAsset {
  src: string;
  alt: string;
  /** Intrinsic aspect ratio, used to reserve space and avoid layout shift. */
  width: number;
  height: number;
  /** Focal point for object-fit: cover crops (CSS object-position), so faces stay in frame. */
  position?: string;
}

/** Shown when an image fails to load. */
export const FALLBACK_IMAGE = '/images/fallback.svg';

const portrait = { width: 864, height: 1080 };
const landscape = { width: 1280, height: 720 };

// Site imagery slots: DATES product photography and stills from the DATES campaign video.
// Focal points for the campaign stills were measured on the frames themselves (faces at these x/y percentages).
export const SITE_IMAGES = {
  heroPoster: { src: '/images/banners/hero-poster.jpg', alt: 'Emerald and champagne satin, DATES campaign', ...landscape },
  categoryMen: { src: '/images/men/men-windcheater-model-2.jpg', alt: 'Man wearing the DATES hooded windcheater by the river', ...portrait, position: '50% 8%' },
  categoryWomen: { src: '/images/women/women-db-coat-model.jpg', alt: 'Woman wearing the DATES double-breasted coat in the city', ...portrait, position: '50% 8%' },
  categoryKids: { src: '/images/kids/kids-varsity-model.jpg', alt: 'Girl wearing the DATES kids varsity jacket', ...portrait, position: '50% 8%' },
  campaignWomen: { src: '/images/banners/campaign-women.jpg', alt: 'Model in an emerald DATES suit', ...landscape, position: '52% 15%' },
  campaignMen: { src: '/images/banners/campaign-men.jpg', alt: 'Model in a DATES hoodie and emerald blazer', ...landscape, position: '56% 10%' },
  campaignKids: { src: '/images/banners/campaign-kids.jpg', alt: 'Children in DATES jackets in the studio', ...landscape, position: '46% 30%' },
  brandStory: { src: '/images/banners/campaign-kids.jpg', alt: 'Children in DATES jackets walking through the studio', ...landscape, position: '46% 30%' },
  promoBanner: { src: '/images/banners/campaign-satin.jpg', alt: 'Emerald satin, DATES campaign', width: 1280, height: 549 },
  seasonalBanner: { src: '/images/women/women-belted-coat-model.jpg', alt: 'Woman wearing the DATES belted wool coat', ...portrait },
  login: { src: '/images/women/women-blush-hoodie-model.jpg', alt: '', ...portrait },
} satisfies Record<string, ImageAsset>;

/** The DATES campaign video (owner-supplied), encoded by ffmpeg: no audio, fast-start H.264. */
export const HERO_VIDEO = {
  desktop: '/videos/dates-hero.mp4',
  mobile: '/videos/dates-hero-mobile.mp4',
  poster: SITE_IMAGES.heroPoster.src,
};

export type SiteImageKey = keyof typeof SITE_IMAGES;

export const categoryImage = (gender: string): ImageAsset =>
  gender === 'men' ? SITE_IMAGES.categoryMen : gender === 'kids' ? SITE_IMAGES.categoryKids : SITE_IMAGES.categoryWomen;
