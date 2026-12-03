import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { Product } from '@shared';
import { Hero } from '@/hero/Hero';
import { ProductRail } from '@/components/ProductRail';
import { ProductCard } from '@/components/ProductCard';
import { Reveal } from '@/components/Reveal';
import { Newsletter } from '@/components/Newsletter';
import { Seo } from '@/components/Seo';
import { IconArrow, IconInstagram } from '@/components/Icons';
import { listProducts, type ProductFilter } from '@/lib/catalog';
import { useSite, subcategoriesOf } from '@/context/Settings';
import { SITE_URL } from '@/lib/firebase';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { SITE_IMAGES, categoryImage } from '@/config/imageAssets';

function useProducts(f: ProductFilter, max = 10) {
  const [state, setState] = useState<{ products: Product[]; loading: boolean }>({ products: [], loading: true });
  const key = JSON.stringify(f);
  useEffect(() => {
    let live = true;
    listProducts(f, max).then((products) => live && setState({ products, loading: false })).catch(() => live && setState({ products: [], loading: false }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, max]);
  return state;
}

export default function Home() {
  const { settings } = useSite();
  const newIn = useProducts({ kind: 'flag', flag: 'newArrival' });
  const men = useProducts({ kind: 'gender', gender: 'men' });
  const women = useProducts({ kind: 'gender', gender: 'women' });
  const kids = useProducts({ kind: 'gender', gender: 'kids' });
  const trending = useProducts({ kind: 'trending' });
  const best = useProducts({ kind: 'bestSellers' });
  const seasonal = useProducts({ kind: 'tag', tag: 'seasonal' }, 4);

  return (
    <>
      <Seo path="/" jsonLd={[
        { '@context': 'https://schema.org', '@type': 'Organization', name: 'DATES', url: SITE_URL, logo: `${SITE_URL}/brand/dates-badge-512.png`, address: { '@type': 'PostalAddress', addressLocality: 'Ludhiana', addressRegion: 'Punjab', postalCode: '141008', addressCountry: 'IN' } },
        { '@context': 'https://schema.org', '@type': 'WebSite', name: 'DATES', url: SITE_URL, potentialAction: { '@type': 'SearchAction', target: `${SITE_URL}/search?q={query}`, 'query-input': 'required name=query' } },
      ]} />
      {/* 1. 3D hero */}
      <Hero />

      {/* 2. New arrivals */}
      <ProductRail eyebrow="Just landed" title="New Arrivals" products={newIn.products} loading={newIn.loading} href="/collections/new" />

      {/* 3. Shop by category */}
      <ShopByCategory />

      {/* 4–6. Gender collections */}
      <CollectionBand gender="men" title="The Men's Collection" copy="Considered staples — sharp shirting, relaxed denim and outerwear built to last." products={men.products} loading={men.loading} />
      <CollectionBand gender="women" title="The Women's Collection" copy="Fluid silhouettes, soft tailoring and everyday pieces with an editorial edge." products={women.products} loading={women.loading} flip />
      <CollectionBand gender="kids" title="The Kids' Collection" copy="Play-proof cotton and easy fits in colours they'll actually want to wear." products={kids.products} loading={kids.loading} />

      {/* 7. Trending */}
      <ProductRail eyebrow="What everyone is wearing" title="Trending Now" products={trending.products} loading={trending.loading} href="/collections/trending" />

      {/* 8. Best sellers */}
      <div className="bg-bone">
        <ProductRail eyebrow="Customer favourites" title="Best Sellers" products={best.products} loading={best.loading} href="/collections/bestsellers" />
      </div>

      {/* 9. Seasonal collection */}
      <section className="py-16 md:py-24" aria-label={settings.seasonal.title}>
        <Reveal className="container-x grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
          <Link data-reveal to={settings.seasonal.href} className="group relative block min-h-[420px] overflow-hidden bg-bone lg:min-h-[640px]">
            <ResponsiveImage src={settings.seasonal.image || SITE_IMAGES.seasonalBanner.src} alt={settings.seasonal.title} sizes="(min-width: 1024px) 55vw, 100vw" className="absolute inset-0 h-full w-full object-cover transition duration-[1400ms] ease-luxe group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
            <div className="absolute bottom-0 p-8 text-white md:p-12">
              <p className="eyebrow !text-champagne">Seasonal edit</p>
              <h2 className="display mt-3 text-4xl md:text-6xl">{settings.seasonal.title}</h2>
              <p className="mt-3 max-w-sm text-white/80">{settings.seasonal.subtitle}</p>
              <span className="mt-6 inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.22em]">Explore the edit <IconArrow size={16} /></span>
            </div>
          </Link>
          <div data-reveal className="grid grid-cols-2 gap-x-4 gap-y-8 self-center">
            {seasonal.products.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </Reveal>
      </section>

      {/* 10. Promotional banner */}
      {settings.promo.active && (
        <section aria-label={settings.promo.title} className="relative overflow-hidden bg-ink text-white">
          <ResponsiveImage src={settings.promo.image || SITE_IMAGES.promoBanner.src} alt="" sizes="100vw" className="absolute inset-0 h-full w-full object-cover opacity-55" />
          <Reveal className="container-x relative flex min-h-[420px] flex-col items-start justify-center py-20 md:min-h-[520px]">
            <p data-reveal className="eyebrow !text-champagne">Limited time</p>
            <h2 data-reveal className="display mt-4 max-w-2xl text-5xl md:text-7xl">{settings.promo.title}</h2>
            <p data-reveal className="mt-5 max-w-md text-white/80">{settings.promo.subtitle}</p>
            <Link data-reveal to={settings.promo.href} className="btn-light mt-9">{settings.promo.cta}</Link>
          </Reveal>
        </section>
      )}

      {/* 11. Brand story */}
      <section className="py-20 md:py-32" aria-label="Our story">
        <Reveal className="container-x grid items-center gap-12 lg:grid-cols-2 lg:gap-24">
          <div data-reveal className="relative aspect-[4/5] overflow-hidden bg-bone">
            <ResponsiveImage src={SITE_IMAGES.brandStory.src} alt={SITE_IMAGES.brandStory.alt} sizes="(min-width: 1024px) 50vw, 100vw" className="h-full w-full object-cover" />
          </div>
          <div data-reveal className="max-w-xl">
            <p className="eyebrow">Our story</p>
            <h2 className="display mt-5 text-4xl leading-[1.08] md:text-6xl">Made in Ludhiana.<br /><em className="text-champagne-dark">Worn everywhere.</em></h2>
            <p className="mt-8 text-[16px] leading-relaxed text-smoke">DATES began in the knitwear capital of India with a simple idea: premium, modern clothing for the whole family, without the noise. We work with mills and workshops we know by name, choose fabrics for how they feel on day three hundred, and cut silhouettes that move between work, weekend and everything in between.</p>
            <dl className="mt-10 grid grid-cols-3 gap-6 border-t border-line pt-8">
              {[['Ludhiana', 'Designed & dispatched'], ['15 days', 'Easy returns'], ['Free', 'Shipping over ₹1,999']].map(([k, v]) => (
                <div key={k}><dt className="display text-2xl">{k}</dt><dd className="mt-1 text-[12px] text-smoke">{v}</dd></div>
              ))}
            </dl>
            <Link to="/about" className="btn-outline mt-10">Read more</Link>
          </div>
        </Reveal>
      </section>

      {/* 12. Social showcase */}
      <section className="pb-20 md:pb-28" aria-label="DATES on Instagram">
        <div className="container-x mb-8 flex items-end justify-between">
          <div><p className="eyebrow">#WearDATES</p><h2 className="display mt-3 text-3xl md:text-[44px]">Seen on you</h2></div>
          <a href="https://instagram.com/" target="_blank" rel="noreferrer noopener" className="hidden items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.2em] link sm:inline-flex"><IconInstagram size={18} /> Follow @dates</a>
        </div>
        <Reveal className="grid grid-cols-3 gap-1 md:grid-cols-6" stagger={0.05}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <a data-reveal key={i} href="https://instagram.com/" target="_blank" rel="noreferrer noopener" className="group relative aspect-square overflow-hidden bg-bone" aria-label={`Instagram post ${i}`}>
              <ResponsiveImage src={`/images/editorial/social-${i}.webp`} alt="" sizes="(min-width: 768px) 17vw, 33vw" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
              <span className="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100"><IconInstagram size={28} /></span>
            </a>
          ))}
        </Reveal>
      </section>

      {/* 13. Newsletter */}
      <section className="border-t border-line bg-bone py-20 md:py-28" aria-label="Newsletter">
        <Reveal className="container-x flex flex-col items-center text-center">
          <p data-reveal className="eyebrow">The DATES list</p>
          <h2 data-reveal className="display mt-4 max-w-2xl text-4xl md:text-5xl">First look at new drops, private sales and stories from the studio.</h2>
          <div data-reveal className="mt-10 flex w-full justify-center text-left"><Newsletter /></div>
        </Reveal>
      </section>
      {/* 14. Footer is rendered by the layout */}
    </>
  );
}

