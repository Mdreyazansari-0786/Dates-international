import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { effectivePrice, formatINR, type Product } from '@shared';
import { HERO_SLIDE_MS, HERO_TAGLINE } from '@/config/heroSlides';
import { heroSlides, useHomeCampaigns, type HeroSlide } from '@/lib/campaigns';
import { getProductsBySlugs } from '@/lib/catalog';
import { finePointer, reducedMotion } from '@/lib/prefs';
import { IconArrow, IconChevron } from '@/components/Icons';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { cx } from '@/lib/util';

/**
 * Homepage hero: the DATES campaigns (built in: config/heroSlides.ts; edited in Admin → Settings), each a full-height spread of two on-model photos of real
 * catalogue garments. Desktop: copy on the left (about a third), the photo spread on the right (about two thirds of the
 * hero, edge to edge). Tablet: the two photos side by side, copy below. Phone: the first photo, copy below. The copy
 * never sits on a photo, so it never covers a face or a garment.
 *
 * Motion (CSS in index.css, section "Hero carousel"): the incoming photos slide in from the side they come from while
 * their frames open and the images settle from a slight zoom (≈0.95 s, the second photo 90 ms after the first); the
 * outgoing photos fade and drift the other way; the copy enters in a short stagger (label, headline words, text,
 * buttons). Depth: on a mouse the spread drifts a few pixels with the pointer; it also drifts slowly as the page scrolls.
 *
 * Behaviour:
 * - plays automatically, HERO_SLIDE_MS (6 s) per campaign, with a progress line in the active indicator
 * - pauses while the mouse is over it, while keyboard focus is inside it and while the tab is hidden; the Pause button
 *   stops it until Play is pressed (WCAG 2.2.2)
 * - previous / next buttons, one numbered indicator per campaign, ← / → keys, and swipe on touch screens
 * - reduced motion: it starts paused and campaigns change with a plain cross-fade (no movement)
 * - every campaign's copy sits in the same grid cell, so the hero never changes height (no layout shift); hidden
 *   campaigns are inert and aria-hidden, and the change is announced politely only while it is paused
 * - "In this look" reads the garments from the live catalogue: current name and price, linked to the product page
 * - one campaign only: no controls and no autoplay
 *
 * Until the store settings say which campaigns to show (see useHomeCampaigns), the hero keeps its exact size with the
 * photos and copy hidden, so the old campaign is never shown and swapped, and nothing below it moves.
 */
const pad = (n: number) => String(n).padStart(2, '0');

export function Hero() {
  const { ready, campaigns } = useHomeCampaigns();
  const slides = useMemo(() => heroSlides(campaigns), [campaigns]);
  // a new set of campaigns (e.g. the admin changed them since this visitor's last visit) starts the carousel afresh
  const key = useMemo(() => `${ready ? 'on' : 'wait'}:${JSON.stringify(slides)}`, [ready, slides]);
  return <HeroCarousel key={key} slides={slides} pending={!ready} />;
}

