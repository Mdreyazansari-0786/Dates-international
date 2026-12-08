import { useRef } from 'react';
import { Link } from 'react-router';
import type { Product } from '@shared';
import { ProductCard, ProductCardSkeleton } from './ProductCard';
import { IconChevron } from './Icons';
import { Reveal } from './Reveal';

/** Horizontally scrolling product row used across the homepage and product pages. */
export function ProductRail({ eyebrow, title, products, loading, href, cta = 'View all', empty }: {
  eyebrow?: string; title: string; products: Product[]; loading?: boolean; href?: string; cta?: string; empty?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.8, behavior: 'smooth' });
  if (!loading && products.length === 0 && !empty) return null;
  return (
    <section className="py-14 md:py-20" aria-label={title}>
      <Reveal className="container-x">
        <div data-reveal className="mb-8 flex items-end justify-between gap-6">
          <div>
            {eyebrow && <p className="kicker mb-4">{eyebrow}</p>}
            <h2 className="display text-3xl md:text-[44px] md:leading-[1.05]">{title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {href && <Link to={href} className="hidden text-[12px] font-semibold uppercase tracking-[0.2em] link sm:inline">{cta}</Link>}
            <div className="hidden gap-2 md:flex">
              <button type="button" onClick={() => scroll(-1)} aria-label="Scroll left" className="press grid h-11 w-11 place-items-center rounded-full border border-ink/15 bg-white/60 backdrop-blur hover:border-ink hover:bg-ink hover:text-white"><IconChevron dir="left" size={18} /></button>
              <button type="button" onClick={() => scroll(1)} aria-label="Scroll right" className="press grid h-11 w-11 place-items-center rounded-full border border-ink/15 bg-white/60 backdrop-blur hover:border-ink hover:bg-ink hover:text-white"><IconChevron size={18} /></button>
            </div>
          </div>
        </div>
      </Reveal>
      <div ref={track} className="hide-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 sm:gap-5 sm:px-6 lg:scroll-px-10 lg:px-10 xl:px-[max(2.5rem,calc((100vw-1440px)/2+2.5rem))]">
        {loading
          ? Array.from({ length: 5 }, (_, i) => <div key={i} className="w-[46vw] shrink-0 snap-start sm:w-[34vw] md:w-[26vw] xl:w-[19.5%]"><ProductCardSkeleton /></div>)
          : products.length === 0
            ? <p className="py-10 text-smoke">{empty}</p>
            : products.map((p) => (
              <div key={p.id} className="w-[46vw] shrink-0 snap-start sm:w-[34vw] md:w-[26vw] xl:w-[19.5%]"><ProductCard p={p} /></div>
            ))}
      </div>
      {href && <div className="container-x mt-6 sm:hidden"><Link to={href} className="btn-outline btn-sm w-full">{cta}</Link></div>}
    </section>
  );
}
