import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { trackAddToCart, trackViewItem } from '@/lib/analytics';
import { Link, useNavigate, useParams } from 'react-router';
import type { Product as P, ProductVariant, Review } from '@shared';
import { discountPercent, effectivePrice, formatINR, PINCODE_RE } from '@shared';
import { getApprovedReviews, getProductBySlug, getProductsByIds, getVariants, listProducts } from '@/lib/catalog';
import { api, type Serviceability } from '@/lib/api';
import { SITE_URL } from '@/lib/env';
import { errorMessage } from '@/lib/errors';
import { useCart } from '@/context/Cart';
import { useWishlist } from '@/context/Wishlist';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';
import { Stars, StarInput } from '@/components/Stars';
import { QtyStepper } from '@/components/QtyStepper';
import { Modal } from '@/components/Modal';
import { SizeGuide } from '@/components/SizeGuide';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { ProductRail } from '@/components/ProductRail';
import { Seo, breadcrumbLd } from '@/components/Seo';
import { PageLoader } from '@/components/Layout';
import { IconCheck, IconChevron, IconClose, IconDoc, IconHeart, IconPin, IconPlus, IconReturn, IconShare, IconShield, IconStar, IconTruck, IconZoom } from '@/components/Icons';
import { CareIcon } from '@/components/product/CareIcon';
import { cx, formatDate, genderLabel, getRecentlyViewed, pushRecentlyViewed } from '@/lib/util';
import { useSite } from '@/context/Settings';
import NotFound from './NotFound';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { BrandMark } from '@/components/media/BrandMark';

export default function ProductPage() {
  const { slug = '' } = useParams();
  const [product, setProduct] = useState<P | null | undefined>(undefined);
  const [variants, setVariants] = useState<ProductVariant[] | null>(null); // null = stock still loading
  useEffect(() => {
    let live = true;
    setProduct(undefined);
    setVariants(null);
    getProductBySlug(slug).then(async (p) => {
      if (!live) return;
      setProduct(p);
      if (p) { pushRecentlyViewed(p.id); setVariants(await getVariants(p.id, true)); }
    }).catch(() => live && setProduct(null));
    return () => { live = false; };
  }, [slug]);
  if (product === undefined) return <PageLoader />;
  if (product === null) return <NotFound />;
  return <ProductView key={product.id} p={product} variants={variants} />;
}

