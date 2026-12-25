import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { effectivePrice, formatINR, type CampaignLook, type Product } from '@shared';
import { HERO_SLIDE_MS, HERO_TAGLINE } from '@/config/heroSlides';
import { heroSlides, useHomeCampaigns, type HeroSlide } from '@/lib/campaigns';
import { getProductsBySlugs } from '@/lib/catalog';
import { finePointer, reducedMotion } from '@/lib/prefs';
import { IconArrow, IconChevron } from '@/components/Icons';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { cx } from '@/lib/util';

/**
 * Homepage hero: the DATES campaigns (built in: config/heroSlides.ts; edited in Admin → Settings) as a full-width
 * banner carousel on a dark stage, below the navbar. One photo per campaign (its first look; the second look stays in
 * the saved campaign as a spare, see the admin editor).
 *
 * Tablet and desktop: the photo fills the right of the banner in its own 4:5 shape (so faces and coats are not
 * cropped), its left edge melting into a backdrop made from the same photo, blurred and darkened, so the banner reads as
 * one picture. On the left: a gold rule and the headline as a small line in spaced capitals, the campaign label large
 * in the editorial serif (first words in white, the last word in gold italic on its own line: "DATES / Signature"),
 * then the text and the two buttons. A "Shop the look" card on the photo shows the garment worn, read live from the
 * catalogue (photo, name, current price). Phone: the photo on top, fading into the stage where the copy starts, so the
 * copy never covers a face.
 * Controls (bottom left): "01 / 05", one thin line per campaign that fills while it is shown, previous / next and pause.
 *
 * Motion (CSS in index.css, section "Hero campaigns"): the incoming campaign cross-fades in with a gentle wipe from the
 * side it comes from; its photo then pulls back slowly from a slight zoom for as long as it is shown. The headline
 * drops in from above, the label rises from below word by word (the gold word catching a light), then the text, the
 * buttons and the card rise in. Reduced motion (for example Windows with "Animation effects" off): the same, gentler:
 * a plain cross-fade and short fades for the copy, no zoom.
 *
 * Behaviour:
 * - changes campaign automatically every HERO_SLIDE_MS (5.5 s), in every motion mode, round and round
 * - pauses only while keyboard focus is inside it, while the tab is hidden, or after Pause is pressed (WCAG 2.2.2);
 *   hovering with the mouse or clicking an indicator does not stop it
 * - previous / next buttons, one indicator per campaign, ← / → keys, and swipe on touch screens
 * - every campaign's copy sits in the same grid cell, so the banner never changes height (no layout shift); hidden
 *   campaigns are inert and aria-hidden, and the change is announced politely only while it is paused
 * - "Shop the look" reads the garment from the live catalogue: current name and price, linked to the product page
 * - one campaign only: no controls and no autoplay
 *
 * Until the store settings say which campaigns to show (see useHomeCampaigns), the banner keeps its exact size with the
 * photo and copy hidden, so the old campaign is never shown and swapped, and nothing below it moves.
 */
/**
 * Width of the campaign label's longest word in em, in the hero's serif (Playfair Display) with a small margin, so the
 * CSS can size the label to fit its column (index.css, .hb-title). The last word is italic (narrower lower case).
 */
