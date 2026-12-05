import { useEffect, useState, type CSSProperties } from 'react';
import { FALLBACK_IMAGE, responsiveSources } from '@/config/imageAssets';
import { cx } from '@/lib/util';

export interface ResponsiveImageProps {
  src: string | null | undefined;
  alt: string;
  /** CSS `sizes` hint for the browser, e.g. "(min-width: 1024px) 25vw, 50vw". */
  sizes?: string;
  className?: string;
  style?: CSSProperties;
  /** Intrinsic size, used to reserve space (prevents layout shift). */
  width?: number;
  height?: number;
  /** Above-the-fold images: eager loading and high fetch priority. */
  priority?: boolean;
}

/**
 * Every storefront photo goes through this component.
 * - Optimised local photos (/images/<folder>/<name>.jpg) get AVIF + WebP sources at several widths.
 * - Remote photos (Firebase Storage uploads) are rendered as-is.
 * - Lazy by default, async decoding, and a neutral fallback if the file is missing or fails.
 */
export function ResponsiveImage({ src, alt, sizes = '100vw', className, style, width, height, priority }: ResponsiveImageProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  const url = !src || failed ? FALLBACK_IMAGE : src;
  const sources = failed ? null : responsiveSources(src);
  const img = (
    <img
      src={url}
      alt={alt}
      width={width}
      height={height}
      sizes={sources ? sizes : undefined}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      onError={() => { if (!failed) setFailed(true); }}
      className={cx(className, (failed || !src) && 'object-contain p-[12%] bg-bone')}
      style={style}
    />
  );
  if (!sources) return img;
  return (
    <picture className="contents">
      <source type="image/avif" srcSet={sources.avif} sizes={sizes} />
      <source type="image/webp" srcSet={sources.webp} sizes={sizes} />
      {img}
    </picture>
  );
}