function ShopByCategory() {
  const { categories } = useSite();
  const tiles = [
    { id: 'women', title: 'Women' },
    { id: 'men', title: 'Men' },
    { id: 'kids', title: 'Kids' },
  ];
  return (
    <section className="py-14 md:py-20" aria-label="Shop by category">
      <Reveal className="container-x">
        <div data-reveal className="mb-8"><p className="eyebrow mb-3">Explore</p><h2 className="display text-3xl md:text-[44px]">Shop by Category</h2></div>
        <div className="grid gap-3 md:grid-cols-3 md:gap-5">
          {tiles.map((t) => (
            <div data-reveal key={t.id} className="group">
              <Link to={`/shop/${t.id}`} className="relative block aspect-[3/4] overflow-hidden bg-bone">
                <ResponsiveImage src={categoryImage(t.id).src} alt={categoryImage(t.id).alt} sizes="(min-width: 768px) 33vw, 100vw" className="h-full w-full object-cover transition duration-[1200ms] ease-luxe group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent" />
                <div className="absolute bottom-6 left-6 text-white">
                  <h3 className="display text-4xl">{t.title}</h3>
                  <span className="mt-2 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em]">Shop now <IconArrow size={14} /></span>
                </div>
              </Link>
              <ul className="mt-4 flex flex-wrap gap-2">
                {subcategoriesOf(categories, t.id).map((c) => (
                  <li key={c.id}><Link to={`/shop/${t.id}/${c.slug}`} className="inline-block border border-line px-3 py-1.5 text-[12px] hover:border-ink">{c.name}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

function CollectionBand({ gender, title, copy, products, loading, flip }: { gender: string; title: string; copy: string; products: Product[]; loading: boolean; flip?: boolean }) {
  return (
    <section className="py-12 md:py-16" aria-label={title}>
      <Reveal className={`container-x grid items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-10 ${flip ? 'lg:[&>*:first-child]:order-2' : ''}`}>
        <Link data-reveal to={`/shop/${gender}`} className="group relative block min-h-[360px] overflow-hidden bg-ink text-white">
          <ResponsiveImage src={categoryImage(gender).src} alt="" sizes="(min-width: 1024px) 33vw, 100vw" className="absolute inset-0 h-full w-full object-cover opacity-80 transition duration-[1400ms] group-hover:scale-105" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
          <div className="absolute bottom-0 p-8">
            <h2 className="display text-3xl md:text-4xl">{title}</h2>
            <p className="mt-3 max-w-xs text-[14px] text-white/80">{copy}</p>
            <span className="mt-5 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em]">Shop the collection <IconArrow size={14} /></span>
          </div>
        </Link>
        <div data-reveal className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3">
          {(loading ? [] : products.slice(0, 6)).map((p) => <ProductCard key={p.id} p={p} />)}
          {loading && Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton aspect-[4/5]" />)}
        </div>
      </Reveal>
    </section>
  );
}
