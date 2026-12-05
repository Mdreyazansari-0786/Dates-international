import { cx } from '@/lib/util';

/**
 * The DATES mark shown over product photos (decision D5): a non-destructive overlay, so uploaded
 * originals stay clean while every product image on the site still carries the brand.
 */
export function BrandMark({ className }: { src?: string | null; className?: string }) {
  return (
    <img
      src="/brand/dates-badge-64.png"
      srcSet="/brand/dates-badge-128.webp 2x"
      alt=""
      aria-hidden
      width={32}
      height={32}
      className={cx('pointer-events-none absolute bottom-3 left-3 h-8 w-8 opacity-90 drop-shadow md:h-9 md:w-9', className)}
    />
  );
}
