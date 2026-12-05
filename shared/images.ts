// Image sizes shared by the storefront (<ResponsiveImage>) and the server-rendered product page (backend/functions/src/seo.ts),
// so both ask the browser for exactly the same files.

export const IMAGE_FOLDERS = ['models', 'men', 'women', 'kids', 'banners'] as const;
export type ImageFolder = (typeof IMAGE_FOLDERS)[number];

/** Widths generated for every optimised photo (must match frontend/scripts/optimise-images.mjs). */
export const IMAGE_WIDTHS = [480, 800, 1200, 1600] as const;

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
