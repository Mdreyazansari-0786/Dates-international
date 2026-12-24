import { useCallback, useEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { HERO_SLIDES, HERO_SLIDE_MS } from '@/config/heroSlides';
import { finePointer, reducedMotion } from '@/lib/prefs';
import { IconArrow, IconChevron } from '@/components/Icons';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { cx } from '@/lib/util';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Homepage hero: a five-slide DATES campaign carousel in an editorial split layout (copy on the left, the on-model
 * photo in an arched frame on the right; stacked, photo first, on phones and tablets). Slides: config/heroSlides.ts.
 *
 * Motion (CSS in index.css, section "Hero carousel"): the incoming photo slides in from the side it comes from while
 * its frame opens and the image settles from a slight zoom (≈1 s); the outgoing photo fades and drifts the other way;
 * the copy enters in a short stagger (label, headline words, text, buttons). Depth: on a mouse the photo and the gold
 * frame drift a few pixels apart with the pointer, and the photo drifts slowly as the page scrolls.
 *
 * Behaviour:
 * - plays automatically, HERO_SLIDE_MS per slide, with a progress line in the active indicator
 * - pauses while the mouse is over it, while keyboard focus is inside it and while the tab is hidden; the Pause button
 *   stops it until Play is pressed (WCAG 2.2.2)
 * - previous / next buttons, one indicator per slide, ← / → keys, and swipe on touch screens
 * - reduced motion: it starts paused and slides change with a plain crossfade (no movement)
 * - every slide's copy sits in the same grid cell, so the hero never changes height between slides (no layout shift);
 *   hidden slides are inert and aria-hidden, and the change is announced politely only while it is paused
 */
export function Hero() {
  const slides = HERO_SLIDES;
  const n = slides.length;
  const [index, setIndex] = useState(0);
  const [prev, setPrev] = useState(-1);
  const [dir, setDir] = useState<1 | -1>(1);
  const [still] = useState(() => reducedMotion());
  const [playing, setPlaying] = useState(() => !reducedMotion());
  const [hover, setHover] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const [hidden, setHidden] = useState(false);
  const running = playing && !hover && !focusIn && !hidden;

  const current = useRef(0);
  const dirRef = useRef<1 | -1>(1);
  const go = useCallback((to: number, d: 1 | -1) => {
    const next = ((to % n) + n) % n;
    if (next === current.current) return;
    const from = current.current;
    current.current = next;
    const commit = () => { setPrev(from); setIndex(next); };
    if (d !== dirRef.current) {
      // Direction changed: let the waiting photos move to their new side first (two frames), so the incoming one slides
      // in from the correct edge.
      dirRef.current = d;
      setDir(d);
      requestAnimationFrame(() => requestAnimationFrame(commit));
    } else commit();
  }, [n]);
  const next = useCallback(() => go(current.current + 1, 1), [go]);
  const back = useCallback(() => go(current.current - 1, -1), [go]);

  // Autoplay with pause/resume: the time already spent on a slide is kept across pauses.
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

  return (
    <section
      ref={section}
      aria-roledescription="carousel"
      aria-label="DATES collections"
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
      {/* depth: the DATES crest, very faint, behind the copy */}
      <img aria-hidden src="/brand/dates-badge-512.webp" alt="" width={512} height={512} decoding="async"
        className="hero-depth-near pointer-events-none absolute -left-40 top-24 hidden w-[520px] select-none opacity-[0.035] lg:block" />

      <div className="container-x relative grid items-center gap-7 pb-8 pt-3 md:gap-9 md:pb-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12 lg:pb-14 lg:pt-6">
        {/* Photo: first on phones and tablets, on the right on desktop */}
        <div className="relative mx-auto w-full max-w-[460px] lg:order-2 lg:ml-auto lg:mr-0 lg:w-auto lg:max-w-none">
          <div className="relative lg:h-[min(calc(100svh-12rem),740px)] lg:min-h-[500px] lg:aspect-[4/5]">
            {/* the gold frame, offset behind the photo (moves with the pointer, nearer than the photo) */}
            <div aria-hidden className="hero-depth-near hs-arch absolute -bottom-3 -right-3 left-3 top-3 border border-champagne/70 md:-bottom-4 md:-right-4 md:left-4 md:top-4" />
            <div className="hs-arch relative aspect-[20/21] overflow-hidden sm:aspect-[5/6] bg-bone shadow-[0_50px_90px_-50px_rgb(48_39_31/0.7)] lg:aspect-auto lg:h-full">
              <div className="hero-depth-far absolute inset-0">
                <div className="hs-drift absolute">
                  {slides.map((s, i) => (
                    <div key={s.id} className="hs-img absolute inset-0" data-state={i === index ? 'active' : i === prev ? 'leaving' : 'waiting'} aria-hidden={i !== index}>
                      <ResponsiveImage src={s.image.src} alt={i === index ? s.image.alt : ''} priority={i === 0}
                        sizes="(min-width: 1024px) 42vw, (min-width: 768px) 460px, 92vw" style={{ objectPosition: s.image.position }}
                        className="h-full w-full object-cover" />
                    </div>
                  ))}
                </div>
              </div>
              {/* what the model is wearing: the catalogue name, linked to a catalogue search */}
              <div key={slide.id} className="hs-worn absolute bottom-3 left-3 right-3 flex sm:bottom-4 sm:left-4 sm:right-auto">
                <Link to={`/search?q=${encodeURIComponent(slide.worn)}`} aria-label={`Worn here: ${slide.worn}. Find it in the shop`}
                  className="glass inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[11px] font-medium tracking-[0.06em] text-ink sm:text-[12px]">
                  <span className="h-1.5 w-1.5 rotate-45 bg-champagne" />Worn here: <span className="font-semibold">{slide.worn}</span>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Copy */}
        <div className="relative lg:order-1">
          <div className="grid">
            {slides.map((s, i) => {
              const on = i === index;
              const words = s.headline.split(/\s+/);
              return (
                <div key={on ? `${s.id}-on` : `${s.id}-off`} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}: ${s.collection}`}
                  aria-hidden={!on} inert={!on}
                  className={cx('[grid-area:1/1]', on ? 'hs-copy' : i === prev ? 'hs-copy-out' : 'invisible opacity-0')}>
                  <p className="hs-in kicker" style={{ '--i': 0 } as CSSProperties}>{s.collection}</p>
                  <h2 className="display mt-4 text-[38px] leading-[1.04] sm:text-[52px] lg:mt-5 lg:text-[clamp(52px,5.4vw,82px)] lg:leading-[1]">
                    {words.map((w, wi) => (
                      <span key={wi} className="inline-block overflow-hidden pb-[0.1em] align-bottom">
                        <span className="hs-word inline-block" style={{ '--i': wi } as CSSProperties}>{w}{wi < words.length - 1 ? '\u00a0' : ''}</span>
                      </span>
                    ))}
                  </h2>
                  <p className="hs-in mt-4 max-w-md text-[16px] leading-relaxed text-smoke lg:mt-5 lg:text-[18px]" style={{ '--i': 2 } as CSSProperties}>{s.text}</p>
                  <p className="hs-in mt-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.34em] text-bronze lg:mt-6" style={{ '--i': 3 } as CSSProperties}>
                    <span aria-hidden className="h-px w-10 bg-champagne" />DATES <span aria-hidden className="text-champagne">—</span> Feel Free
                  </p>
                  <div className="hs-in mt-6 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:gap-3 lg:mt-8" style={{ '--i': 4 } as CSSProperties}>
                    <Link to={s.shop.href} className="btn-dark group !px-4 sm:!px-7">
                      {s.shop.label}
                      <IconArrow size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
                    </Link>
                    <Link to={s.explore.href} className="btn-outline !px-4 sm:!px-7">{s.explore.label}</Link>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Controls */}
          <div className="mt-7 flex items-center gap-2 sm:gap-3 lg:mt-12">
            <button type="button" onClick={back} aria-label="Previous slide" className="hs-ctl"><IconChevron dir="left" size={18} /></button>
            <ol className="flex items-center" aria-label="Choose a slide">
              {slides.map((s, i) => (
                <li key={s.id}>
                  <button type="button" onClick={() => go(i, i > current.current ? 1 : -1)} aria-label={`Slide ${i + 1}: ${s.collection}`} aria-current={i === index ? 'true' : undefined}
                    className="group grid h-10 place-items-center px-1.5">
                    <span className={cx('hs-dot relative block h-[2px] overflow-hidden rounded-full bg-ink/15 transition-[width,background-color] duration-500 ease-luxe group-hover:bg-ink/35', i === index ? 'w-10 sm:w-12' : 'w-5 sm:w-6')}>
                      {i === index && (
                        <span key={`${s.id}-${index}`} className="hs-progress absolute inset-0 origin-left bg-espresso"
                          style={{ animationDuration: `${HERO_SLIDE_MS}ms`, animationPlayState: running ? 'running' : 'paused' }} data-playing={playing ? '' : undefined} />
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" onClick={next} aria-label="Next slide" className="hs-ctl"><IconChevron dir="right" size={18} /></button>
            <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} aria-pressed={!playing} className="hs-ctl">
              {playing
                ? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5v14l11-7L8 5Z" /></svg>}
            </button>
            <span className="ml-auto text-[12px] tabular-nums tracking-[0.2em] text-smoke" aria-hidden>{pad(index + 1)} <span className="text-champagne-dark">/</span> {pad(n)}</span>
          </div>
        </div>
      </div>

      {/* announced only while paused (a moving carousel that talks over the page is worse than silence) */}
      <p className="sr-only" aria-live={running ? 'off' : 'polite'} aria-atomic="true">{`Slide ${index + 1} of ${n}: ${slide.headline}`}</p>
    </section>
  );
}
