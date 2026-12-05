import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { Product } from '@shared';
import { Hero } from '@/hero/Hero';
import { CampaignStage } from '@/stage/CampaignStage';
import { ProductRail } from '@/components/ProductRail';
import { ProductCard } from '@/components/ProductCard';
import { Reveal } from '@/components/Reveal';
import { Newsletter } from '@/components/Newsletter';
import { Seo } from '@/components/Seo';
import { IconArrow } from '@/components/Icons';
import { listProducts, type ProductFilter } from '@/lib/catalog';
import { useSite, subcategoriesOf } from '@/context/Settings';
import { SITE_URL } from '@/lib/env';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { Tilt } from '@/components/motion/Tilt';
import { Parallax } from '@/components/motion/Parallax';
import { ClipReveal } from '@/components/motion/ClipReveal';
import { SITE_IMAGES, categoryImage, type ImageAsset } from '@/config/imageAssets';
import { formatINR } from '@/lib/util';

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
  const men = useProducts({ kind: 'gender', gender: 'men' }, 6);
  const women = useProducts({ kind: 'gender', gender: 'women' }, 6);
  const kids = useProducts({ kind: 'gender', gender: 'kids' }, 6);
  const featured = useProducts({ kind: 'flag', flag: 'featured' });
  const best = useProducts({ kind: 'bestSellers' });

  return (
    <>
      <Seo path="/" jsonLd={[
        { '@context': 'https://schema.org', '@type': 'Organization', name: 'DATES', url: SITE_URL, logo: `${SITE_URL}/brand/dates-badge-512.png`, address: { '@type': 'PostalAddress', addressLocality: 'Ludhiana', addressRegion: 'Punjab', postalCode: '141008', addressCountry: 'IN' } },
        { '@context': 'https://schema.org', '@type': 'WebSite', name: 'DATES', url: SITE_URL, potentialAction: { '@type': 'SearchAction', target: `${SITE_URL}/search?q={query}`, 'query-input': 'required name=query' } },
      ]} />
      {/* 1. Cinematic hero (campaign film) */}
      <Hero />
      <Ticker items={[`Free shipping over ${formatINR(settings.freeShippingThreshold)}`, `${settings.returnWindowDays}-day easy returns`, 'Designed in Ludhiana', 'Cash on delivery available', 'Feel free']} />

      {/* 1b. The campaign stage: Women, Men and Kids campaign stills in 3D (CSS version on phones / reduced motion) */}
      <CampaignStage />

      {/* 2. New arrivals */}
      <ProductRail eyebrow="Just landed" title="New Arrivals" products={newIn.products} loading={newIn.loading} href="/collections/new" />

      {/* 3. Shop by category */}
      <ShopByCategory />

      {/* 4–6. Men's, women's and kids' collections */}
      <CollectionBand gender="men" title="The Men's Collection" copy="Varsity jackets, leather, windcheaters and heavyweight hoodies, each finished with the gold DATES crest." image={SITE_IMAGES.campaignMen} products={men.products} loading={men.loading} />
      <CollectionBand gender="women" title="The Women's Collection" copy="Tailored wool coats, varsity bombers and soft knits in emerald, burgundy and blush." image={SITE_IMAGES.campaignWomen} products={women.products} loading={women.loading} flip />
      <CollectionBand gender="kids" title="The Kids' Collection" copy="Warm puffers, mini varsities and cosy hoodies, made for playgrounds and winter mornings." image={SITE_IMAGES.campaignKids} products={kids.products} loading={kids.loading} />

      {/* 7. Featured products */}
      <div className="bg-bone">
        <ProductRail eyebrow="Editor's picks" title="Featured" products={featured.products} loading={featured.loading} href="/collections/featured" />
      </div>

      {/* 8. Promotional campaign banner */}
      {settings.promo.active && (
        <section aria-label={settings.promo.title} className="relative overflow-hidden bg-emerald-dark text-white">
          <Parallax amount={16}>
            <ResponsiveImage src={settings.promo.image || SITE_IMAGES.promoBanner.src} alt="" sizes="100vw" className="h-full w-full object-cover opacity-70" />
          </Parallax>
          <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/25 to-transparent" />
          <Reveal className="container-x relative flex min-h-[440px] flex-col items-start justify-center py-20 md:min-h-[560px]">
            <p data-reveal className="eyebrow !text-champagne">Limited time</p>
            <h2 data-reveal className="display mt-4 max-w-2xl text-5xl md:text-7xl">{settings.promo.title}</h2>
            <p data-reveal className="mt-5 max-w-md text-[16px] text-white/85">{settings.promo.subtitle}</p>
            <Link data-reveal to={settings.promo.href} className="btn-light group mt-9">{settings.promo.cta}<IconArrow size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" /></Link>
          </Reveal>
        </section>
      )}

      {/* 9. Best sellers */}
      <ProductRail eyebrow="Customer favourites" title="Best Sellers" products={best.products} loading={best.loading} href="/collections/bestsellers" />

      {/* 10. Brand story */}
      <section className="bg-bone py-20 md:py-32" aria-label="Our story">
        <div className="container-x grid items-center gap-12 lg:grid-cols-[1.15fr_1fr] lg:gap-20">
          <ClipReveal className="relative aspect-[4/5] bg-ink sm:aspect-[16/11]">
            <ResponsiveImage src={SITE_IMAGES.brandStory.src} alt={SITE_IMAGES.brandStory.alt} sizes="(min-width: 1024px) 55vw, 150vw" style={{ objectPosition: SITE_IMAGES.brandStory.position }} className="h-full w-full object-cover" />
          </ClipReveal>
          <Reveal className="max-w-xl">
            <p data-reveal className="eyebrow">Our story</p>
            <h2 data-reveal className="display mt-5 text-4xl leading-[1.08] md:text-6xl">Made in Ludhiana.<br /><em className="text-emerald">Worn everywhere.</em></h2>
            <p data-reveal className="mt-8 text-[16px] leading-relaxed text-smoke">DATES began in the knitwear capital of India with a simple idea: premium, modern clothing for the whole family, without the noise. We work with mills and workshops we know by name, choose fabrics for how they feel on day three hundred, and finish every piece with the palm crest that says <span className="text-ink">feel free</span>.</p>
            <dl data-reveal className="mt-10 grid grid-cols-3 gap-6 border-t border-line pt-8">
              {[['Ludhiana', 'Designed & dispatched'], [`${settings.returnWindowDays} days`, 'Easy returns'], ['Free', `Shipping over ${formatINR(settings.freeShippingThreshold)}`]].map(([k, v]) => (
                <div key={k}><dt className="display text-2xl">{k}</dt><dd className="mt-1 text-[12px] text-smoke">{v}</dd></div>
              ))}
            </dl>
            <Link data-reveal to="/about" className="btn-outline mt-10">Read our story</Link>
          </Reveal>
        </div>
      </section>

      {/* 11. Newsletter */}
      <section className="border-t border-line py-20 md:py-28" aria-label="Newsletter">
        <Reveal className="container-x flex flex-col items-center text-center">
          <p data-reveal className="eyebrow">The DATES list</p>
          <h2 data-reveal className="display mt-4 max-w-2xl text-4xl md:text-5xl">First look at new drops, private sales and stories from the studio.</h2>
          <div data-reveal className="mt-10 flex w-full justify-center text-left"><Newsletter /></div>
        </Reveal>
      </section>
      {/* 12. Footer is rendered by the layout */}
    </>
  );
}

