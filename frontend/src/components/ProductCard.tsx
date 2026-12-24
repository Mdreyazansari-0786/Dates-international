import { useState } from 'react';
import { Link } from 'react-router';
import type { Product } from '@shared';
import { discountPercent } from '@shared';
import { Price } from './Price';
import { IconHeart } from './Icons';
import { useWishlist } from '@/context/Wishlist';
import { useToast } from '@/context/Toast';
import { cx } from '@/lib/util';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { BrandMark } from '@/components/media/BrandMark';
import { Tilt } from '@/components/motion/Tilt';
import { useInView } from '@/lib/inView';
import { useSite } from '@/context/Settings';

export function ProductCard({ p, priority, className }: { p: Product; priority?: boolean; className?: string }) {
  const wl = useWishlist();
  const toast = useToast();
  const [colour, setColour] = useState(p.colours[0]?.name);
  const imgs = p.images.filter((i) => i.colour === colour);
  const front = imgs[0] ?? p.images[0];
  const back = imgs[1];
  const off = discountPercent(p);
  const soldOut = p.totalStock <= 0;
  const saved = wl.has(p.id);
  const ref = useInView<HTMLElement>();
  const { settings } = useSite();
  // From the product document: the sizes it is made in and its total stock across variants (kept by the backend).
  const sizes = p.sizes.length > 3 ? `${p.sizes[0]} – ${p.sizes[p.sizes.length - 1]}` : p.sizes.join(' · ');
  const fewLeft = !soldOut && p.totalStock <= settings.lowStockThreshold;

  return (
    <article ref={ref} className={cx('card-in group relative', className)}>
      {/* The photo repeats the name link below; it is hidden from screen readers and the tab order so each product is one link. */}
      <Link to={`/product/${p.slug}`} className="block" aria-hidden="true" tabIndex={-1}>
        <Tilt max={4}>
        <div className="relative aspect-[4/5] overflow-hidden bg-cream ring-1 ring-inset ring-black/[0.04] transition-shadow duration-500 ease-luxe group-hover:shadow-[0_28px_50px_-32px_rgb(var(--shade-rgb)/0.55)]">
          <ResponsiveImage
            src={front?.url} alt={front?.alt ?? p.name} width={1200} height={1500} priority={priority}
            sizes="(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 50vw"
            className={cx('absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-[900ms] ease-luxe', back && 'group-hover:opacity-0', 'group-hover:scale-[1.04]')}
          />
          {back && (
            <ResponsiveImage src={back.url} alt={back.alt} width={1200} height={1500} sizes="(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 50vw"
              className="absolute inset-0 h-full w-full scale-[1.04] object-cover opacity-0 transition-[opacity,transform] duration-[900ms] ease-luxe group-hover:opacity-100" />
          )}
          <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
            {soldOut ? <Badge dark>Sold out</Badge> : p.newArrival ? <Badge>New</Badge> : null}
            {off > 0 && !soldOut && <Badge sale>-{off}%</Badge>}
          </div>
          <BrandMark src={front?.url} />
          <span className="card-cta glass absolute inset-x-2 bottom-2 flex items-center justify-center gap-2 py-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-ink">
            {soldOut ? 'View details' : 'View product'}<span aria-hidden className="text-[13px] leading-none">→</span>
          </span>
        </div>
        </Tilt>
      </Link>
      <button
        type="button"
        onClick={() => { const on = wl.toggle(p.id); toast(on ? 'Saved to your wishlist' : 'Removed from wishlist', 'info', on ? { label: 'View', href: '/account/wishlist' } : undefined); }}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${p.name} from wishlist` : `Save ${p.name} to wishlist`}
        className="heart-btn absolute right-2.5 top-2.5 grid h-10 w-10 place-items-center rounded-full border border-white/70 bg-white/75 shadow-[0_6px_16px_-8px_rgb(var(--shade-rgb)/0.45)] backdrop-blur-md hover:bg-white"
      >
        <IconHeart size={18} filled={saved} />
      </button>
      <div className="mt-3.5 space-y-1.5">
        <h3 className="text-[13px] font-medium leading-snug tracking-wide">
          <Link to={`/product/${p.slug}`} className="hover-line">{p.name}{soldOut ? <span className="sr-only"> (sold out)</span> : p.newArrival ? <span className="sr-only"> (new)</span> : null}</Link>
        </h3>
        <Price p={p} />
        {(sizes || fewLeft) && (
          <p className="flex flex-wrap items-center gap-x-2 text-[11px] tracking-[0.06em] text-smoke">
            {sizes && <span><span className="sr-only">Sizes: {p.sizes.join(', ')}</span><span aria-hidden>{sizes}</span></span>}
            {sizes && fewLeft && <span aria-hidden className="h-0.5 w-0.5 rounded-full bg-smoke/60" />}
            {fewLeft && <span className="font-semibold text-bronze">Only {p.totalStock} left</span>}
          </p>
        )}
        {p.colours.length > 1 && (
          <div className="flex items-center gap-1.5 pt-0.5" role="group" aria-label="Colours">
            {p.colours.slice(0, 5).map((c) => (
              <button key={c.key} type="button" onMouseEnter={() => setColour(c.name)} onFocus={() => setColour(c.name)} onClick={() => setColour(c.name)}
                aria-label={c.name} title={c.name}
                className={cx('h-3.5 w-3.5 rounded-full border transition', colour === c.name ? 'ring-1 ring-ink ring-offset-2' : 'border-black/15')}
                style={{ background: c.hex }} />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

function Badge({ children, sale, dark }: { children: React.ReactNode; sale?: boolean; dark?: boolean }) {
  return <span className={cx('px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] shadow-[0_4px_12px_-6px_rgb(0_0_0/0.35)]', sale ? 'bg-sale text-white' : dark ? 'bg-ink text-white' : 'border border-white/70 bg-white/85 text-ink backdrop-blur-md')}>{children}</span>;
}

export function ProductCardSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton aspect-[4/5] !bg-cream" />
      <div className="skeleton mt-3 h-3 w-3/4" />
      <div className="skeleton mt-2 h-3 w-1/3" />
    </div>
  );
}

export function ProductGrid({ products, loading, cols = 4, skeletons = 8 }: { products: Product[]; loading?: boolean; cols?: 3 | 4; skeletons?: number }) {
  const grid = cols === 3 ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4';
  return (
    <div className={cx('grid gap-x-3 gap-y-10 sm:gap-x-5', grid)}>
      {loading ? Array.from({ length: skeletons }, (_, i) => <ProductCardSkeleton key={i} />) : products.map((p, i) => <ProductCard key={p.id} p={p} priority={i < 4} />)}
    </div>
  );
}
