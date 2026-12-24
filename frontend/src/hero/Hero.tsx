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
 * Homepage hero: the DATES campaigns (built in: config/heroSlides.ts; edited in Admin → Settings) as a full-width
 * banner carousel on a dark stage, below the navbar.
 *
 * Desktop: the campaign's two on-model photos fill the right of the banner, edge to edge, fading into a dark backdrop
 * made from the first photo (blurred and darkened, so the banner reads as one picture). On the left, in widely spaced
 * capitals: the headline as a small line and the campaign label large ("THE FINER SIDE OF / WINTER"), then the text,
 * the two buttons and the garments worn. Tablet: the two photos side by side; phone: the first photo. On both, the copy
 * starts over the faded bottom of the photos and continues on the dark stage, so it never covers a face.
 * Small square indicators, previous / next and pause sit at the bottom right.
 *
 * Motion (CSS in index.css, section "Hero campaigns"): the incoming campaign wipes in from the side it comes from while
 * its photos settle from a slight zoom; the copy enters in a short stagger (headline, label words, text, buttons).
 * Reduced motion: a plain cross-fade, nothing moves.
 *
 * Behaviour:
 * - changes campaign automatically every HERO_SLIDE_MS (5.5 s)
 * - pauses only while keyboard focus is inside it, while the tab is hidden, or after Pause is pressed (WCAG 2.2.2);
 *   hovering with the mouse or clicking an indicator does not stop it
 * - previous / next buttons, one indicator per campaign, ← / → keys, and swipe on touch screens
 * - reduced motion: it starts paused (Play starts it) and campaigns change with a plain cross-fade (no movement)
 * - every campaign's copy sits in the same grid cell, so the banner never changes height (no layout shift); hidden
 *   campaigns are inert and aria-hidden, and the change is announced politely only while it is paused
 * - "In this look" reads the garments from the live catalogue: current name and price, linked to the product page
 * - one campaign only: no controls and no autoplay
 *
 * Until the store settings say which campaigns to show (see useHomeCampaigns), the banner keeps its exact size with the
 * photos and copy hidden, so the old campaign is never shown and swapped, and nothing below it moves.
 */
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
  const [focusIn, setFocusIn] = useState(false);
  const [hidden, setHidden] = useState(false);
  const running = playing && !focusIn && !hidden && !pending;

  const current = useRef(0); // the campaign asked for last
  const shown = useRef(0); // the campaign on screen
  const dirRef = useRef<1 | -1>(1);
  const raf = useRef(0);
  const go = useCallback((to: number, d: 1 | -1) => {
    const next = ((to % n) + n) % n;
    if (next === current.current) return;
    current.current = next;
    // a change still waiting for its frames is replaced by this one (fast key presses end on the last one asked for)
    cancelAnimationFrame(raf.current);
    const commit = () => {
      raf.current = 0;
      const from = shown.current;
      if (from === next) return;
      shown.current = next;
      setPrev(from);
      setIndex(next);
    };
    if (d !== dirRef.current) {
      // Direction changed: let the waiting campaigns move to their new side first (two frames), so the incoming one
      // wipes in from the correct edge.
      dirRef.current = d;
      setDir(d);
      raf.current = requestAnimationFrame(() => { raf.current = requestAnimationFrame(commit); });
    } else commit();
  }, [n]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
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

  // The garments in the photos, from the live catalogue (one query for all of them, just after the first paint).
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

  // Only the first campaign's photos are in the page at load; the others join once the page is idle (or as soon as
  // the visitor changes campaign), so the first photo is not competing with hidden ones for the network and CPU.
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
  const onLeave = () => {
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
  // Keyboard focus pauses it (someone tabbing to a button must not have it change under them). Focus from a click or
  // tap (an indicator, an arrow) does not: the carousel keeps changing on its own.
  const onFocus = (e: FocusEvent<HTMLElement>) => { if ((e.target as HTMLElement).matches?.(':focus-visible')) setFocusIn(true); };
  const onBlur = (e: FocusEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusIn(false); };

  const slide = slides[index];
  const state = (i: number) => (i === index ? 'active' : i === prev ? 'leaving' : 'waiting');
  const sizes = (p: number) => (p === 0 ? '(min-width: 1024px) 30vw, (min-width: 768px) 50vw, 100vw' : '(min-width: 1024px) 30vw, 50vw');

  return (
    <section
      ref={section}
      aria-roledescription="carousel"
      aria-label="DATES campaigns"
      aria-busy={pending || undefined}
      data-dir={dir}
      className="hero-c relative pt-[72px]"
      style={{ '--d': dir } as CSSProperties}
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

      <div className="hero-banner relative isolate flex flex-col overflow-hidden text-white lg:block">
        {/* Desktop backdrop: the first photo, blurred and darkened across the whole banner (decorative) */}
        <div aria-hidden className="absolute inset-0 -z-10 hidden lg:block">
          {slides.map((s, i) => (
            <div key={s.id} className="hs-img absolute inset-0" data-state={state(i)}>
              {!pending && (allPhotos || i === index) && (
                <ResponsiveImage src={s.looks[0].image.src} alt="" width={864} height={1080} sizes={sizes(0)}
                  style={{ objectPosition: s.looks[0].image.position }} className="hb-blur h-full w-full object-cover" />
              )}
            </div>
          ))}
          <div className="hb-shade absolute inset-0" />
        </div>

        {/* The photo spread: on top on phones and tablets, the right of the banner on desktop */}
        <div className="hb-photos relative aspect-[4/5] md:aspect-[8/5] lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto">
          <div className="hb-spread grid h-full grid-cols-1 gap-[2px] md:grid-cols-2">
            {[0, 1].map((p) => (
              <div key={p} className={cx('relative h-full overflow-hidden', p === 1 && 'hidden md:block')}>
                <div className="hero-depth-far absolute inset-0">
                  <div className="hs-drift absolute">
                    {slides.map((s, i) => {
                      const look = s.looks[p];
                      return (
                        <div key={s.id} className="hs-img absolute inset-0" data-state={state(i)} aria-hidden={i !== index} style={{ '--p': p } as CSSProperties}>
                          {!pending && (allPhotos || i === index) && (
                            // the second photo is lazy: on phones its panel is hidden, and hidden lazy images are never downloaded
                            <ResponsiveImage src={look.image.src} alt={i === index ? look.image.alt : ''} priority={i === 0 && p === 0}
                              width={864} height={1080} sizes={sizes(p)}
                              style={{ objectPosition: look.image.position }} className="h-full w-full object-cover" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {/* phones and tablets: the bottom of the photos fades into the dark stage, under the start of the copy */}
          <div aria-hidden className="hb-fade pointer-events-none absolute inset-0 lg:hidden" />
        </div>

        {/* Copy */}
        <div className="hb-copy relative z-10 -mt-20 px-5 pb-6 sm:px-8 md:-mt-24 md:px-10 md:pb-8 lg:mt-0 lg:flex lg:flex-col lg:justify-center lg:py-16 lg:pl-12 lg:pr-10 xl:pl-16 2xl:pl-24">
          <div className={cx('hb-copy-in relative grid', pending && 'invisible')}>
            {slides.map((s, i) => {
              const on = i === index;
              const words = s.collection.split(/\s+/).filter(Boolean);
              const chars = Math.max(3, ...words.map((w) => w.length));
              return (
                <div key={on ? `${s.id}-on` : `${s.id}-off`} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}: ${s.collection}`}
                  aria-hidden={!on} inert={!on}
                  className={cx('[grid-area:1/1]', on ? 'hs-copy' : i === prev ? 'hs-copy-out' : 'invisible opacity-0')}>
                  <h2>
                    <span className="hb-kicker hs-in block" style={{ '--i': 0 } as CSSProperties}>{s.headline}</span>
                    {words.length > 0 && (
                      <span className="hb-title mt-3 block lg:mt-5" style={{ '--chars': chars } as CSSProperties}>
                        {words.map((w, wi) => (
                          <span key={wi} className="inline-block overflow-hidden pb-[0.04em] align-bottom">
                            <span className="hs-word inline-block" style={{ '--i': wi + 1 } as CSSProperties}>{w}{wi < words.length - 1 ? '\u00a0' : ''}</span>
                          </span>
                        ))}
                      </span>
                    )}
                  </h2>
                  {s.text && <p className="hs-in mt-5 max-w-md text-[14px] leading-relaxed text-white/75 sm:text-[15px] lg:mt-6 lg:text-[16px]" style={{ '--i': 2 } as CSSProperties}>{s.text}</p>}
                  <div className="hs-in mt-6 flex flex-wrap gap-2.5 sm:gap-3 lg:mt-8" style={{ '--i': 3 } as CSSProperties}>
                    <Link to={s.cta.href} data-cta="main" className="btn-light group !px-6 sm:!px-8">
                      {s.cta.label}
                      <IconArrow size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
                    </Link>
                    <Link to={s.secondary.href} data-cta="second" className="btn-ghost-light !px-6 sm:!px-8">{s.secondary.label}</Link>
                  </div>
                  <InThisLook slide={s} products={products} />
                </div>
              );
            })}
          </div>
        </div>

        {/* the DATES crest and tagline, bottom left on desktop */}
        <p className={cx('pointer-events-none absolute bottom-7 left-12 z-10 hidden items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.34em] text-white/60 lg:flex xl:left-16 2xl:left-24', pending && 'invisible')}>
          <img src="/brand/dates-badge-64.png" srcSet="/brand/dates-badge-128.webp 2x" alt="" width={20} height={20} className="h-5 w-5" />
          {HERO_TAGLINE}
        </p>

        {/* Controls: bottom right */}
        {many && (
          <div className={cx('relative z-10 flex justify-end px-5 pb-5 sm:px-8 md:px-10 lg:absolute lg:bottom-6 lg:right-6 lg:p-0', pending && 'invisible')}>
            <div className="flex items-center gap-0.5 rounded-full bg-black/40 p-1 backdrop-blur-md">
              <button type="button" onClick={back} aria-label="Previous campaign" className="hb-btn"><IconChevron dir="left" size={16} /></button>
              <ol className="flex items-center" aria-label="Choose a campaign">
                {slides.map((s, i) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => go(i, i > current.current ? 1 : -1)} aria-label={`${s.number} ${s.collection}`} aria-current={i === index ? 'true' : undefined}
                      className="hb-dot group grid h-9 w-6 place-items-center">
                      <span aria-hidden className={cx('block h-2 w-2 transition-[background-color,transform] duration-300', i === index ? 'scale-110 bg-white' : 'bg-white/40 group-hover:bg-white/80')} />
                    </button>
                  </li>
                ))}
              </ol>
              <button type="button" onClick={next} aria-label="Next campaign" className="hb-btn"><IconChevron dir="right" size={16} /></button>
              <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause campaigns' : 'Play campaigns'} aria-pressed={!playing} className="hb-btn">
                {playing
                  ? <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                  : <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5v14l11-7L8 5Z" /></svg>}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* announced only while paused (a moving carousel that talks over the page is worse than silence) */}
      {many && !pending && <p className="sr-only" aria-live={running ? 'off' : 'polite'} aria-atomic="true">{`Campaign ${index + 1} of ${n}: ${slide.collection}. ${slide.headline}`}</p>}
    </section>
  );
}

/** The garments in the photos, read from the catalogue: name and current price, linked to the product page. Until the
 *  catalogue answers (or if a product is no longer published) it shows the name only, linked to a catalogue search. */
function InThisLook({ slide, products }: { slide: HeroSlide; products: Map<string, Product> | null }) {
  // a photo without a named garment is left out, and a garment named on both photos is listed once
  const looks = slide.looks.map((l, i) => ({ l, i })).filter(({ l }) => l.slug || l.name)
    .filter(({ l, i }, _, all) => all.findIndex((x) => (x.l.slug || x.l.name) === (l.slug || l.name)) === all.findIndex((x) => x.i === i));
  if (!looks.length) return null;
  // phones show photo 1 only: if only photo 2 names a garment, the list is for larger screens too
  return (
    <div className={cx('hs-in mt-6 lg:mt-9', looks.every(({ i }) => i === 1) && 'hidden md:block')} style={{ '--i': 4 } as CSSProperties}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-white/55">In this look</p>
      <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
        {looks.map(({ l, i }) => {
          const p = l.slug ? products?.get(l.slug) : undefined;
          return (
            <li key={i} className={cx(i === 1 && 'hidden md:block')}>
              <Link to={p ? `/product/${p.slug}` : `/search?q=${encodeURIComponent(l.name)}`} className="inline-flex min-h-6 items-center gap-2">
                <span className="hover-line font-medium text-white">{p?.name ?? l.name}</span>
                {p && <span className="tabular-nums text-white/60">{formatINR(effectivePrice(p))}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
