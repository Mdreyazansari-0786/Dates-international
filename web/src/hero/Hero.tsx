import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useSite } from '@/context/Settings';
import { HERO_VIDEO } from '@/config/imageAssets';
import { gsap, EASE_OUT, reducedMotion } from '@/lib/motion';
import { IconArrow, IconPlay } from '@/components/Icons';

const SHOP = [
  { to: '/shop/men', label: 'Shop Men' },
  { to: '/shop/women', label: 'Shop Women' },
  { to: '/shop/kids', label: 'Shop Kids' },
];

const IconPause = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /></svg>
);

/**
 * Cinematic hero: the DATES campaign film (owner-supplied) as a full-bleed banner.
 * - muted, looping, playsInline; poster shown until the first frame is ready, then crossfades in
 * - pause/play control (WCAG 2.2.2), and it pauses itself when scrolled out of view or the tab is hidden
 * - reduced motion: no autoplay, the poster still is shown with a play button
 * - smaller 540p encode on narrow screens or Save-Data
 */
export function Hero() {
  const { settings } = useSite();
  const root = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const media = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const userPaused = useRef(false);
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
  const src = small ? mobile : desktop;

  // autoplay (unless reduced motion), pause when off-screen or tab hidden
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const tryPlay = () => { if (!userPaused.current && !reducedMotion()) v.play().catch(() => setPlaying(false)); };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) tryPlay(); else v.pause(); }, { threshold: 0.2 });
    io.observe(v);
    const onVis = () => { if (document.hidden) v.pause(); else if (v.getBoundingClientRect().bottom > 0) tryPlay(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  // entrance choreography + gentle scroll parallax on the film (background layer only)
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      if (reducedMotion()) {
        gsap.from('[data-hero-fade]', { opacity: 0, duration: 0.4, ease: 'none', stagger: 0.05 });
        return;
      }
      const tl = gsap.timeline({ defaults: { ease: EASE_OUT } });
      tl.from('[data-hero-word]', { yPercent: 110, duration: 1.1, stagger: 0.08 }, 0.15)
        .from('[data-hero-fade]', { opacity: 0, y: 16, duration: 0.8, stagger: 0.07 }, 0.45);
      gsap.to(media.current, { yPercent: 12, scale: 1.06, ease: 'none', scrollTrigger: { trigger: el, start: 'top top', end: 'bottom top', scrub: 0.5 } });
    }, el);
    return () => ctx.revert();
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) { userPaused.current = false; void v.play(); } else { userPaused.current = true; v.pause(); }
  };

  const words = settings.hero.title.split(/\s+/).filter(Boolean);

  return (
    <section ref={root} className="relative h-[calc(100svh-5rem)] min-h-[560px] md:h-[calc(100svh-2rem)] md:min-h-[600px] overflow-hidden bg-ink text-white" aria-label="DATES campaign">
      <div ref={media} className="absolute inset-0 will-change-transform">
        <img src={poster} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
        <video
          ref={video}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-luxe"
          style={{ opacity: ready ? 1 : 0 }}
          src={src}
          poster={poster}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden
          tabIndex={-1}
          onCanPlay={() => setReady(true)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
      </div>

      {/* legibility: darken the bottom-left where the copy sits (keeps text ≥ 4.5:1 over any frame) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/25" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/55 via-black/10 to-transparent" />

      <div className="container-x relative flex h-full flex-col justify-end pb-6 md:pb-20">
        <p data-hero-fade className="eyebrow mb-3 !text-champagne md:mb-5">{settings.hero.eyebrow}</p>
        <h1 className="display max-w-4xl text-[48px] leading-[0.95] sm:text-[84px] lg:text-[120px]">
          {words.map((w, i) => (
            <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
              <span data-hero-word className="inline-block">{w}{i < words.length - 1 ? ' ' : ''}</span>
            </span>
          ))}
        </h1>
        <p data-hero-fade className="mt-3 max-w-md text-[16px] md:mt-5 leading-relaxed text-white/85 md:text-[18px]">{settings.hero.subtitle}</p>

        <div data-hero-fade className="mt-6 grid max-w-xl grid-cols-3 gap-2 sm:flex sm:max-w-none sm:flex-wrap sm:items-center sm:gap-3 md:mt-9">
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

      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause background video' : 'Play background video'}
        aria-pressed={!playing}
        className="press absolute right-4 top-24 z-10 grid h-11 w-11 place-items-center rounded-full border border-white/40 bg-black/30 text-white backdrop-blur hover:bg-white hover:text-ink md:right-10 md:top-auto md:bottom-20"
      >
        {playing ? <IconPause /> : <IconPlay size={16} />}
      </button>
    </section>
  );
}
