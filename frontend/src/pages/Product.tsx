import { useEffect, useMemo, useRef, useState } from 'react';
import { trackAddToCart, trackViewItem } from '@/lib/analytics';
import { Link, useNavigate, useParams } from 'react-router';
import type { Product as P, ProductVariant, Review } from '@shared';
import { effectivePrice, PINCODE_RE } from '@shared';
import { getApprovedReviews, getProductBySlug, getProductsByIds, getVariants, listProducts } from '@/lib/catalog';
import { api, type Serviceability } from '@/lib/api';
import { SITE_URL } from '@/lib/env';
import { errorMessage } from '@/lib/errors';
import { useCart } from '@/context/Cart';
import { useWishlist } from '@/context/Wishlist';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';
import { Price } from '@/components/Price';
import { Stars, StarInput } from '@/components/Stars';
import { QtyStepper } from '@/components/QtyStepper';
import { Modal } from '@/components/Modal';
import { SizeGuide } from '@/components/SizeGuide';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { ProductRail } from '@/components/ProductRail';
import { Seo, breadcrumbLd } from '@/components/Seo';
import { PageLoader } from '@/components/Layout';
import { IconCheck, IconHeart, IconPlay, IconReturn, IconShield, IconTruck, IconZoom, IconChevron } from '@/components/Icons';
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
  const { categories } = useSite();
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

  return (
    <>
      <Seo title={p.seoTitle?.replace(/ · DATES$/, '') || `${p.name} · ${genderLabel(p.gender)}`} description={p.seoDescription || p.description.slice(0, 155)} path={`/product/${p.slug}`} image={p.images[0]?.url} type="product" jsonLd={[productLd, breadcrumbLd(crumbs)]} />
      <div className="container-x pt-6"><Breadcrumbs items={crumbs} /></div>
      <div className="container-x grid gap-8 pb-16 pt-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-14">
        <Gallery p={p} colour={colour} />
        <div className="lg:sticky lg:top-24 lg:self-start">
          <p className="eyebrow">{genderLabel(p.gender)}{category ? ` · ${category.name}` : ''}</p>
          <h1 className="display mt-3 text-3xl leading-tight md:text-[40px]">{p.name}</h1>
          {p.isDemo && (
            <p className="mt-3 border border-line bg-bone px-3 py-2 text-[12px] leading-relaxed text-smoke" role="note">
              <strong className="font-semibold text-ink">Demo listing.</strong> The photos are DATES products; the price, sizes and stock are placeholder data for testing until the store confirms them.
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Price p={p} large />
            {p.ratingCount > 0 && <a href="#reviews"><Stars value={p.ratingAvg} count={p.ratingCount} /></a>}
          </div>
          <p className="mt-1 text-[12px] text-smoke">Inclusive of all taxes</p>

          <fieldset className="mt-8">
            <legend className="label">Colour: <span className="normal-case tracking-normal text-ink">{colour}</span></legend>
            <div className="mt-2 flex flex-wrap gap-2.5">
              {p.colours.map((c) => (
                <button key={c.key} type="button" onClick={() => { setColour(c.name); setSize(p.sizes.length === 1 ? p.sizes[0] : null); }} aria-pressed={colour === c.name} aria-label={c.name} title={c.name}
                  className={cx('h-9 w-9 rounded-full border transition-transform duration-150 ease-luxe', colour === c.name ? 'ring-1 ring-ink ring-offset-2' : 'border-black/15 hover:scale-110')} style={{ background: c.hex }} />
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-7">
            <div className="flex items-center justify-between">
              <legend className="label">Size{size ? <>: <span className="normal-case tracking-normal text-ink">{size}</span></> : ''}</legend>
              <button type="button" className="text-[12px] link" onClick={() => setGuide(true)}>Size guide</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {p.sizes.map((s) => {
                const v = variantFor(s);
                const out = !stockLoading && (!v || v.stock <= 0);
                return (
                  <button key={s} type="button" onClick={() => { setSize(s); setSizeError(false); }} aria-pressed={size === s}
                    aria-label={`${s}${out ? ' — sold out' : v && v.stock <= 3 ? ` — only ${v.stock} left` : ''}`}
                    className={cx('chip relative min-w-14', size === s ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink', out && 'text-neutral-500 line-through decoration-1')}>
                    {s}
                  </button>
                );
              })}
            </div>
            {sizeError && <p role="alert" className="mt-2 text-[13px] text-sale">Please choose a size.</p>}
          </fieldset>

          <div className="mt-5 min-h-[22px] text-[13px]" aria-live="polite">
            {stockLoading ? <span className="text-smoke">Checking availability…</span>
              : colourStock <= 0 ? <span className="text-sale">Sold out in {colour}</span>
              : !size ? <span className="text-smoke">Select a size to see availability</span>
              : stock <= 0 ? <span className="text-sale">Sold out in {size}. Try another size or colour.</span>
              : maxedOut ? <span className="text-smoke">All {inBag} available in {size} {inBag === 1 ? 'is' : 'are'} in your bag</span>
              : stock <= 5 ? <span className="font-medium text-sale">Only {stock} left{inBag ? ` (${inBag} in your bag)` : ''} — order soon</span>
              : <span className="text-ok">In stock · ships from Ludhiana</span>}
          </div>

          <div className="mt-5 flex items-center gap-3">
            <QtyStepper value={qty} onChange={setQty} max={Math.max(1, addable)} />
            <button type="button" className="btn-dark flex-1" onClick={() => add(false)} data-state={added ? 'success' : undefined} disabled={stockLoading || Boolean(size && stock <= 0) || colourStock <= 0 || maxedOut}>
              {added && <IconCheck size={16} className="check-draw" />}
              {!stockLoading && size && stock <= 0 ? 'Sold out' : maxedOut ? 'In your bag' : 'Add to bag'}
            </button>
            <button type="button" onClick={() => { const on = wl.toggle(p.id); toast(on ? 'Saved to wishlist' : 'Removed from wishlist'); }} aria-pressed={wl.has(p.id)} aria-label={wl.has(p.id) ? 'Remove from wishlist' : 'Save to wishlist'} className="heart-btn grid h-12 w-12 place-items-center border border-line transition-colors hover:border-ink">
              <IconHeart filled={wl.has(p.id)} />
            </button>
          </div>
          <button type="button" className="btn-outline mt-3 w-full" onClick={() => add(true)} disabled={stockLoading || Boolean(size && stock <= 0) || colourStock <= 0}>Buy now</button>

          <PincodeCheck />

          <ul className="mt-6 space-y-3 border-y border-line py-5 text-[13px]">
            <li className="flex gap-3"><IconTruck size={18} /> Free shipping over ₹1,999 · check your PIN code for the courier's delivery estimate</li>
            <li className="flex gap-3"><IconReturn size={18} /> Easy 15-day returns on unworn items</li>
            <li className="flex gap-3"><IconShield size={18} /> Secure payments: UPI, cards, net banking or Cash on Delivery</li>
          </ul>

          <div className="mt-2 divide-y divide-line border-b border-line">
            <Accordion title="Description" open><p className="whitespace-pre-line leading-relaxed text-smoke">{p.description}</p>
              {p.videoUrl && <p className="mt-3"><a href="#video" className="link">Watch the product video</a></p>}</Accordion>
            <Accordion title="Specifications">
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
                <dt className="text-smoke">SKU</dt><dd>{variant?.sku ?? p.sku}</dd>
                {p.specifications.map((s) => <div key={s.label} className="contents"><dt className="text-smoke">{s.label}</dt><dd>{s.value}</dd></div>)}
              </dl>
            </Accordion>
            <Accordion title="Material & care"><p className="mb-3">{p.material}</p><ul className="list-disc space-y-1 pl-5 text-smoke">{p.care.map((c) => <li key={c}>{c}</li>)}</ul></Accordion>
            <Accordion title="Delivery & returns"><p className="text-smoke">Orders are packed in Ludhiana within 1 working day. Standard delivery takes 3–7 working days; express and same-day options appear at checkout when a courier can serve your PIN code. Return unworn items with tags within 15 days of delivery — we arrange the pickup. <Link to="/help/returns" className="link">Returns policy</Link></p></Accordion>
          </div>
        </div>
      </div>
      <Modal open={guide} onClose={() => setGuide(false)} title="Size guide" wide><div className="p-6"><SizeGuide gender={p.gender} /></div></Modal>
      <Reviews p={p} />
      <Related p={p} />
      <RecentlyViewed exclude={p.id} />
    </>
  );
}

function Gallery({ p, colour }: { p: P; colour: string }) {
  const imgs = useMemo(() => { const forColour = p.images.filter((i) => i.colour === colour); return forColour.length ? forColour : p.images; }, [p.images, colour]);
  const slides = [...imgs.map((i) => ({ type: 'img' as const, ...i })), ...(p.videoUrl ? [{ type: 'video' as const, url: p.videoUrl, alt: `${p.name} video` }] : [])];
  const [i, setI] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [lens, setLens] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => setI(0), [colour]);
  const cur = slides[Math.min(i, slides.length - 1)];
  const touch = useRef(0);

  return (
    <div className="grid gap-3 md:grid-cols-[72px_1fr]">
      <div className="order-2 flex gap-2 overflow-x-auto md:order-1 md:flex-col" role="tablist" aria-label="Product images">
        {slides.map((s, k) => (
          <button key={k} type="button" role="tab" aria-selected={k === i} aria-label={s.type === 'video' ? 'Play video' : `Image ${k + 1}`} onClick={() => setI(k)}
            className={cx('relative w-16 shrink-0 bg-bone md:w-full', k === i ? 'outline outline-1 outline-ink' : 'opacity-70 hover:opacity-100')}>
            {s.type === 'img' ? <ResponsiveImage src={s.url} alt="" sizes="72px" className="aspect-[4/5] w-full object-cover" /> : <span className="grid aspect-[4/5] place-items-center bg-ink text-white"><IconPlay size={18} /></span>}
          </button>
        ))}
      </div>
      <div className="relative order-1 md:order-2"
        onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 50) setI((k) => (k + (dx < 0 ? 1 : -1) + slides.length) % slides.length); }}>
        {cur?.type === 'video' ? (
          <video id="video" src={cur.url} controls playsInline className="aspect-[4/5] w-full bg-ink object-cover" aria-label={cur.alt} />
        ) : cur ? (
          <button type="button" className="relative block aspect-[4/5] w-full cursor-zoom-in overflow-hidden bg-bone" onClick={() => setLightbox(true)} aria-label="Zoom image"
            onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setLens({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }}
            onMouseLeave={() => setLens(null)}>
            <ResponsiveImage src={cur.url} alt={cur.alt} width={1200} height={1500} sizes="(min-width: 1024px) 55vw, 100vw" priority className="h-full w-full object-cover" />
            <BrandMark src={cur.url} />
            {lens && <span aria-hidden className="pointer-events-none absolute inset-0 hidden md:block" style={{ backgroundImage: `url(${cur.url})`, backgroundSize: '220%', backgroundPosition: `${lens.x}% ${lens.y}%` }} />}
            <span className="absolute bottom-3 right-3 grid h-10 w-10 place-items-center rounded-full bg-white/90"><IconZoom size={18} /></span>
          </button>
        ) : null}
        {slides.length > 1 && (
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5 md:hidden">{slides.map((_, k) => <span key={k} className={cx('h-1.5 w-1.5 rounded-full', k === i ? 'bg-ink' : 'bg-ink/25')} />)}</div>
        )}
      </div>
      {lightbox && cur?.type === 'img' && (
        <div className="fixed inset-0 z-[75] overflow-auto bg-paper" role="dialog" aria-modal="true" aria-label="Zoomed image" onClick={() => setLightbox(false)}>
          <ResponsiveImage src={cur.url} alt={cur.alt} sizes="100vw" priority className="mx-auto w-full max-w-[1400px] cursor-zoom-out" />
          <button type="button" className="fixed right-5 top-5 bg-ink px-4 py-2 text-[12px] uppercase tracking-[0.2em] text-white">Close</button>
        </div>
      )}
    </div>
  );
}

function Accordion({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group py-1 text-[14px]">
      <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-[12px] font-semibold uppercase tracking-[0.2em]">
        {title}<span className="transition group-open:rotate-180"><IconChevron dir="down" size={16} /></span>
      </summary>
      <div className="pb-5">{children}</div>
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
    <form onSubmit={check} className="mt-6">
      <label htmlFor="pdp-pin" className="label">Check delivery</label>
      <div className="flex">
        <input id="pdp-pin" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="PIN code" className="field h-11" />
        <button className="btn-outline btn-sm h-11 border-l-0" disabled={busy} aria-busy={busy}>{busy ? '…' : 'Check'}</button>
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
