import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { useSite } from '@/context/Settings';
import { HERO_VIDEO } from '@/config/imageAssets';
import { finePointer, reducedMotion } from '@/lib/prefs';
import { IconArrow } from '@/components/Icons';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';

import { afterLoad } from '@/lib/idle';

const SHOP = [
  { to: '/shop/men', label: 'Shop Men' },
  { to: '/shop/women', label: 'Shop Women' },
  { to: '/shop/kids', label: 'Shop Kids' },
];

/**
 * Cinematic hero: the DATES campaign film (owner-supplied) as a full-bleed banner that plays continuously.
 * - muted, looping, playsInline, no controls; the poster is shown until the first frame is ready, then crossfades in
 * - if the browser blocks autoplay (e.g. iOS Low Power Mode) the poster stays and the film starts on the first tap or scroll
 * - it plays continuously: this page never pauses it, and if the browser pauses or stalls it, it is restarted
 * - the film plays for everyone, including visitors with "reduce motion" switched on (the owner's decision: the film is
 *   the brand's main content); for them only the decorative extras are switched off (depth drift, scroll drift, entrance)
 * - smaller 540p encode on narrow screens or Save-Data
 * - framing (measured on the film's frames): the models stand at 42–56 % of the frame width with heads near the top,
 *   so the crop keeps the top (heads) on very wide screens, and on desktop the film is drawn 14 % wider than the
 *   section, anchored left, which moves the models right of centre, beside the headline instead of behind it
 * - performance: the poster is a responsive AVIF/WebP image loaded first (it is the largest element on screen);
 *   the film itself is only requested after the page has loaded (lib/idle.ts), so it never delays first paint
 * - entrance and scroll drift are CSS animations (index.css: .hero-word, .hero-fade, .hero-media)
 */