function ProductView({ p, variants: loaded }: { p: P; variants: ProductVariant[] | null }) {
  const stockLoading = loaded === null;
  const variants = loaded ?? [];
  const cart = useCart();
  const wl = useWishlist();
  const toast = useToast();
  const nav = useNavigate();
  const { categories, settings } = useSite();
  const [colour, setColour] = useState(p.colours[0]?.name ?? '');
  const [size, setSize] = useState<string | null>(p.sizes.length === 1 ? p.sizes[0] : null);
  const [qty, setQty] = useState(1);
  const [guide, setGuide] = useState(false);
  const [sizeError, setSizeError] = useState(false);
  const category = categories.find((c) => c.id === p.categoryId);

  const variantFor = (s: string) => variants.find((v) => v.colour === colour && v.size === s);
  const variant = size ? variantFor(size) : undefined;
  const stock = variant?.stock ?? 0;
  const colourStock = variants.filter((v) => v.colour === colour).reduce((s, v) => s + v.stock, 0);
  // Units of this exact size/colour already in the bag: never let the bag exceed live stock (or the 10-per-line cap).
  const inBag = variant ? cart.items.find((i) => i.variantId === variant.id)?.qty ?? 0 : 0;
  const addable = Math.max(0, Math.min(10, stock) - inBag);
  const maxedOut = Boolean(size && stock > 0 && addable <= 0);
  useEffect(() => { setQty((q) => Math.max(1, Math.min(q, addable || 1))); }, [addable]);
  const viewed = useRef('');
  useEffect(() => { if (viewed.current !== p.id) { viewed.current = p.id; trackViewItem(p); } }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Visual confirmation on the button itself (success green + tick for 1.6 s); the label and click handling stay the same.
  const [added, setAdded] = useState(false);
  const addedTimer = useRef(0);
  const flashAdded = () => { setAdded(true); clearTimeout(addedTimer.current); addedTimer.current = window.setTimeout(() => setAdded(false), 1600); };
  useEffect(() => () => clearTimeout(addedTimer.current), []);

  const add = (buyNow: boolean) => {
    if (!size || !variant) { setSizeError(true); return; }
    if (stock <= 0) return;
    if (addable <= 0) {
      if (buyNow) nav('/checkout');
      else toast(`Your bag already has the most we can sell you in ${size}.`, 'error');
      return;
    }
    cart.add({ productId: p.id, variantId: variant.id, qty: Math.min(qty, addable) });
    trackAddToCart(p, `${variant.colour} / ${variant.size}`, Math.min(qty, addable));
    if (buyNow) nav('/checkout');
    else { cart.setDrawerOpen(true); toast(`${p.name} added to your bag`, 'ok'); flashAdded(); }
  };

  const crumbs = [{ name: 'Home', path: '/' }, { name: genderLabel(p.gender), path: `/shop/${p.gender}` }, ...(category ? [{ name: category.name, path: `/shop/${p.gender}/${category.slug}` }] : []), { name: p.name, path: `/product/${p.slug}` }];
  const productLd = {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.sku, description: p.description,
    image: p.images.map((i) => (i.url.startsWith('http') ? i.url : `${SITE_URL}${i.url}`)), brand: { '@type': 'Brand', name: 'DATES' }, material: p.material,
    offers: { '@type': 'Offer', url: `${SITE_URL}/product/${p.slug}`, priceCurrency: 'INR', price: (effectivePrice(p) / 100).toFixed(2), availability: p.totalStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', itemCondition: 'https://schema.org/NewCondition' },
    ...(p.ratingCount ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.ratingAvg, reviewCount: p.ratingCount } } : {}),
  };

  const off = discountPercent(p);
  const spec = (re: RegExp) => p.specifications.find((x) => re.test(x.label))?.value;
  // Key highlights: only the product's own data (colour chosen, category, its specifications, the SKU of the size chosen)
  const highlights: [string, string][] = colour ? [['Colour', colour]] : [];
  if (category) highlights.push(['Category', category.name]);
  if (p.material && !spec(/^material$/i)) highlights.push(['Material', p.material]);
  for (const x of p.specifications) if (x.value) highlights.push([x.label, x.value]);
  if (variant) highlights.push(['SKU', variant.sku]);
  else if (!p.specifications.some((x) => /style code|sku/i.test(x.label))) highlights.push(['SKU', p.sku]);
  const share = async () => {
    const url = `${window.location.origin}/product/${p.slug}`;
    if (navigator.share) { try { await navigator.share({ title: `${p.name} · DATES`, url }); } catch { /* closed by the visitor */ } return; }
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Could not copy the link', 'error'); }
  };
  const days = settings.returnWindowDays;
  const freeOver = settings.freeShippingThreshold;
  const galleryRef = useStickyTop<HTMLDivElement>();
  const infoRef = useStickyTop<HTMLDivElement>();
  const head = 'text-[13px] font-semibold uppercase tracking-[0.14em]';

  return (
    <>
      <Seo title={p.seoTitle?.replace(/ · DATES$/, '') || `${p.name} · ${genderLabel(p.gender)}`} description={p.seoDescription || p.description.slice(0, 155)} path={`/product/${p.slug}`} image={p.images[0]?.url} type="product" jsonLd={[productLd, breadcrumbLd(crumbs)]} />
      <div className="container-x pt-5"><Breadcrumbs items={crumbs} /></div>
      <div className="container-x grid gap-8 pb-16 pt-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
        <div ref={galleryRef} className="pdp-sticky min-w-0"><Gallery p={p} colour={colour} /></div>
        <div ref={infoRef} className="pdp-sticky min-w-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="eyebrow">{genderLabel(p.gender)}{category ? ` · ${category.name}` : ''}</p>
              <h1 className="mt-2 text-[22px] font-normal leading-snug text-ink md:text-[26px]">{p.name}</h1>
            </div>
            <button type="button" onClick={share} aria-label="Share this product" title="Share"
              className="icon-btn grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line transition-colors hover:border-ink">
              <IconShare size={17} />
            </button>
          </div>
          {p.ratingCount > 0 && <a href="#reviews" className="mt-2 inline-flex"><Stars value={p.ratingAvg} count={p.ratingCount} /></a>}
          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[26px] font-semibold tabular-nums leading-none">{formatINR(effectivePrice(p))}</span>
            {off > 0 && (
              <>
                <span className="text-[15px] text-smoke">MRP <s aria-label={`Was ${formatINR(p.price)}`}>{formatINR(p.price)}</s></span>
                <span className="text-[15px] font-semibold text-ok">({off}% OFF)</span>
              </>
            )}
          </div>
          <p className="mt-1.5 text-[12px] text-smoke">Inclusive of all taxes</p>
          {p.isDemo && (
            <p className="mt-4 border border-line bg-bone px-3 py-2 text-[12px] leading-relaxed text-smoke" role="note">
              <strong className="font-semibold text-ink">Demo listing.</strong> The photos are DATES products; the price, sizes and stock are placeholder data for testing until the store confirms them.
            </p>
          )}
          <hr className="my-6 border-line" />

          <fieldset>
            <legend className={head}>Colour: <span className="font-normal normal-case tracking-normal text-ink">{colour}</span></legend>
            <div className="mt-3 flex flex-wrap gap-2.5">
              {p.colours.map((c) => (
                <button key={c.key} type="button" onClick={() => { setColour(c.name); setSize(p.sizes.length === 1 ? p.sizes[0] : null); }} aria-pressed={colour === c.name} aria-label={c.name} title={c.name}
                  className={cx('h-9 w-9 rounded-full border transition-transform duration-150 ease-luxe', colour === c.name ? 'ring-1 ring-ink ring-offset-2' : 'border-black/15 hover:scale-110')} style={{ background: c.hex }} />
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-7">
            <div className="flex items-center justify-between">
              <legend className={head}>Select size{size ? <>: <span className="font-normal normal-case tracking-normal text-ink">{size}</span></> : ''}</legend>
              <button type="button" className="text-[12px] font-semibold uppercase tracking-[0.14em] underline decoration-1 underline-offset-4 transition-colors hover:text-bronze" onClick={() => setGuide(true)}>Size guide</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-2 gap-y-2 sm:gap-x-2.5">
              {p.sizes.map((s) => {
                const v = variantFor(s);
                const out = !stockLoading && (!v || v.stock <= 0);
                const low = !out && v && v.stock <= 3;
                return (
                  <div key={s} className="flex min-w-[52px] flex-col items-center gap-1 sm:min-w-14">
                    <button type="button" onClick={() => { setSize(s); setSizeError(false); }} aria-pressed={size === s}
                      aria-label={`${s}${out ? ' — sold out' : v && v.stock <= 3 ? ` — only ${v.stock} left` : ''}`}
                      className={cx('pdp-size grid h-12 w-full min-w-[52px] place-items-center border px-3 text-[14px] font-medium sm:min-w-14',
                        size === s ? 'border-ink bg-ink text-white' : 'border-line bg-paper hover:border-ink', out && 'line-through decoration-1', out && size !== s && 'bg-bone/60 text-neutral-600')}>
                      {s}
                    </button>
                    <span aria-hidden className={cx('h-3.5 text-[10px] font-semibold uppercase leading-none tracking-[0.1em]', out ? 'text-smoke' : 'text-sale')}>
                      {out ? 'Sold out' : low ? `${v.stock} left` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
            {sizeError && <p role="alert" className="mt-2 text-[13px] text-sale">Please choose a size.</p>}
          </fieldset>

          <div className="mt-4 min-h-[22px] text-[13px]" aria-live="polite">
            {stockLoading ? <span className="text-smoke">Checking availability…</span>
              : colourStock <= 0 ? <span className="text-sale">Sold out in {colour}</span>
              : !size ? <span className="text-smoke">Select a size to see availability</span>
              : stock <= 0 ? <span className="text-sale">Sold out in {size}. Try another size or colour.</span>
              : maxedOut ? <span className="text-smoke">All {inBag} available in {size} {inBag === 1 ? 'is' : 'are'} in your bag</span>
              : stock <= 5 ? <span className="font-medium text-sale">Only {stock} left{inBag ? ` (${inBag} in your bag)` : ''} — order soon</span>
              : <span className="text-ok">In stock · ships from Ludhiana</span>}
          </div>

          <div className="mt-4 flex items-center gap-3">
            <QtyStepper value={qty} onChange={setQty} max={Math.max(1, addable)} />
            <button type="button" className="btn-dark h-12 flex-1" onClick={() => add(false)} data-state={added ? 'success' : undefined} disabled={stockLoading || Boolean(size && stock <= 0) || colourStock <= 0 || maxedOut}>
              {added && <IconCheck size={16} className="check-draw" />}
              {!stockLoading && size && stock <= 0 ? 'Sold out' : maxedOut ? 'In your bag' : 'Add to bag'}
            </button>
            <button type="button" onClick={() => { const on = wl.toggle(p.id); toast(on ? 'Saved to wishlist' : 'Removed from wishlist'); }} aria-pressed={wl.has(p.id)} aria-label={wl.has(p.id) ? 'Remove from wishlist' : 'Save to wishlist'} className="heart-btn grid h-12 w-12 shrink-0 place-items-center border border-line transition-colors hover:border-ink">
              <IconHeart filled={wl.has(p.id)} />
            </button>
          </div>
          <button type="button" className="btn-outline mt-3 h-12 w-full" onClick={() => add(true)} disabled={stockLoading || Boolean(size && stock <= 0) || colourStock <= 0}>Buy now</button>

          <PincodeCheck />

          <section className="mt-10" aria-labelledby="pdp-highlights">
            <h2 id="pdp-highlights" className={head}>Key highlights</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-8">
              {highlights.map(([k, v]) => (
                <div key={k} className="min-w-0 border-b border-line py-3">
                  <dt className="text-[12px] text-smoke">{k}</dt>
                  <dd className="mt-0.5 break-words text-[14px] font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {p.care.length > 0 && (
            <section className="mt-10" aria-labelledby="pdp-care">
              <h2 id="pdp-care" className={head}>Wash care</h2>
              <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {p.care.map((c) => (
                  <li key={c} className="flex flex-col items-center gap-2.5 border border-line bg-paper px-2 py-4 text-center text-[12px] leading-snug text-smoke">
                    <CareIcon text={c} className="text-ink" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-10" aria-labelledby="pdp-info">
            <h2 id="pdp-info" className={head}>Product information</h2>
            <div className="mt-3 border-t border-line">
              <InfoRow icon={<IconDoc size={20} />} title="Product description" sub="Details and highlights" open>
                <p className="whitespace-pre-line">{p.description}</p>
                {p.videoUrl && <p className="mt-3"><a href="#video" className="link">Watch the product video</a></p>}
              </InfoRow>
              <InfoRow icon={<IconTruck size={20} />} title={freeOver > 0 ? `Free shipping over ${formatINR(freeOver)}` : 'Free shipping'} sub="Delivered across India from Ludhiana">
                Orders are packed in Ludhiana within 1 working day. Standard delivery takes 3–7 working days; express and same-day options appear at checkout when a courier can serve your PIN code. Check your PIN code above for the courier's estimate.
              </InfoRow>
              <InfoRow icon={<IconReturn size={20} />} title={`${days}-day easy returns`} sub="Know about our return policy">
                Return unworn items with tags within {days} days of delivery — we arrange the pickup. <Link to="/help/returns" className="link">Returns policy</Link>
              </InfoRow>
              <InfoRow icon={<IconShield size={20} />} title="Secure payments" sub="UPI, cards, net banking or Cash on Delivery">
                Pay by UPI, card or net banking through Razorpay's secure checkout, or choose Cash on Delivery where it is available for your PIN code.
              </InfoRow>
              <a href="#reviews" className="group flex items-center gap-4 border-b border-line py-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center border border-line"><IconStar filled={false} size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium">Reviews{p.ratingCount > 0 ? ` ${p.ratingAvg.toFixed(1)}/5` : ''}</span>
                  <span className="mt-0.5 block text-[12px] text-smoke">{p.ratingCount > 0 ? `Based on ${p.ratingCount} customer review${p.ratingCount === 1 ? '' : 's'}` : 'No reviews yet: be the first to review it'}</span>
                </span>
                <IconChevron dir="right" size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-0.5" />
              </a>
            </div>
          </section>
        </div>
      </div>
      <Modal open={guide} onClose={() => setGuide(false)} title="Size guide" wide><div className="p-6"><SizeGuide gender={p.gender} /></div></Modal>
      <Reviews p={p} />
      <Related p={p} />
      <RecentlyViewed exclude={p.id} />
    </>
  );
}

/**
 * Sticky column (desktop) that also works when the column is taller than the window: it sticks 96 px below the top
 * when it fits, otherwise once its bottom reaches the bottom of the window (a negative `top`). Used on both columns of
 * the product page; only the shorter one can move, so the two always end together.
 */
function useStickyTop<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => el.style.setProperty('--sticky-top', `${Math.min(96, window.innerHeight - el.offsetHeight - 24)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    window.addEventListener('resize', set);
    return () => { ro.disconnect(); window.removeEventListener('resize', set); };
  }, []);
  return ref;
}

/**
 * The photos: every photo of the colour chosen (and the product video) on computers in equal portrait tiles, two
 * across; an odd number shows the first as a large photo beside two stacked ones (all in their own 4:5 shape, nothing
 * cropped or stretched), and a single photo is no taller than the window. Phones and tablets: a swipeable row with
 * dots. Hovering a photo with a mouse magnifies the spot under the pointer; clicking
 * opens it full screen (← / → for the other photos, Esc or a click to close).
 */
function Gallery({ p, colour }: { p: P; colour: string }) {
  const imgs = useMemo(() => { const forColour = p.images.filter((i) => i.colour === colour); return forColour.length ? forColour : p.images; }, [p.images, colour]);
  const slides = [...imgs.map((i) => ({ type: 'img' as const, ...i })), ...(p.videoUrl ? [{ type: 'video' as const, url: p.videoUrl, alt: `${p.name} video` }] : [])];
  const photos = slides.flatMap((s, k) => (s.type === 'img' ? [k] : []));
  const [zoom, setZoom] = useState<number | null>(null);
  const [lens, setLens] = useState<{ k: number; x: number; y: number } | null>(null);
  const [cur, setCur] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => { setCur(0); setZoom(null); rail.current?.scrollTo({ left: 0 }); }, [colour]);
  // phones and tablets: a row of photos (one at a time on phones, about one and a half on tablets)
  const slideW = () => { const el = rail.current; return (el?.firstElementChild as HTMLElement | null)?.offsetWidth || el?.clientWidth || 1; };
  const onScroll = () => { const el = rail.current; if (el) setCur(Math.round(el.scrollLeft / slideW())); };
  const goTo = (k: number) => rail.current?.scrollTo({ left: k * slideW(), behavior: 'smooth' });
  const step = (d: 1 | -1) => setZoom((z) => (z === null ? z : photos[(photos.indexOf(z) + d + photos.length) % photos.length]));
  useEffect(() => {
    if (zoom === null) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(null); if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const tag = p.newArrival ? 'New in' : p.bestSeller ? 'Best seller' : null;
  const shown = zoom !== null ? slides[zoom] : null;
  // computer layout (a six-column grid): pairs of equal tiles; an odd count starts with one large photo and two small
  const n = slides.length;
  const bento = n >= 3 && n % 2 === 1;
  const kind = (k: number) => (n === 1 ? 'single' : bento && k === 0 ? 'large' : bento && k < 3 ? 'small' : 'half');
  const tileCls = { single: 'md:mx-auto md:w-[min(58%,calc((100svh_-_9rem)*0.8))] lg:col-span-6 lg:w-[min(100%,calc((100svh_-_9rem)*0.8))]', large: 'md:w-[58%] lg:col-span-4 lg:row-span-2 lg:w-auto', small: 'md:w-[58%] lg:col-span-2 lg:w-auto', half: 'md:w-[58%] lg:col-span-3 lg:w-auto' };
  const sizes = {
    single: '(min-width: 1024px) 600px, (min-width: 768px) 58vw, 100vw',
    large: '(min-width: 1440px) 560px, (min-width: 1024px) 38vw, (min-width: 768px) 58vw, 100vw',
    small: '(min-width: 1440px) 280px, (min-width: 1024px) 19vw, (min-width: 768px) 58vw, 100vw',
    half: '(min-width: 1440px) 420px, (min-width: 1024px) 29vw, (min-width: 768px) 58vw, 100vw',
  };

  return (
    <div>
      <div ref={rail} onScroll={onScroll} role="region" aria-label="Product images"
        className="pdp-rail -mx-4 flex snap-x snap-mandatory overflow-x-auto sm:-mx-6 md:mx-0 md:gap-1.5 lg:grid lg:grid-cols-6 lg:overflow-visible">
        {slides.map((s, k) => (
          <div key={`${s.url}-${k}`} className={cx('relative w-full shrink-0 snap-start', tileCls[kind(k)])}>
            {s.type === 'video' ? (
              <video id="video" src={s.url} controls playsInline preload="metadata" className={cx('aspect-[4/5] w-full bg-ink object-cover', kind(k) === 'large' && 'lg:aspect-auto lg:h-full')} aria-label={s.alt} />
            ) : (
              <button type="button" className={cx('group relative block aspect-[4/5] w-full cursor-zoom-in overflow-hidden bg-bone', kind(k) === 'large' && 'lg:aspect-auto lg:h-full')} onClick={() => setZoom(k)} aria-label={`Zoom image ${k + 1}`}
                onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setLens({ k, x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }}
                onMouseLeave={() => setLens(null)}>
                <ResponsiveImage src={s.url} alt={s.alt} width={1200} height={1500} sizes={sizes[kind(k)]} priority={k < 2} className="h-full w-full object-cover" />
                <BrandMark src={s.url} />
                {lens?.k === k && <span aria-hidden className="pointer-events-none absolute inset-0 hidden lg:block" style={{ backgroundImage: `url(${s.url})`, backgroundSize: '220%', backgroundPosition: `${lens.x}% ${lens.y}%` }} />}
                <span aria-hidden className="absolute bottom-3 right-3 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-ink opacity-0 transition-opacity duration-200 group-hover:opacity-100 max-lg:hidden"><IconZoom size={17} /></span>
              </button>
            )}
            {/* outside the zoom button, so the button's visible text matches its name */}
            {k === 0 && tag && <span className="pointer-events-none absolute left-3 top-3 bg-paper/95 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-ink">{tag}</span>}
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="mt-3 flex justify-center lg:hidden">
          {slides.map((s, k) => (
            <button key={k} type="button" onClick={() => goTo(k)} aria-label={s.type === 'video' ? 'Product video' : `Image ${k + 1}`} aria-current={k === cur ? 'true' : undefined} className="grid h-7 w-7 place-items-center">
              <span aria-hidden className={cx('block h-1.5 w-1.5 rounded-full transition-colors', k === cur ? 'bg-ink' : 'bg-ink/25')} />
            </button>
          ))}
        </div>
      )}
      {shown?.type === 'img' && (
        <div className="fixed inset-0 z-[75] overflow-auto bg-paper" role="dialog" aria-modal="true" aria-label="Zoomed image" onClick={() => setZoom(null)}>
          <ResponsiveImage src={shown.url} alt={shown.alt} sizes="100vw" priority className="mx-auto w-full max-w-[1400px] cursor-zoom-out" />
          <button type="button" className="fixed right-5 top-5 inline-flex items-center gap-2 bg-ink px-4 py-2 text-[12px] uppercase tracking-[0.2em] text-white"><IconClose size={14} /> Close</button>
          {photos.length > 1 && (
            <>
              <button type="button" aria-label="Previous image" onClick={(e) => { e.stopPropagation(); step(-1); }} className="fixed left-4 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-ink/80 text-white"><IconChevron dir="left" size={18} /></button>
              <button type="button" aria-label="Next image" onClick={(e) => { e.stopPropagation(); step(1); }} className="fixed right-4 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-ink/80 text-white"><IconChevron dir="right" size={18} /></button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** A row of "Product information": an icon in a square, a title and a short line, opening with + to show the detail. */
function InfoRow({ icon, title, sub, children, open }: { icon: ReactNode; title: string; sub: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-b border-line">
      <summary className="flex cursor-pointer list-none items-center gap-4 py-4 [&::-webkit-details-marker]:hidden">
        <span className="grid h-11 w-11 shrink-0 place-items-center border border-line">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium">{title}</span>
          <span className="mt-0.5 block text-[12px] text-smoke">{sub}</span>
        </span>
        <span aria-hidden className="grid h-6 w-6 place-items-center transition-transform duration-200 ease-luxe group-open:rotate-45"><IconPlus size={18} /></span>
      </summary>
      <div className="pb-5 pl-[60px] text-[14px] leading-relaxed text-smoke">{children}</div>
    </details>
  );
}

function PincodeCheck() {
  const [pin, setPin] = useState(() => localStorage.getItem('dates.pincode') ?? '');
  const [res, setRes] = useState<Serviceability | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const check = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setRes(null);
    if (!PINCODE_RE.test(pin)) return setErr('Enter a valid 6-digit PIN code.');
    setBusy(true);
    try { setRes(await api.checkServiceability({ pincode: pin })); localStorage.setItem('dates.pincode', pin); }
    catch (e2) { setErr(errorMessage(e2)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={check} className="mt-9">
      <label htmlFor="pdp-pin" className="text-[13px] font-semibold uppercase tracking-[0.14em]">Check delivery</label>
      <div className="mt-3 flex h-12 items-center border border-line bg-paper transition-colors focus-within:border-ink focus-within:ring-1 focus-within:ring-ink">
        <IconPin size={18} className="ml-3.5 shrink-0 text-smoke" />
        <input id="pdp-pin" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="PIN code"
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-[14px] outline-none placeholder:text-smoke" />
        <button className="h-full px-4 text-[12px] font-semibold uppercase tracking-[0.16em] transition-colors hover:text-bronze disabled:opacity-50" disabled={busy} aria-busy={busy}>{busy ? '…' : 'Check'}</button>
      </div>
      <div aria-live="polite" className="mt-2 text-[13px]">
        {err && <p className="text-sale">{err}</p>}
        {res && !res.configured && <p className="text-smoke">{res.message}</p>}
        {res && res.configured && (res.serviceable
          ? <p className="text-ok">Delivers to {pin}{res.fastestDays != null ? ` in about ${res.fastestDays <= 1 ? '1 day' : `${res.fastestDays} days`}` : ''}{res.express ? ' · express available' : ''}{res.codAvailable === false ? ' · prepaid only' : ''}.</p>
          : <p className="text-sale">{res.message ?? 'Not serviceable yet.'}</p>)}
      </div>
    </form>
  );
}

function Reviews({ p }: { p: P }) {
  const { user } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [writing, setWriting] = useState(false);
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [err, setErr] = useState('');
  useEffect(() => { getApprovedReviews(p.id).then(setReviews).catch(() => setReviews([])); }, [p.id]);
  const dist = [5, 4, 3, 2, 1].map((s) => ({ s, n: reviews.filter((r) => r.rating === s).length }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!rating) return setErr('Please choose a star rating.');
    if (title.trim().length < 2 || body.trim().length < 10) return setErr('Please add a short title and at least 10 characters of review.');
    setState('busy');
    try { await api.submitReview({ productId: p.id, rating, title: title.trim(), body: body.trim() }); setState('done'); }
    catch (e2) { setErr(errorMessage(e2)); setState('idle'); }
  };

  return (
    <section id="reviews" className="border-t border-line py-16" aria-label="Customer reviews">
      <div className="container-x grid gap-12 lg:grid-cols-[320px_1fr]">
        <div>
          <h2 className="display text-3xl">Reviews</h2>
          {p.ratingCount > 0 ? (
            <div className="mt-5">
              <p className="display text-5xl">{p.ratingAvg.toFixed(1)}</p>
              <div className="mt-2"><Stars value={p.ratingAvg} count={p.ratingCount} size={16} /></div>
              <ul className="mt-6 space-y-1.5 text-[12px]">
                {dist.map(({ s, n }) => (
                  <li key={s} className="flex items-center gap-3"><span className="w-3">{s}</span><span className="h-1.5 flex-1 bg-line"><span className="block h-full bg-ink" style={{ width: `${reviews.length ? (n / reviews.length) * 100 : 0}%` }} /></span><span className="w-5 text-right text-smoke">{n}</span></li>
                ))}
              </ul>
            </div>
          ) : <p className="mt-4 text-smoke">No reviews yet.</p>}
          {state === 'done' ? <p className="mt-6 bg-bone p-4 text-[13px]">Thank you! Your review will appear once our team has approved it.</p>
            : user ? <button type="button" className="btn-outline mt-6 w-full" onClick={() => setWriting((w) => !w)}>Write a review</button>
            : <Link to={`/login?next=/product/${p.slug}%23reviews`} className="btn-outline mt-6 w-full">Sign in to review</Link>}
        </div>
        <div>
          {writing && state !== 'done' && (
            <form onSubmit={submit} className="mb-10 space-y-4 border border-line p-6">
              <div><span className="label">Your rating</span><StarInput value={rating} onChange={setRating} /></div>
              <div><label className="label" htmlFor="rv-title">Title</label><input id="rv-title" className="field" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div><label className="label" htmlFor="rv-body">Review</label><textarea id="rv-body" className="field-area" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} /></div>
              {err && <p role="alert" className="text-[13px] text-sale">{err}</p>}
              <p className="text-[12px] text-smoke">Reviews are moderated. A “Verified purchase” badge is added automatically if you have received this item.</p>
              <button className="btn-dark" disabled={state === 'busy'} aria-busy={state === 'busy'}>{state === 'busy' ? 'Submitting…' : 'Submit review'}</button>
            </form>
          )}
          <ul className="divide-y divide-line">
            {reviews.map((r) => (
              <li key={r.id} className="py-6">
                <div className="flex flex-wrap items-center gap-3"><Stars value={r.rating} /><p className="font-medium">{r.title}</p></div>
                <p className="mt-3 whitespace-pre-line text-[14px] leading-relaxed text-smoke">{r.body}</p>
                <p className="mt-3 text-[12px] text-smoke">{r.userName} · {formatDate(r.createdAt)}{r.verifiedPurchase && <span className="ml-2 font-medium text-ok">✓ Verified purchase</span>}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Related({ p }: { p: P }) {
  const [list, setList] = useState<P[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    listProducts({ kind: 'category', categoryId: p.categoryId }, 12)
      .then(async (same) => {
        let r = same.filter((x) => x.id !== p.id);
        if (r.length < 4) r = [...r, ...(await listProducts({ kind: 'gender', gender: p.gender }, 12)).filter((x) => x.id !== p.id && !r.some((y) => y.id === x.id))];
        setList(r.slice(0, 10));
      }).finally(() => setLoading(false));
  }, [p]);
  return <ProductRail title="You may also like" products={list} loading={loading} />;
}

function RecentlyViewed({ exclude }: { exclude: string }) {
  const [list, setList] = useState<P[]>([]);
  useEffect(() => {
    const ids = getRecentlyViewed().filter((id) => id !== exclude).slice(0, 10);
    if (ids.length) getProductsByIds(ids).then((ps) => setList(ids.map((id) => ps.find((x) => x.id === id)).filter((x): x is P => Boolean(x))));
  }, [exclude]);
  return <ProductRail title="Recently viewed" products={list} />;
}