function labelWidth(words: string[]) {
  const em = (w: string, italic: boolean) => [...w].reduce((sum, ch) =>
    sum + (/[A-Z]/.test(ch) ? (/[MW]/.test(ch) ? 0.9 : 0.66) : /[a-z]/.test(ch) ? (/[mw]/.test(ch) ? 0.9 : italic ? 0.45 : 0.48) : /[0-9]/.test(ch) ? 0.56 : 0.36), 0);
  const widest = Math.max(2.4, ...words.map((w, i) => em(w, i === words.length - 1)));
  return (widest * 1.04 + 0.2).toFixed(2);
}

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
  const [still] = useState(() => reducedMotion()); // reduced motion: no pointer depth (the carousel still plays)
  const [playing, setPlaying] = useState(many);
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

  // The active line fills over HERO_SLIDE_MS (CSS). When Play resumes a campaign, the line starts where the time left off.
  const startSpent = useMemo(() => (spent.current.index === index ? spent.current.ms : 0), [index, playing]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // The garments in the photos, from the live catalogue (one query for all of them, just after the first paint).
  const [products, setProducts] = useState<Map<string, Product> | null>(null);
  useEffect(() => {
    let live = true;
    const slugs = [...new Set(slides.map((s) => s.looks[0].slug).filter(Boolean))];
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
  const sizes = '(min-width: 1536px) 700px, (min-width: 768px) 44vw, 100vw';
  const pad = (k: number) => String(k).padStart(2, '0');

  return (
    <section
      ref={section}
      aria-roledescription="carousel"
      aria-label="DATES campaigns"
      aria-busy={pending || undefined}
      data-dir={dir}
      data-auto={playing ? '' : undefined}
      data-hold={playing && !running ? '' : undefined}
      className="hero-c relative pt-[72px]"
      style={{ '--d': dir, '--hb-ms': `${HERO_SLIDE_MS}ms` } as CSSProperties}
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

      <div className="hero-banner relative isolate flex flex-col overflow-hidden text-white md:block">
        {/* Tablet and desktop backdrop: the photo, blurred and darkened across the whole banner (decorative) */}
        <div aria-hidden className="absolute inset-0 -z-10 hidden md:block">
          {slides.map((s, i) => (
            <div key={s.id} className="hs-img absolute inset-0" data-state={state(i)}>
              {!pending && (allPhotos || i === index) && (
                <ResponsiveImage src={s.looks[0].image.src} alt="" width={864} height={1080} sizes={sizes}
                  style={{ objectPosition: s.looks[0].image.position }} className="hb-blur h-full w-full object-cover" />
              )}
            </div>
          ))}
          <div className="hb-shade absolute inset-0" />
        </div>

        {/* The photo: on top on phones, the right of the banner on tablets and computers */}
        <div className="hb-photo relative aspect-[4/5] md:absolute md:inset-y-0 md:right-0 md:aspect-auto">
          <div className="hb-frame relative h-full overflow-hidden">
            <div className="hero-depth-far absolute inset-0">
              <div className="hs-drift absolute">
                {slides.map((s, i) => {
                  const look = s.looks[0];
                  return (
                    <div key={s.id} className="hs-img absolute inset-0" data-state={state(i)} aria-hidden={i !== index}>
                      <div className="hb-kb absolute inset-0">
                        {!pending && (allPhotos || i === index) && (
                          <ResponsiveImage src={look.image.src} alt={i === index ? look.image.alt : ''} priority={i === 0}
                            width={864} height={1080} sizes={sizes}
                            style={{ objectPosition: look.image.position }} className="h-full w-full object-cover" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          {/* phones: the bottom of the photo fades into the dark stage, under the start of the copy */}
          <div aria-hidden className="hb-fade pointer-events-none absolute inset-0 md:hidden" />
          {/* tablets and computers: the garment worn, on the photo */}
          {!pending && <ShopTheLook key={slide.id} look={slide.looks[0]} products={products} className="hb-look-in bm absolute bottom-5 right-5 z-10 hidden max-w-[calc(100%-2.5rem)] md:flex lg:bottom-7 lg:right-7" />}
        </div>

        {/* Copy */}
        <div className="hb-copy relative z-10 -mt-20 px-5 pb-6 sm:px-8 md:mt-0 md:flex md:flex-col md:justify-center md:pb-24 md:pl-10 md:pr-8 md:pt-16 lg:pl-12 lg:pr-10 xl:pl-16 2xl:pl-24">
          <div className={cx('hb-copy-in relative grid', pending && 'invisible')}>
            {slides.map((s, i) => {
              const on = i === index;
              const words = s.collection.split(/\s+/).filter(Boolean);
              const lead = words.slice(0, -1);
              const last = words[words.length - 1];
              const word = (w: string, wi: number, gold: boolean) => (
                <span key={wi} className="hb-mask">
                  <span className={cx('hs-word bm inline-block', gold && 'hb-gild')} style={{ '--i': wi } as CSSProperties}>{w}{wi < words.length - 1 ? '\u00a0' : ''}</span>
                </span>
              );
              return (
                <div key={on ? `${s.id}-on` : `${s.id}-off`} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}: ${s.collection}`}
                  aria-hidden={!on} inert={!on}
                  className={cx('[grid-area:1/1]', on ? 'hs-copy' : i === prev ? 'hs-copy-out bm' : 'invisible opacity-0')}>
                  <h2>
                    <span className="hb-kicker block">
                      <span className="hb-mask-k">
                        <span className="hs-kick bm block"><span aria-hidden className="hb-rule bm" />{s.headline}</span>
                      </span>
                    </span>
                    {last && (
                      <span className="hb-title mt-3 block lg:mt-4" style={{ '--hb-u': labelWidth(words) } as CSSProperties}>
                        {lead.length > 0 && <span className="block">{lead.map((w, wi) => word(w, wi, false))}</span>}
                        <span className="block">{word(last, lead.length, true)}</span>
                      </span>
                    )}
                  </h2>
                  {s.text && <p className="hs-in bm mt-5 max-w-md text-[14px] leading-relaxed text-white/75 sm:text-[15px] lg:mt-6 lg:text-[16px]" style={{ '--i': 0 } as CSSProperties}>{s.text}</p>}
                  <div className="hs-in bm mt-6 flex flex-wrap gap-2.5 sm:gap-3 lg:mt-8" style={{ '--i': 1 } as CSSProperties}>
                    <Link to={s.cta.href} data-cta="main" className="btn-light group !px-6 sm:!px-8">
                      {s.cta.label}
                      <IconArrow size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
                    </Link>
                    <Link to={s.secondary.href} data-cta="second" className="btn-ghost-light !px-6 sm:!px-8">{s.secondary.label}</Link>
                  </div>
                  {/* phones: the garment worn, under the buttons */}
                  <ShopTheLook look={s.looks[0]} products={products} className="hs-in bm mt-6 flex md:hidden" style={{ '--i': 2 } as CSSProperties} />
                </div>
              );
            })}
          </div>
        </div>

        {/* the DATES crest and tagline, top left on desktop */}
        <p className={cx('pointer-events-none absolute left-12 top-8 z-10 hidden items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.34em] text-white/55 lg:flex xl:left-16 2xl:left-24', pending && 'invisible')}>
          <img src="/brand/dates-badge-64.png" srcSet="/brand/dates-badge-128.webp 2x" alt="" width={20} height={20} className="h-5 w-5" />
          {HERO_TAGLINE}
        </p>

        {/* Controls: under the copy on phones, bottom left on tablets and computers */}
        {many && (
          <div className={cx('relative z-10 flex items-center gap-3 px-5 pb-5 sm:px-8 md:absolute md:bottom-6 md:left-10 md:p-0 lg:bottom-7 lg:left-12 xl:left-16 2xl:left-24', pending && 'invisible')}>
            <p aria-hidden className="whitespace-nowrap text-[12px] font-medium tabular-nums tracking-[0.18em]">
              <span>{pad(index + 1)}</span><span className="text-white/45"> / {pad(n)}</span>
            </p>
            <ol className="flex items-center" aria-label="Choose a campaign">
              {slides.map((s, i) => (
                <li key={s.id}>
                  <button type="button" onClick={() => go(i, i > current.current ? 1 : -1)} aria-label={`${s.number} ${s.collection}`} aria-current={i === index ? 'true' : undefined}
                    className="hb-dot grid h-9 w-8 place-items-center">
                    <span aria-hidden className="hb-line"><span className="hb-fill bm" style={i === index ? { animationDelay: `${-startSpent}ms` } : undefined} /></span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="ml-auto flex items-center gap-0.5 md:ml-1">
              <button type="button" onClick={back} aria-label="Previous campaign" className="hb-btn"><IconChevron dir="left" size={16} /></button>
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

/** The garment worn in the campaign photo, read from the catalogue: its photo, name and current price, linked to the
 *  product page. If the product is no longer published it shows the name only, linked to a catalogue search; until the
 *  catalogue answers (a moment after the first paint) it shows nothing, so a name is never swapped for another. */
function ShopTheLook({ look, products, className, style }: { look: CampaignLook; products: Map<string, Product> | null; className?: string; style?: CSSProperties }) {
  if (!look.slug && !look.name) return null;
  if (look.slug && !products) return null;
  const p = look.slug ? products?.get(look.slug) : undefined;
  if (!p && !look.name) return null;
  const thumb = p?.images[0]?.url;
  return (
    <Link to={p ? `/product/${p.slug}` : `/search?q=${encodeURIComponent(look.name)}`} style={style}
      className={cx('hb-look group w-fit items-center gap-3 border border-white/15 bg-black/45 p-2 pr-4 text-white backdrop-blur-md', !thumb && 'pl-4', className)}>
      {thumb && (
        <span className="block h-14 w-11 shrink-0 overflow-hidden bg-white/10">
          <ResponsiveImage src={thumb} alt="" sizes="44px" className="h-full w-full object-cover" />
        </span>
      )}
      <span className="min-w-0">
        <span className="block text-[10px] font-semibold uppercase tracking-[0.28em] text-white/60">Shop the look</span>
        <span className="mt-0.5 block truncate text-[13px] font-medium">{p?.name ?? look.name}</span>
        {p && <span className="block text-[13px] tabular-nums text-white/75">{formatINR(effectivePrice(p))}</span>}
      </span>
      <IconArrow size={16} className="ml-2 shrink-0 transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
    </Link>
  );
}
