import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { useSite } from '@/context/Settings';
import { HERO_VIDEO } from '@/config/imageAssets';
import { reducedMotion } from '@/lib/prefs';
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
 * - it pauses only while it cannot be seen (scrolled away or tab hidden) and resumes by itself; nothing to press
 * - reduced motion: the film is never loaded, the poster still is shown instead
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
  const [still] = useState(() => typeof window !== 'undefined' && reducedMotion());
  const src = small ? mobile : desktop;
  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  // The film starts downloading on the first interaction or 2.5 s after load; the poster covers until then.
  useEffect(() => (still ? undefined : afterLoad(() => setVideoSrc(src), 2500)), [src, still]);

  // Play whenever the hero is visible; pause only while it is off-screen or the tab is hidden.
  useEffect(() => {
    const v = video.current;
    if (!v || !videoSrc) return;
    let visible = true;
    const tryPlay = () => { if (visible && !document.hidden && v.paused) v.play().catch(() => {}); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) tryPlay(); else v.pause(); }, { threshold: 0.05 });
    io.observe(v);
    const onVis = () => { if (document.hidden) v.pause(); else tryPlay(); };
    // Autoplay blocked: start on the first gesture instead (no button needed).
    const gestures = ['pointerdown', 'touchstart', 'keydown', 'scroll'] as const;
    const onGesture = () => { tryPlay(); gestures.forEach((g) => window.removeEventListener(g, onGesture)); };
    gestures.forEach((g) => window.addEventListener(g, onGesture, { passive: true }));
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      gestures.forEach((g) => window.removeEventListener(g, onGesture));
    };
  }, [videoSrc]);

  const words = settings.hero.title.split(/\s+/).filter(Boolean);

  return (
    <section className="relative h-[calc(100svh-5rem)] min-h-[560px] md:h-[calc(100svh-2rem)] md:min-h-[600px] overflow-hidden bg-ink text-white" aria-label="DATES campaign">
      <div className="hero-media absolute inset-0 lg:-right-[14%]">
        <ResponsiveImage src={poster} alt="" sizes="100vw" priority className="hero-frame absolute inset-0 h-full w-full object-cover" />
        {!still && (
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
        )}
      </div>

      {/* legibility: darken the bottom-left where the copy sits (keeps text ≥ 4.5:1 over any frame) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/25" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/55 via-black/10 to-transparent" />

      <div className="container-x relative flex h-full flex-col justify-end pb-6 md:pb-20">
        <p className="hero-fade eyebrow mb-3 !text-champagne md:mb-5">{settings.hero.eyebrow}</p>
        <h1 className="display max-w-4xl text-[48px] leading-[0.95] sm:text-[84px] lg:text-[120px]">
          {words.map((w, i) => (
            <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
              <span className="hero-word inline-block" style={{ '--i': i } as CSSProperties}>{w}{i < words.length - 1 ? ' ' : ''}</span>
            </span>
          ))}
        </h1>
        <p className="hero-fade mt-3 max-w-md text-[16px] md:mt-5 leading-relaxed text-white/85 md:text-[18px]" style={{ '--i': 1 } as CSSProperties}>{settings.hero.subtitle}</p>

        <div className="hero-fade mt-6 grid max-w-xl grid-cols-3 gap-2 sm:flex sm:max-w-none sm:flex-wrap sm:items-center sm:gap-3 md:mt-9" style={{ '--i': 2 } as CSSProperties}>
          <Link to={hero.ctaHref || '/collections/new'} className="btn-light group col-span-3 sm:col-auto">
            {hero.ctaLabel || 'Shop now'}
            <IconArrow size={16} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
          </Link>
          {SHOP.map((s) => (
            <Link key={s.to} to={s.to} className="btn-ghost-light !h-11 !px-2 sm:!h-12 sm:!px-7">
              <span className="sm:hidden">{s.label.replace('Shop ', '')}</span><span className="hidden sm:inline">{s.label}</span>
            </Link>
          ))}
        </div>
      </div>

    </section>
  );
}
