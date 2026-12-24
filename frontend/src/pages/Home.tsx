import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
import { listProducts, getProductsBySlugs, type ProductFilter } from '@/lib/catalog';
import { useSite, subcategoriesOf } from '@/context/Settings';
import { SITE_URL } from '@/lib/env';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { Tilt } from '@/components/motion/Tilt';
import { Parallax } from '@/components/motion/Parallax';
import { ClipReveal } from '@/components/motion/ClipReveal';
import { SITE_IMAGES, categoryImage, type ImageAsset } from '@/config/imageAssets';
import { formatINR } from '@/lib/util';
import { effectivePrice } from '@shared';
import { layersBanner, useHomeCampaigns } from '@/lib/campaigns';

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

/** The old bundled promo photo (emerald satin) is replaced by a DATES on-model photo, including in settings saved with it. */
const LEGACY_PROMO = '/images/banners/campaign-satin.jpg';
const isLegacyPromo = (src: string) => src === LEGACY_PROMO;
const promoImage = (src: string) => (!src || isLegacyPromo(src) ? SITE_IMAGES.promoBanner.src : src);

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
      {/* 1. Hero: the five-slide DATES campaign carousel */}
      <Hero />
      <Ticker items={[`Free shipping over ${formatINR(settings.freeShippingThreshold)}`, `${settings.returnWindowDays}-day easy returns`, 'Designed in Ludhiana', 'Cash on delivery available', 'Feel free']} />

      {/* 1b. The campaign stage: Women, Men and Kids collection posters in 3D (CSS version on phones / reduced motion) */}
      <CampaignStage />

      {/* 2. New arrivals */}
      <ProductRail eyebrow="Just landed" title="New Arrivals" products={newIn.products} loading={newIn.loading} href="/collections/new" />

      {/* 3. Shop by category */}
      <ShopByCategory />

      {/* 4–6. Men's, women's and kids' collections */}
      <CollectionBand gender="men" title="The Men's Collection" copy="Varsity jackets, leather, windcheaters and heavyweight hoodies, each finished with the gold DATES crest." image={SITE_IMAGES.campaignMen} products={men.products} loading={men.loading} />
      <CollectionBand gender="women" title="The Women's Collection" copy="Tailored wool coats, varsity bombers and soft knits in emerald, burgundy and blush." image={SITE_IMAGES.campaignWomen} products={women.products} loading={women.loading} flip />
      <CollectionBand gender="kids" title="The Kids' Collection" copy="Warm puffers, mini varsities and cosy hoodies, made for playgrounds and winter mornings." image={SITE_IMAGES.campaignKids} products={kids.products} loading={kids.loading} />

      {/* 7. Featured collections: the DATES edits, each shown with a photo of a product that is in it */}
      <WhenNear className="min-h-[940px] md:min-h-[760px]">
        <FeaturedCollections loading={newIn.loading || best.loading || featured.loading} edits={[
          { title: 'New Arrivals', kicker: 'Just landed', href: '/collections/new', products: newIn.products },
          { title: 'Best Sellers', kicker: 'Customer favourites', href: '/collections/bestsellers', products: best.products },
          { title: "Editor's Picks", kicker: 'Featured', href: '/collections/featured', products: featured.products },
        ]} />
      </WhenNear>

      {/* 8. Featured products */}
      <div className="bg-lux-cream">
        <ProductRail eyebrow="Editor's picks" title="Featured" products={featured.products} loading={featured.loading} href="/collections/featured" />
      </div>

      {/* 9. Campaign image banner: Winter Layers, three DATES jackets on model */}
      <WhenNear className="min-h-[900px]"><LayersCampaign /></WhenNear>

      {/* 10. Best sellers */}
      <ProductRail eyebrow="Customer favourites" title="Best Sellers" products={best.products} loading={best.loading} href="/collections/bestsellers" />

      {/* 11. Trending: most bought right now (real sales only) */}
      <WhenNear><Trending /></WhenNear>

      {/* 12. Promotional campaign (Admin → Settings): an editorial split on warm beige (copy left, DATES photo right) */}
      {settings.promo.active && (
        <section aria-label={settings.promo.title} className="bg-lux-beige overflow-hidden">
          <div className="container-x grid items-center gap-10 py-16 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] md:gap-16 md:py-24">
            <Reveal>
              <p data-reveal className="kicker">Limited time</p>
              <h2 data-reveal className="display mt-4 max-w-2xl text-5xl leading-[1.04] md:text-7xl">{settings.promo.title}</h2>
              <p data-reveal className="mt-5 max-w-md text-[16px] leading-relaxed text-smoke">{settings.promo.subtitle}</p>
              <Link data-reveal to={settings.promo.href} className="btn-dark group mt-9">{settings.promo.cta}<IconArrow size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" /></Link>
            </Reveal>
            <ClipReveal className="hs-arch relative aspect-[4/5] overflow-hidden bg-bone shadow-[0_50px_90px_-50px_rgb(var(--shade-rgb)/0.65)] md:aspect-[5/6]">
              <ResponsiveImage src={promoImage(settings.promo.image)} alt={settings.promo.image && !isLegacyPromo(settings.promo.image) ? '' : SITE_IMAGES.promoBanner.alt} sizes="(min-width: 768px) 42vw, 92vw"
                style={{ objectPosition: settings.promo.image && !isLegacyPromo(settings.promo.image) ? undefined : SITE_IMAGES.promoBanner.position }} className="h-full w-full object-cover" />
            </ClipReveal>
          </div>
        </section>
      )}

      {/* 13. Brand story */}
      <section className="bg-lux-dark grain py-20 text-white md:py-32" aria-label="Our story">
        <div className="container-x grid items-center gap-12 lg:grid-cols-[1.15fr_1fr] lg:gap-20">
          <ClipReveal className="relative aspect-[4/5] bg-ink shadow-[0_50px_100px_-50px_rgb(0_0_0/0.9)] ring-1 ring-white/10 sm:aspect-[16/11]">
            <ResponsiveImage src={SITE_IMAGES.brandStory.src} alt={SITE_IMAGES.brandStory.alt} sizes="(min-width: 1024px) 55vw, 150vw" style={{ objectPosition: SITE_IMAGES.brandStory.position }} className="h-full w-full object-cover" />
          </ClipReveal>
          <Reveal className="max-w-xl">
            <p data-reveal className="kicker kicker-light">Our story</p>
            <h2 data-reveal className="display mt-5 text-4xl leading-[1.08] md:text-6xl">Made in Ludhiana.<br /><em className="text-champagne">Worn everywhere.</em></h2>
            <p data-reveal className="mt-8 text-[16px] leading-relaxed text-white/75">DATES began in the knitwear capital of India with a simple idea: premium, modern clothing for the whole family, without the noise. We work with mills and workshops we know by name, choose fabrics for how they feel on day three hundred, and finish every piece with the palm crest that says <span className="text-white">feel free</span>.</p>
            <dl data-reveal className="glass-dark mt-10 grid grid-cols-3 gap-4 px-5 py-6 sm:gap-6 sm:px-7">
              {[['Ludhiana', 'Designed & dispatched'], [`${settings.returnWindowDays} days`, 'Easy returns'], ['Free', `Shipping over ${formatINR(settings.freeShippingThreshold)}`]].map(([k, v]) => (
                <div key={k}><dt className="display text-xl text-champagne sm:text-2xl">{k}</dt><dd className="mt-1 text-[12px] text-white/70">{v}</dd></div>
              ))}
            </dl>
            <Link data-reveal to="/about" className="btn-ghost-light mt-10">Read our story</Link>
          </Reveal>
        </div>
      </section>

      {/* 14. Newsletter */}
      <section className="bg-lux-ivory relative overflow-hidden py-20 md:py-28" aria-label="Newsletter">
        <img aria-hidden src="/brand/dates-badge-512.webp" alt="" width={512} height={512} loading="lazy" decoding="async" className="pointer-events-none absolute -right-24 -top-24 w-[420px] opacity-[0.05] md:-right-10" />
        <div className="container-x relative">
          <Reveal className="glass mx-auto flex max-w-3xl flex-col items-center px-6 py-12 text-center sm:px-12 md:py-16">
            <p data-reveal className="kicker">The DATES list</p>
            <h2 data-reveal className="display mt-5 max-w-2xl text-3xl md:text-5xl md:leading-[1.08]">First look at new drops, private sales and stories from the studio.</h2>
            <div data-reveal className="mt-10 flex w-full justify-center text-left"><Newsletter /></div>
          </Reveal>
        </div>
      </section>
      {/* 15. Footer is rendered by the layout */}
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
    <div className="marquee overflow-hidden border-y border-line bg-ivory py-4 text-ink/80" role="region" aria-label="Store promises">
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
    <section className="bg-lux-cream py-16 md:py-24" aria-label="Shop by category">
      <Reveal className="container-x">
        <div data-reveal className="mb-10 flex flex-wrap items-end justify-between gap-4"><div><p className="kicker mb-4">Explore</p><h2 className="display text-3xl md:text-[44px]">Shop by Category</h2></div><p className="max-w-sm text-[14px] leading-relaxed text-smoke">Three collections, one finish: the gold DATES crest on every piece.</p></div>
        <div className="grid gap-3 md:grid-cols-3 md:gap-5">
          {tiles.map((t) => (
            <div data-reveal key={t.id}>
              <Tilt max={5}>
                <Link to={`/shop/${t.id}`} className="group relative block aspect-[3/4] overflow-hidden bg-ink shadow-[0_30px_60px_-40px_rgb(var(--shade-rgb)/0.6)]">
                  <ResponsiveImage src={categoryImage(t.id).src} alt={categoryImage(t.id).alt} sizes="(min-width: 768px) 33vw, 100vw" style={{ objectPosition: categoryImage(t.id).position }} className="h-full w-full object-cover transition-transform duration-[1200ms] ease-luxe group-hover:scale-105" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />
                  {/* glass label: the title and call to action sit on frosted dark glass so they read over any photo */}
                  <div className="glass-dark absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 px-5 py-4 text-white sm:inset-x-4 sm:bottom-4">
                    <h3 className="display text-3xl md:text-4xl">{t.title}</h3>
                    <span className="inline-flex shrink-0 items-center gap-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-champagne">Shop now <IconArrow size={14} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" /></span>
                  </div>
                </Link>
              </Tilt>
              <ul className="mt-4 flex flex-wrap gap-2">
                {subcategoriesOf(categories, t.id).map((c) => (
                  <li key={c.id}><Link to={`/shop/${t.id}/${c.slug}`} className="inline-block rounded-full border border-ink/15 bg-white/60 px-3.5 py-1.5 text-[12px] transition-colors duration-300 ease-luxe hover:border-ink hover:bg-ink hover:text-paper">{c.name}</Link></li>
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
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/5 to-transparent" />
          <div className="glass-dark absolute inset-x-4 bottom-4 p-6 md:inset-x-5 md:bottom-5 md:p-7">
            <p className="kicker kicker-light">DATES {gender === 'kids' ? 'Kids' : gender === 'men' ? 'Men' : 'Women'}</p>
            <h2 className="display mt-3 text-3xl md:text-4xl">{title}</h2>
            <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-white/85">{copy}</p>
            <span className="mt-5 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-champagne">Shop the collection <IconArrow size={14} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" /></span>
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

/**
 * Renders its children only once the visitor scrolls within ~800 px of them, so sections far down the page do not
 * query the catalogue or build their DOM while the hero is loading. The placeholder keeps roughly the section's
 * height, and content arrives well below the screen, so nothing visible moves.
 */
function WhenNear({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return near ? <>{children}</> : <div ref={ref} aria-hidden className={className} />;
}

/**
 * Trending = most bought, from each product's real soldCount (kept by the backend when orders are paid). Products
 * nobody has bought yet are not "trending", so the rail only appears once at least four products have sales.
 */
function Trending() {
  const trending = useProducts({ kind: 'trending' }, 12);
  const selling = trending.products.filter((p) => p.soldCount > 0);
  if (trending.loading || selling.length < 4) return null;
  return (
    <div className="bg-lux-cream">
      <ProductRail eyebrow="Most bought right now" title="Trending" products={selling} href="/collections/trending" />
    </div>
  );
}

type Edit = { title: string; kicker: string; href: string; products: Product[] };

const MODEL_PHOTO = /-model(-\d)?\.(jpe?g|png|webp)$/i;
/** The product's on-model photo when it has one, otherwise its first photo. */
const modelImage = (p: Product) => p.images.find((i) => MODEL_PHOTO.test(i.url)) ?? p.images[0];

/**
 * Featured collections: one tile per DATES edit. Each tile shows a photo of a product that really is in that edit
 * (no two tiles show the same product). An edit with no products (e.g. Sale when nothing is reduced) is left out.
 */
function FeaturedCollections({ edits: base, loading }: { edits: Edit[]; loading: boolean }) {
  // Sale tile: only while products really are on sale (a sale price below the regular price).
  const latest = useProducts({ kind: 'latest' }, 60);
  const onSale = latest.products.filter((p) => p.salePrice != null && p.salePrice < p.price);
  const edits = [...base, { title: 'Sale', kicker: 'Limited time', href: '/collections/sale', products: onSale }];
  const busy = loading || latest.loading; // show the tiles together, so the row does not re-flow when Sale arrives
  const used = new Set<string>();
  const genders = new Map<string, number>();
  const tiles = edits.flatMap((e) => {
    const fresh = e.products.filter((x) => !used.has(x.id));
    // prefer a product with an on-model photo, then one from the least-shown of women / men / kids, so the row mixes them
    const score = (x: Product) => (x.images.some((i) => MODEL_PHOTO.test(i.url)) ? 0 : 10) + (genders.get(x.gender) ?? 0);
    const p = [...fresh].sort((a, b) => score(a) - score(b))[0] ?? e.products[0];
    if (!p) return [];
    used.add(p.id);
    genders.set(p.gender, (genders.get(p.gender) ?? 0) + 1);
    return [{ ...e, product: p, image: modelImage(p) }];
  });
  if (!busy && tiles.length === 0) return null;
  return (
    <section className="py-16 md:py-24" aria-label="Featured collections">
      <Reveal className="container-x">
        <div data-reveal className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div><p className="kicker mb-4">The DATES edits</p><h2 className="display text-3xl md:text-[44px] md:leading-[1.05]">Featured Collections</h2></div>
          <p className="max-w-sm text-[14px] leading-relaxed text-smoke">Hand-picked edits from the current collection, updated as new pieces land.</p>
        </div>
        <ul className={`grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 ${tiles.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
          {busy
            ? Array.from({ length: 4 }, (_, i) => <li key={i} aria-hidden><div className="skeleton aspect-[3/4]" /><div className="skeleton mt-4 h-3 w-1/2" /></li>)
            : tiles.map((t) => (
              <li data-reveal key={t.href}>
                <Link to={t.href} className="group block">
                  <div className="relative aspect-[3/4] overflow-hidden bg-cream shadow-[0_30px_60px_-44px_rgb(var(--shade-rgb)/0.6)]">
                    <ResponsiveImage src={t.image?.url} alt="" sizes="(min-width: 1024px) 24vw, 48vw" style={{ objectPosition: '50% 25%' }}
                      className="h-full w-full object-cover transition-transform duration-[1200ms] ease-luxe group-hover:scale-[1.04]" />
                  </div>
                  <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.24em] text-bronze">{t.kicker}</p>
                  <h3 className="mt-1.5 flex items-center justify-between gap-3 text-[15px] font-semibold uppercase tracking-[0.14em] sm:text-[17px]">
                    <span className="hover-line">{t.title}</span>
                    <IconArrow size={16} className="shrink-0 transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
                  </h3>
                  <p className="mt-1 text-[12px] text-smoke">Pictured: {t.product.name}</p>
                </Link>
              </li>
            ))}
        </ul>
      </Reveal>
    </section>
  );
}

/**
 * Campaign image banner: three DATES jackets on model, edge to edge. Names and prices come from the catalogue; each
 * photo opens its product. On phones the photos scroll sideways instead of stacking three tall images.
 */
function LayersCampaign() {
  const { ready, campaigns } = useHomeCampaigns();
  const banner = useMemo(() => layersBanner(campaigns), [campaigns]);
  const slugs = (banner?.looks ?? []).map((l) => l.slug).filter(Boolean).join(',');
  const [live, setLive] = useState<Map<string, Product>>(new Map());
  useEffect(() => {
    if (!slugs) return;
    let on = true;
    getProductsBySlugs(slugs.split(','))
      .then((ps) => on && setLive(new Map(ps.map((p) => [p.slug, p])))).catch(() => {});
    return () => { on = false; };
  }, [slugs]);
  if (!ready) return <div aria-hidden className="min-h-[900px]" />;
  if (!banner) return null;
  return (
    <section className="bg-lux-beige overflow-hidden py-16 md:py-24" aria-label={banner.kicker || banner.headline}>
      <Reveal className="container-x mb-10 grid items-end gap-6 md:mb-12 md:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <div>
          {banner.kicker && <p data-reveal className="kicker mb-4">{banner.kicker}</p>}
          <h2 data-reveal className="hero-head text-[clamp(34px,6vw,64px)]">{banner.headline}</h2>
        </div>
        {banner.text && <p data-reveal className="max-w-md text-[15px] leading-relaxed text-smoke md:justify-self-end">{banner.text}</p>}
      </Reveal>
      <ul className="hide-scrollbar flex snap-x snap-mandatory gap-[3px] overflow-x-auto scroll-px-4 px-4 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
        {banner.looks.map((l, i) => {
          const p = l.slug ? live.get(l.slug) : undefined;
          const name = p?.name ?? l.name;
          return (
            <li key={i} className="w-[78vw] shrink-0 snap-start md:w-auto">
              <ClipReveal className="relative aspect-[4/5] overflow-hidden bg-bone">
                <Link to={p ? `/product/${p.slug}` : l.shop.href} className="group block h-full" aria-label={p ? `${p.name}, ${formatINR(effectivePrice(p))}` : name || l.shop.label}>
                  <ResponsiveImage src={l.image.src} alt={l.image.alt} sizes="(min-width: 768px) 34vw, 78vw" style={{ objectPosition: l.image.position }}
                    className="h-full w-full object-cover transition-transform duration-[1400ms] ease-luxe group-hover:scale-[1.03]" />
                </Link>
              </ClipReveal>
              <div className="flex items-start justify-between gap-4 px-1 pt-4 md:px-6">
                <div>
                  {name && <p className="text-[13px] font-medium">{name}</p>}
                  {p && <p className="mt-0.5 text-[13px] text-smoke">{formatINR(effectivePrice(p))}</p>}
                </div>
                <Link to={l.shop.href} className="link shrink-0 pt-0.5 text-[11px] font-semibold uppercase tracking-[0.2em]">{l.shop.label}</Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
