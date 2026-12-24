import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { SITE_IMAGES, type ImageAsset } from '@/config/imageAssets';
import { finePointer, reducedMotion } from '@/lib/prefs';
import { afterLoad } from '@/lib/idle';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { Tilt } from '@/components/motion/Tilt';
import { IconArrow } from '@/components/Icons';
import { useInView } from '@/lib/inView';
import type { StageHandle } from './scene';

const ITEMS: { id: string; label: string; href: string; copy: string; image: ImageAsset }[] = [
  { id: 'women', label: 'Women', href: '/shop/women', copy: 'The emerald suit', image: SITE_IMAGES.campaignWomen },
  { id: 'men', label: 'Men', href: '/shop/men', copy: 'The crest overshirt', image: SITE_IMAGES.campaignMen },
  { id: 'kids', label: 'Kids', href: '/shop/kids', copy: 'Little ones, same crest', image: SITE_IMAGES.campaignKids },
];

/** 1200 px WebP of a campaign still (written by the image pipeline next to every photo). */
const webp1200 = (src: string) => src.replace(/\.jpg$/, '-1200.webp');
const focusX = (img: ImageAsset) => parseFloat(img.position ?? '50') / 100;

/**
 * Capable desktop: mouse, ≥ 1024 px, motion allowed, no Save-Data, at least 4 cores. Everyone else (phones, tablets,
 * reduced motion, low-end devices) gets the CSS version, which has the same content and links.
 */
function can3D() {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  return finePointer() && window.matchMedia('(min-width: 1024px)').matches && !reducedMotion()
    && !nav.connection?.saveData && (navigator.hardwareConcurrency ?? 8) >= 4;
}

/**
 * "The campaign" stage under the hero film: the Women, Men and Kids campaign stills presented in 3D.
 * - 3D (three.js) on capable desktops: lazy-loaded chunk (stage/scene.ts) requested only after the page has loaded
 *   and the section is near the viewport; it renders only while on screen and is fully disposed on unmount.
 * - Until the scene is ready, and on every other device, the section shows the CSS version: a perspective row of
 *   campaign frames (mouse tilt on desktop, swipeable row on phones) behind the champagne DATES wordmark.
 * - If WebGL is unavailable, the chunk fails to load or the GPU context is lost, it falls back to the CSS version.
 * - The links below the canvas are the accessible path (keyboard, screen readers); the canvas is a labelled image.
 */