function HeroCarousel({ slides, pending }: { slides: HeroSlide[]; pending: boolean }) {
  const n = slides.length;
  const many = n > 1;
  const [index, setIndex] = useState(0);
  const [prev, setPrev] = useState(-1);
  const [dir, setDir] = useState<1 | -1>(1);
  const [still] = useState(() => reducedMotion());
  const [playing, setPlaying] = useState(() => !reducedMotion() && many);
  const [hover, setHover] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const [hidden, setHidden] = useState(false);
  const running = playing && !hover && !focusIn && !hidden && !pending;

  const current = useRef(0);
  const dirRef = useRef<1 | -1>(1);
  const go = useCallback((to: number, d: 1 | -1) => {
    const next = ((to % n) + n) % n;
    if (next === current.current) return;
    const from = current.current;
    current.current = next;
    const commit = () => { setPrev(from); setIndex(next); };
    if (d !== dirRef.current) {
      // Direction changed: let the waiting photos move to their new side first (two frames), so the incoming ones
      // slide in from the correct edge.
      dirRef.current = d;
      setDir(d);
      requestAnimationFrame(() => requestAnimationFrame(commit));
    } else commit();
  }, [n]);
  const next = useCallback(() => go(current.current + 1, 1), [go]);
  const back = useCallback(() => go(current.current - 1, -1), [go]);

  // Autoplay with pause/resume: the time already spent on a campaign is kept across pauses.
  const spent = useRef({ index: 0, ms: 0 });
  useEffect(() => {
    if (!running) return;
    if (spent.current.index !== index) spent.current = { index, ms: 0 };
    const start = performance.now();
    const t = window.setTimeout(next, Math.max(0, HERO_SLIDE_MS - spent.current.ms));
    return () => {
      window.clearTimeout(t);
      if (spent.current.index === index) spent.current.ms += performance.now() - start;
    };
  }, [running, index, next]);

  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // The garments in the photos, from the live catalogue (one query for all ten, just after the first paint).
  const [products, setProducts] = useState<Map<string, Product> | null>(null);
  useEffect(() => {
    let live = true;
    const slugs = [...new Set(slides.flatMap((s) => s.looks.map((l) => l.slug)).filter(Boolean))];
    if (pending || !slugs.length) return;
    const t = window.setTimeout(() => {
      getProductsBySlugs(slugs)
        .then((list) => { if (live) setProducts(new Map(list.map((p) => [p.slug, p]))); })
        .catch(() => { if (live) setProducts(new Map()); });
    }, 300);
    return () => { live = false; window.clearTimeout(t); };
  }, [slides, pending]);

  // Only the first campaign's photos are in the page at load; the other four join once the page is idle (or as soon as
  // the visitor changes campaign), so the first photo is not competing with eight hidden ones for the network and CPU.
  const [allPhotos, setAllPhotos] = useState(false);
  useEffect(() => {
    if (allPhotos) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    let idle = 0;
    const later = () => { idle = w.requestIdleCallback ? w.requestIdleCallback(() => setAllPhotos(true), { timeout: 2500 }) : window.setTimeout(() => setAllPhotos(true), 1200); };
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
    return () => { window.removeEventListener('load', later); if (w.cancelIdleCallback) w.cancelIdleCallback(idle); window.clearTimeout(idle); };
  }, [allPhotos]);
  useEffect(() => { if (index !== 0) setAllPhotos(true); }, [index]);

  // Pointer depth (mouse only): CSS variables + a CSS transition on `translate` do the smoothing, no animation loop.
  const section = useRef<HTMLElement>(null);
  const frame = useRef(0);
  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || still || !finePointer()) return;
    const el = section.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => { el.style.setProperty('--hx', x.toFixed(3)); el.style.setProperty('--hy', y.toFixed(3)); });
  };
  const onLeave = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') setHover(false);
    cancelAnimationFrame(frame.current);
    section.current?.style.setProperty('--hx', '0');
    section.current?.style.setProperty('--hy', '0');
  };

  // Swipe on touch screens (the section allows vertical page scrolling: touch-action pan-y).
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: PointerEvent<HTMLElement>) => { if (e.pointerType !== 'mouse') touch.current = { x: e.clientX, y: e.clientY }; };
  const onUp = (e: PointerEvent<HTMLElement>) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) { if (dx < 0) next(); else back(); }
  };

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
  };
  const onFocus = () => setFocusIn(true);
  const onBlur = (e: FocusEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusIn(false); };

  const slide = slides[index];
  const state = (i: number) => (i === index ? 'active' : i === prev ? 'leaving' : 'waiting');

  return (
    <section
      ref={section}
      aria-roledescription="carousel"
      aria-label="DATES campaigns"
      aria-busy={pending || undefined}
      data-dir={dir}
      className="hero-c bg-lux-beige relative overflow-hidden pt-[72px] text-ink"
      style={{ '--d': dir } as CSSProperties}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(true); }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerCancel={() => { touch.current = null; }}
      onKeyDown={onKey}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <h1 className="sr-only">DATES. Feel free: premium fashion for men, women and kids.</h1>

      <div className="hero-grid relative grid lg:grid-cols-[clamp(360px,34vw,540px)_minmax(0,1fr)]">
        {/* The photo spread: first on phones and tablets, the right-hand two thirds on desktop */}
        <div className="relative lg:order-2 lg:h-full">
          <div className="hero-spread grid grid-cols-1 gap-[3px] md:grid-cols-2 lg:h-full">
            {[0, 1].map((p) => (
              <div key={p} className={cx('relative aspect-[4/5] overflow-hidden bg-bone lg:aspect-auto lg:h-full', p === 1 && 'hidden md:block')}>
                <div className="hero-depth-far absolute inset-0">
                  <div className="hs-drift absolute">
                    {slides.map((s, i) => {
                      const look = s.looks[p];
                      return (
                        <div key={s.id} className="hs-img absolute inset-0" data-state={state(i)} aria-hidden={i !== index} style={{ '--p': p } as CSSProperties}>
                          {!pending && (allPhotos || i === index) && (
                            // the second photo is lazy: on phones its panel is hidden, and hidden lazy images are never downloaded
                            <ResponsiveImage src={look.image.src} alt={i === index ? look.image.alt : ''} priority={i === 0 && p === 0}
                              width={864} height={1080}
                              sizes={p === 0 ? '(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw' : '(min-width: 1024px) 33vw, 50vw'}
                              style={{ objectPosition: look.image.position }} className="h-full w-full object-cover" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                {/* campaign number in the photo's top corner, away from faces and garments */}
                {p === 1 && many && !pending && (
                  <span aria-hidden key={slide.id} className="hs-worn pointer-events-none absolute right-4 top-4 text-[11px] font-semibold tabular-nums tracking-[0.3em] text-white [text-shadow:0_1px_8px_rgb(0_0_0/0.45)]">
                    {slide.number} / {pad(n)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Copy and controls */}
        <div className="relative flex flex-col justify-between gap-8 px-4 pb-8 pt-7 sm:px-6 md:pb-10 md:pt-9 lg:order-1 lg:py-10 lg:pl-10 lg:pr-8 xl:pl-14 xl:pr-12 2xl:pl-20">
          {/* the DATES crest, very faint, behind the copy */}
          <img aria-hidden src="/brand/dates-badge-512.webp" alt="" width={512} height={512} decoding="async"
            className="hero-depth-near pointer-events-none absolute -left-52 top-1/2 hidden w-[460px] -translate-y-1/2 select-none opacity-[0.035] lg:block" />

          <div className={cx('relative grid lg:my-auto', pending && 'invisible')}>
            {slides.map((s, i) => {
              const on = i === index;
              const words = s.headline.split(/\s+/);
              return (
                <div key={on ? `${s.id}-on` : `${s.id}-off`} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}: ${s.collection}`}
                  aria-hidden={!on} inert={!on}
                  className={cx('[grid-area:1/1]', on ? 'hs-copy' : i === prev ? 'hs-copy-out' : 'invisible opacity-0')}>
                  <p className="hs-in flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.3em] text-bronze" style={{ '--i': 0 } as CSSProperties}>
                    <span className="tabular-nums">{s.number}</span><span aria-hidden className="h-px w-8 bg-champagne" />{s.collection}
                  </p>
                  <h2 className={cx('hero-head mt-4 lg:mt-5', s.headline.length > 30
                    ? 'text-[clamp(30px,8.4vw,44px)] lg:text-[clamp(30px,2.7vw,48px)]' // a longer headline (edited in admin) is set smaller
                    : 'text-[clamp(36px,10vw,52px)] lg:text-[clamp(34px,3.4vw,60px)]')}>
                    {words.map((w, wi) => (
                      <span key={wi} className="inline-block overflow-hidden pb-[0.06em] align-bottom">
                        <span className="hs-word inline-block" style={{ '--i': wi } as CSSProperties}>{w}{wi < words.length - 1 ? '\u00a0' : ''}</span>
                      </span>
                    ))}
                  </h2>
                  <p className="hs-in mt-4 max-w-md text-[15px] leading-relaxed text-smoke sm:text-[16px] lg:mt-5 lg:text-[17px]" style={{ '--i': 2 } as CSSProperties}>{s.text}</p>
                  <p className="hs-in mt-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.34em] text-ink" style={{ '--i': 3 } as CSSProperties}>
                    <img src="/brand/dates-badge-64.png" srcSet="/brand/dates-badge-128.webp 2x" alt="" width={22} height={22} className="h-[22px] w-[22px]" />
                    {HERO_TAGLINE}
                  </p>
                  <div className="hs-in mt-6 grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 sm:flex sm:flex-wrap sm:gap-3 lg:mt-7 lg:grid lg:max-w-[300px] lg:grid-cols-1" style={{ '--i': 4 } as CSSProperties}>
                    <Link to={s.cta.href} className="btn-dark group !px-5 sm:!px-7">
                      {s.cta.label}
                      <IconArrow size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
                    </Link>
                    <Link to={s.secondary.href} className="btn-outline !px-5 sm:!px-7">{s.secondary.label}</Link>
                  </div>
                  <InThisLook slide={s} products={products} />
                </div>
              );
            })}
          </div>

          {/* Controls */}
          {many && <div className={cx('relative flex items-center gap-2 sm:gap-3', pending && 'invisible')}>
            <button type="button" onClick={back} aria-label="Previous campaign" className="hs-ctl"><IconChevron dir="left" size={18} /></button>
            <ol className="flex items-center" aria-label="Choose a campaign">
              {slides.map((s, i) => (
                <li key={s.id}>
                  <button type="button" onClick={() => go(i, i > current.current ? 1 : -1)} aria-label={`${s.number} ${s.collection}`} aria-current={i === index ? 'true' : undefined}
                    className="group flex h-11 w-9 flex-col items-center justify-center gap-1.5 px-1 sm:w-11">
                    <span className={cx('text-[10px] font-semibold tabular-nums tracking-[0.12em] transition-colors duration-300', i === index ? 'text-ink' : 'text-smoke group-hover:text-ink')}>{s.number}</span>
                    <span className="relative block h-[2px] w-full overflow-hidden bg-ink/15">
                      {i === index && (
                        <span key={`${s.id}-${index}`} className="hs-progress absolute inset-0 origin-left bg-ink"
                          style={{ animationDuration: `${HERO_SLIDE_MS}ms`, animationPlayState: running ? 'running' : 'paused' }} data-playing={playing ? '' : undefined} />
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" onClick={next} aria-label="Next campaign" className="hs-ctl"><IconChevron dir="right" size={18} /></button>
            <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause campaigns' : 'Play campaigns'} aria-pressed={!playing} className="hs-ctl ml-auto">
              {playing
                ? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5v14l11-7L8 5Z" /></svg>}
            </button>
          </div>}
        </div>
      </div>

      {/* announced only while paused (a moving carousel that talks over the page is worse than silence) */}
      {many && !pending && <p className="sr-only" aria-live={running ? 'off' : 'polite'} aria-atomic="true">{`Campaign ${index + 1} of ${n}: ${slide.collection}. ${slide.headline}`}</p>}
    </section>
  );
}

/** The garments in the spread, read from the catalogue: name and current price, linked to the product page. Until the
 *  catalogue answers (or if a product is no longer published) it shows the name only, linked to a catalogue search. */
function InThisLook({ slide, products }: { slide: HeroSlide; products: Map<string, Product> | null }) {
  // a photo without a named garment is left out, and a garment named on both photos is listed once
  const looks = slide.looks.map((l, i) => ({ l, i })).filter(({ l }) => l.slug || l.name)
    .filter(({ l, i }, _, all) => all.findIndex((x) => (x.l.slug || x.l.name) === (l.slug || l.name)) === all.findIndex((x) => x.i === i));
  if (!looks.length) return null;
  // phones show photo 1 only: if only photo 2 names a garment, the list is for larger screens too
  return (
    <div className={cx('hs-in mt-6 lg:mt-8', looks.every(({ i }) => i === 1) && 'hidden md:block')} style={{ '--i': 5 } as CSSProperties}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-smoke">In this look</p>
      <ul className="mt-2 grid gap-1 text-[13px]">
        {looks.map(({ l, i }) => {
          const p = l.slug ? products?.get(l.slug) : undefined;
          return (
            <li key={i} className={cx(i === 1 && 'hidden md:block')}>
              <Link to={p ? `/product/${p.slug}` : `/search?q=${encodeURIComponent(l.name)}`} className="inline-flex min-h-6 items-center gap-2">
                <span className="hover-line font-medium">{p?.name ?? l.name}</span>
                {p && <span className="tabular-nums text-smoke">{formatINR(effectivePrice(p))}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
