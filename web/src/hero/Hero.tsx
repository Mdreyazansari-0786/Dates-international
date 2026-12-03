import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { gsap } from 'gsap';
import { useSite } from '@/context/Settings';
import type { Figure } from './HeroScene';
import { cx } from '@/lib/util';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { categoryImage } from '@/config/imageAssets';

const HeroScene = lazy(() => import('./HeroScene'));

const CTAS: { id: Figure; label: string }[] = [
  { id: 'men', label: 'Shop Men' },
  { id: 'women', label: 'Shop Women' },
  { id: 'kids', label: 'Shop Kids' },
];

function canUse3D() {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(max-width: 767px)').matches) return false; // lightweight mobile fallback
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData || (nav.deviceMemory && nav.deviceMemory < 4)) return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

export function Hero() {
  const { settings } = useSite();
  const nav = useNavigate();
  const [use3D] = useState(canUse3D);
  const [active, setActive] = useState<Figure | null>(null);
  const copy = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!copy.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.from('[data-hero]', { y: 40, opacity: 0, duration: 1.4, ease: 'power4.out', stagger: 0.12, delay: 0.25 });
      gsap.from('[data-hero-word]', { yPercent: 100, duration: 1.6, ease: 'power4.out', delay: 0.1 });
    }, copy);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={copy} className="relative h-[100svh] min-h-[620px] overflow-hidden bg-ink text-white" aria-label="DATES — featured collections">
      {/* oversized wordmark behind the models */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[18%] flex justify-center overflow-hidden">
        <span data-hero-word className="select-none font-semibold leading-none tracking-[0.12em] text-white/[0.05] text-[30vw] md:text-[24vw]">DATES</span>
      </div>

      {use3D ? (
        <Suspense fallback={<FallbackStage active={active} />}>
          <div className="absolute inset-0">
            <HeroScene active={active} onHover={setActive} onSelect={(f) => nav(`/shop/${f}`)} />
          </div>
        </Suspense>
      ) : (
        <FallbackStage active={active} />
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/40 md:from-black/75 md:via-black/10 md:to-black/30" />

      <div className="container-x relative flex h-full flex-col justify-end pb-14 md:pb-20">
        <div className="pointer-events-none max-w-2xl">
          <p data-hero className="eyebrow mb-5 !text-champagne">{settings.hero.eyebrow}</p>
          <h1 data-hero className="display text-[56px] leading-[0.95] sm:text-[84px] lg:text-[112px]">{settings.hero.title}</h1>
          <p data-hero className="mt-6 max-w-md text-[15px] leading-relaxed text-white/75">{settings.hero.subtitle}</p>
        </div>
        <div data-hero className="mt-10 flex flex-wrap gap-3">
          {CTAS.map((c) => (
            <Link key={c.id} to={`/shop/${c.id}`}
              onMouseEnter={() => setActive(c.id)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(c.id)} onBlur={() => setActive(null)}
              className={cx('btn border transition-all duration-300', active === c.id ? 'border-white bg-white text-ink' : 'border-white/60 text-white hover:bg-white hover:text-ink')}>
              {c.label}
            </Link>
          ))}
        </div>
        {use3D && <p data-hero className="mt-6 hidden text-[11px] uppercase tracking-[0.24em] text-white/45 md:block">Hover a figure · click to explore</p>}
      </div>
      <div aria-hidden className="absolute bottom-6 right-6 hidden h-12 w-px overflow-hidden bg-white/20 md:block">
        <span className="block h-1/2 w-full animate-[scrollcue_2.2s_ease-in-out_infinite] bg-white" />
      </div>
      <style>{`@keyframes scrollcue{0%{transform:translateY(-100%)}100%{transform:translateY(200%)}}@keyframes kb{from{transform:scale(1.08)}to{transform:scale(1)}}`}</style>
    </section>
  );
}

/** Mobile / no-WebGL / reduced-motion fallback: cinematic three-panel editorial imagery. */
function FallbackStage({ active }: { active: Figure | null }) {
  const panels: Figure[] = ['men', 'women', 'kids'];
  return (
    <div className="absolute inset-0 grid grid-cols-3">
      {panels.map((p, i) => (
        <Link key={p} to={`/shop/${p}`} className="group relative overflow-hidden" aria-label={`Shop ${p}`}>
          <ResponsiveImage src={categoryImage(p).src} alt="" sizes="34vw" priority={i === 1}
            className={cx('h-full w-full object-cover transition duration-[1200ms] ease-luxe animate-[kb_6s_ease-out_both] group-hover:scale-105', active && active !== p && 'opacity-50')} />
        </Link>
      ))}
    </div>
  );
}