export function CampaignStage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'css' | '3d'>(() => (can3D() ? '3d' : 'css'));
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<StageHandle | null>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const head = useInView<HTMLDivElement>();

  useEffect(() => {
    if (mode !== '3d') return;
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    let stopIdle = () => {};
    const fail = () => { if (!cancelled) { stage.current?.dispose(); stage.current = null; setReady(false); setMode('css'); } };
    const boot = () => {
      stopIdle = afterLoad(() => {
        import('./scene')
          .then(({ createStage }) => createStage({
            host: el,
            items: ITEMS.map((it) => ({ id: it.id, label: it.label, image: webp1200(it.image.src), focusX: focusX(it.image) })),
            crest: '/brand/dates-badge-512.webp',
            label: 'The DATES campaign in 3D: Women, Men and Kids collection photographs in gold frames, with the DATES wordmark and crest',
            onHover: setHover,
            onSelect: (id) => { const it = ITEMS.find((x) => x.id === id); if (it) navigate(it.href); },
            onReady: () => setReady(true),
            onLost: fail,
          }))
          .then((h) => { if (cancelled) h.dispose(); else stage.current = h; })
          .catch(fail);
      }, 800);
    };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); boot(); } }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); stopIdle(); stage.current?.dispose(); stage.current = null; };
  }, [mode, navigate]);

  // Custom "View" cursor over a frame (3D mode, mouse only). Transform only, positioned in a rAF.
  const frame = useRef(0);
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const c = cursor.current;
    const s = section.current;
    if (!c || !s || e.pointerType !== 'mouse') return;
    const r = s.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => { c.style.transform = `translate3d(${x}px, ${y}px, 0)`; });
  };
  const highlight = (id: string | null) => stage.current?.setHover(id);
  const current = ITEMS.find((it) => it.id === hover);

  return (
    <section
      ref={section}
      id="campaign"
      aria-labelledby="campaign-title"
      onPointerMove={mode === '3d' ? onMove : undefined}
      className={`stage relative overflow-hidden bg-beige text-ink ${mode === '3d' ? 'h-[100svh] min-h-[680px] max-h-[1000px]' : 'py-16 md:py-24'}`}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgb(255_255_255/0.6),transparent_70%)]" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-beige-deep/80 to-transparent" />

      {/* CSS wordmark: the design on phones and reduced motion, and the placeholder until the 3D scene is ready */}
      <p aria-hidden className={`stage-word pointer-events-none absolute inset-x-0 select-none text-center ${mode === '3d' ? 'top-[24%]' : 'bottom-[-0.14em] md:bottom-auto md:top-[18%]'} ${ready ? 'opacity-0' : mode === '3d' ? 'opacity-100' : 'opacity-30'}`}>DATES</p>

      {mode === '3d' && <div ref={host} className="absolute inset-0" />}

      <div ref={head} className={`card-in container-x relative z-10 flex flex-col gap-4 ${mode === '3d' ? 'pt-14' : 'md:flex-row md:items-end md:justify-between'}`}>
        <div>
          <p className="eyebrow flex items-center gap-2.5 !text-bronze"><span aria-hidden className="inline-block h-1 w-1 rotate-45 bg-champagne" />The DATES collections</p>
          <h2 id="campaign-title" className="display mt-3 text-4xl leading-[1.05] md:text-6xl">One brand. <em className="text-bronze">Every generation.</em></h2>
        </div>
        <p className="max-w-sm text-[14px] leading-relaxed text-smoke">
          {mode === '3d' ? 'Move your mouse to look around the set. Choose a frame to shop.' : 'Women, men and kids. Choose a collection to step inside.'}
        </p>
      </div>

      {mode === '3d' ? (
        <>
          {/* Accessible path and labels for the frames: real links, synced with the 3D highlight */}
          <ul className="container-x absolute inset-x-0 bottom-5 z-10 grid grid-cols-3 gap-6">
            {ITEMS.map((it) => (
              <li key={it.id} className="text-center">
                <Link
                  to={it.href}
                  onPointerEnter={() => highlight(it.id)} onPointerLeave={() => highlight(null)}
                  onFocus={() => highlight(it.id)} onBlur={() => highlight(null)}
                  className={`group inline-flex flex-col items-center gap-1.5 transition-colors duration-300 ${hover === it.id ? 'text-bronze' : 'text-ink'}`}
                >
                  <span className="display text-2xl">{it.label}</span>
                  <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-smoke group-hover:text-ink">
                    Shop {it.label} <IconArrow size={14} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div ref={cursor} aria-hidden className="pointer-events-none absolute left-0 top-0 z-20">
            <div className={`stage-cursor -ml-11 -mt-11 grid h-[88px] w-[88px] place-items-center rounded-full border border-champagne bg-espresso/75 text-center text-[10px] font-semibold uppercase leading-tight tracking-[0.2em] text-white backdrop-blur-sm ${current ? 'is-on' : ''}`}>
              {current ? <span>View<br />{current.label}</span> : null}
            </div>
          </div>
        </>
      ) : (
        <ul className="stage-row container-x relative z-10 mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 md:mt-16 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:pb-0">
          {ITEMS.map((it, i) => <StageCard key={it.id} item={it} index={i} />)}
        </ul>
      )}
    </section>
  );
}

function StageCard({ item, index }: { item: (typeof ITEMS)[number]; index: number }) {
  const ref = useInView<HTMLLIElement>();
  return (
    <li ref={ref} className="card-in stage-card w-[78%] shrink-0 snap-center md:w-auto" style={{ '--tilt': index - 1 } as CSSProperties}>
      <Tilt max={6}>
        <Link to={item.href} className="group relative block aspect-[3/4] overflow-hidden bg-ink text-white ring-1 ring-champagne/60 shadow-[0_30px_60px_-40px_rgb(var(--shade-rgb)/0.6)]">
          <ResponsiveImage src={item.image.src} alt={item.image.alt} sizes="(min-width: 768px) 60vw, 150vw" style={{ objectPosition: item.image.position }} className="h-full w-full object-cover transition-transform duration-[1200ms] ease-luxe group-hover:scale-[1.04]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
          <div className="absolute bottom-0 p-6 [transform:translateZ(30px)]">
            <p className="text-[11px] uppercase tracking-[0.22em] text-champagne">{item.copy}</p>
            <h3 className="display mt-2 text-3xl md:text-4xl">{item.label}</h3>
            <span className="mt-3 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em]">Shop {item.label} <IconArrow size={14} className="transition-transform duration-200 ease-luxe group-hover:translate-x-1" /></span>
          </div>
        </Link>
      </Tilt>
    </li>
  );
}