export function Hero() {
  const { settings } = useSite();
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  // Media set in Admin → Content overrides the bundled campaign film; a missing mobile encode falls back to the desktop one.
  const hero = settings.hero;
  const desktop = hero.videoUrl || HERO_VIDEO.desktop;
  const mobile = hero.mobileVideoUrl || (hero.videoUrl ? hero.videoUrl : HERO_VIDEO.mobile);
  const poster = hero.posterUrl || HERO_VIDEO.poster;
  const [small] = useState(() => {
    if (typeof window === 'undefined') return false;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    return Boolean(saveData || window.matchMedia('(max-width: 767px)').matches);
  });
  // Decorative pointer depth is off under reduced motion; the film itself always plays.
  const [still] = useState(() => typeof window !== 'undefined' && reducedMotion());
  const src = small ? mobile : desktop;
  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  // The film starts downloading on the first interaction or shortly after load; the poster covers until then.
  useEffect(() => afterLoad(() => setVideoSrc(src), 1500), [src]);

  // Keep the film running at all times: it is never paused by this page. Browsers may pause a muted video on their own
  // (background tab, power saving, a decoding stall), so it is restarted whenever that happens and the page is visible.
  useEffect(() => {
    const v = video.current;
    if (!v || !videoSrc) return;
    // Autoplay is only allowed while muted: set it as a property and an attribute (React does not render the attribute,
    // and some Safari versions check it).
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute('muted', '');
    const tryPlay = () => { if (!document.hidden && v.paused) v.play().catch(() => {}); };
    const onVis = () => tryPlay();
    // Some browsers stop at the end instead of looping a stream that is still buffering: jump back to the start.
    const onEnded = () => { v.currentTime = 0; tryPlay(); };
    // Autoplay blocked (e.g. iOS Low Power Mode): start on the first gesture instead (no button needed).
    const gestures = ['pointerdown', 'touchstart', 'keydown', 'scroll'] as const;
    const onGesture = () => { tryPlay(); if (!v.paused) gestures.forEach((g) => window.removeEventListener(g, onGesture)); };
    gestures.forEach((g) => window.addEventListener(g, onGesture, { passive: true }));
    v.addEventListener('pause', tryPlay);
    v.addEventListener('ended', onEnded);
    v.addEventListener('stalled', tryPlay);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pageshow', onVis);
    const watchdog = window.setInterval(tryPlay, 2000);
    tryPlay();
    return () => {
      v.removeEventListener('pause', tryPlay);
      v.removeEventListener('ended', onEnded);
      v.removeEventListener('stalled', tryPlay);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pageshow', onVis);
      window.clearInterval(watchdog);
      gestures.forEach((g) => window.removeEventListener(g, onGesture));
    };
  }, [videoSrc]);

  // Depth: on a mouse, the film and the copy drift a few pixels in opposite directions (two planes, like a camera move).
  // CSS variables + a CSS transition on `translate` do the smoothing, so there is no animation loop.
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
  const onLeave = () => { cancelAnimationFrame(frame.current); section.current?.style.setProperty('--hx', '0'); section.current?.style.setProperty('--hy', '0'); };

  const words = settings.hero.title.split(/\s+/).filter(Boolean);

  return (
    <section ref={section} onPointerMove={onMove} onPointerLeave={onLeave} className="relative h-[calc(100svh-5rem)] min-h-[560px] md:h-[calc(100svh-2rem)] md:min-h-[600px] overflow-hidden bg-ink text-white" aria-label="DATES campaign">
      <div className="hero-depth-far absolute inset-0">
      <div className="hero-media absolute inset-0 lg:-right-[14%]">
        <ResponsiveImage src={poster} alt="" sizes="100vw" priority className="hero-frame absolute inset-0 h-full w-full object-cover" />
        <video
          ref={video}
          className="hero-frame absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-luxe"
          style={{ opacity: ready ? 1 : 0 }}
          src={videoSrc ?? undefined}
          autoPlay
          muted
          loop
          playsInline
          disablePictureInPicture
          disableRemotePlayback
          preload={videoSrc ? 'auto' : 'none'}
          aria-hidden
          tabIndex={-1}
          onPlaying={() => setReady(true)}
        />
      </div>
      </div>

      {/* legibility: darken the bottom-left where the copy sits (keeps text ≥ 4.5:1 over any frame) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/25" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/55 via-black/10 to-transparent" />

      <div className="hero-depth-near container-x relative flex h-full flex-col justify-end pb-6 md:pb-20">
        <p className="hero-fade kicker kicker-light mb-3 md:mb-5">{settings.hero.eyebrow}</p>
        <h1 className="display max-w-4xl text-[48px] leading-[0.95] sm:text-[84px] lg:text-[120px]">
          {words.map((w, i) => (
            <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
              <span className="hero-word inline-block" style={{ '--i': i } as CSSProperties}>{w}{i < words.length - 1 ? ' ' : ''}</span>
            </span>
          ))}
        </h1>
        <p className="hero-fade mt-3 max-w-md text-[16px] md:mt-5 leading-relaxed text-white/85 md:text-[18px]" style={{ '--i': 1 } as CSSProperties}>{settings.hero.subtitle}</p>
        {/* gold hairline that draws in from the left under the headline */}
        <span aria-hidden className="hero-rule mt-6 hidden h-px w-40 bg-gradient-to-r from-champagne to-transparent md:block" />

        <div className="hero-fade mt-6 grid max-w-xl grid-cols-3 gap-2 sm:flex sm:max-w-none sm:flex-wrap sm:items-center sm:gap-3 md:mt-9" style={{ '--i': 2 } as CSSProperties}>
          <Link to={hero.ctaHref || '/collections/new'} className="btn-gold group col-span-3 sm:col-auto">
            {hero.ctaLabel || 'Shop now'}
            <IconArrow size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
          </Link>
          {SHOP.map((s) => (
            <Link key={s.to} to={s.to} className="btn-ghost-light !h-11 !border-white/45 bg-white/[0.06] !px-2 backdrop-blur-md sm:!h-12 sm:!px-7">
              <span className="sm:hidden">{s.label.replace('Shop ', '')}</span><span className="hidden sm:inline">{s.label}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Scroll cue to the campaign stage below (desktop) */}
      <a href="#campaign" className="hero-fade group absolute bottom-10 right-10 hidden items-center gap-4 text-[11px] font-semibold uppercase tracking-[0.28em] text-white/75 transition-colors hover:text-white lg:flex" style={{ '--i': 3 } as CSSProperties}>
        The campaign
        <span aria-hidden className="scroll-cue relative block h-12 w-px overflow-hidden bg-white/25"><span className="absolute inset-x-0 top-0 h-1/2 bg-champagne" /></span>
      </a>
    </section>
  );
}