/** Brand ticker under the hero: constant linear motion, pauses on hover, static under reduced motion. */
function Ticker({ items }: { items: string[] }) {
  const row = (hidden?: boolean) => (
    <ul className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {items.map((t) => (
        <li key={t} className="flex items-center whitespace-nowrap px-6 text-[11px] font-medium uppercase tracking-[0.28em] md:px-10">
          <span aria-hidden className="mr-6 inline-block h-1 w-1 rotate-45 bg-champagne md:mr-10" />{t}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="marquee overflow-hidden border-b border-white/10 bg-emerald-dark py-4 text-white/90" role="region" aria-label="Store promises">
      <div className="marquee-track flex w-max">{row()}{row(true)}{row(true)}{row(true)}</div>
    </div>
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
            <div data-reveal key={t.id}>
              <Tilt max={5}>
                <Link to={`/shop/${t.id}`} className="group relative block aspect-[3/4] overflow-hidden bg-bone">
                  <ResponsiveImage src={categoryImage(t.id).src} alt={categoryImage(t.id).alt} sizes="(min-width: 768px) 33vw, 100vw" style={{ objectPosition: categoryImage(t.id).position }} className="h-full w-full object-cover transition-transform duration-[1200ms] ease-luxe group-hover:scale-105" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent" />
                  <div className="absolute bottom-6 left-6 text-white [transform:translateZ(40px)]">
                    <h3 className="display text-4xl">{t.title}</h3>
                    <span className="mt-2 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em]">Shop now <IconArrow size={14} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" /></span>
                  </div>
                </Link>
              </Tilt>
              <ul className="mt-4 flex flex-wrap gap-2">
                {subcategoriesOf(categories, t.id).map((c) => (
                  <li key={c.id}><Link to={`/shop/${t.id}/${c.slug}`} className="inline-block border border-line px-3 py-1.5 text-[12px] transition-colors duration-300 ease-luxe hover:border-ink hover:bg-ink hover:text-paper">{c.name}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

function CollectionBand({ gender, title, copy, image, products, loading, flip }: { gender: string; title: string; copy: string; image: ImageAsset; products: Product[]; loading: boolean; flip?: boolean }) {
  return (
    <section className="py-12 md:py-16" aria-label={title}>
      <Reveal className={`container-x grid items-stretch gap-6 lg:gap-10 ${flip ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:[&>*:first-child]:order-2' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'}`}>
        {/* The campaign stills are 16:9 video frames. On desktop the box is a 3:4 portrait that stays in view while the
            products scroll past (instead of stretching to the grid's full height, which cropped faces and enlarged the
            frame until it blurred). `sizes` describes the rendered *width of the cropped frame* (box height × 16/9),
            so the browser picks a file sharp enough for the crop. */}
        <Link data-reveal to={`/shop/${gender}`} className="band-media group relative block min-h-[420px] overflow-hidden bg-ink text-white lg:sticky lg:top-24 lg:aspect-[3/4] lg:min-h-0 lg:self-start">
          <Parallax amount={6}>
            <ResponsiveImage src={image.src} alt="" sizes="(min-width: 1024px) 60vw, (min-width: 640px) 100vw, 750px" style={{ objectPosition: image.position }} className="h-full w-full object-cover opacity-90 transition-transform duration-[1200ms] ease-luxe group-hover:scale-[1.04]" />
          </Parallax>
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
          <div className="absolute bottom-0 p-8">
            <h2 className="display text-3xl md:text-4xl">{title}</h2>
            <p className="mt-3 max-w-xs text-[14px] text-white/85">{copy}</p>
            <span className="mt-5 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em]">Shop the collection <IconArrow size={14} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" /></span>
          </div>
        </Link>
        <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3">
          {(loading ? [] : products.slice(0, 6)).map((p) => <ProductCard key={p.id} p={p} />)}
          {loading && Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton aspect-[4/5]" />)}
        </div>
      </Reveal>
    </section>
  );
}
