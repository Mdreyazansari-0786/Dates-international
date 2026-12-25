import { useEffect, useRef } from 'react';
import { reducedMotion } from './prefs';

/**
 * Marks elements with `data-shown` the first time they scroll into view, using ONE shared IntersectionObserver for
 * the whole page (product grids can hold dozens of cards). Elements that enter together get `--i` = 0, 1, 2… so the
 * CSS can stagger them (index.css: .card-in). Without IntersectionObserver everything is shown at once; with reduced
 * motion the cards only fade in. The hidden state itself only applies under html.motion-ok / html.motion-soft (set
 * here, by script), so content is never stuck invisible.
 */
let io: IntersectionObserver | null = null;
function observer() {
  if (io) return io;
  io = new IntersectionObserver((entries) => {
    const entering = entries.filter((e) => e.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
    entering.forEach((e, i) => {
      const el = e.target as HTMLElement;
      el.style.setProperty('--i', String(Math.min(i, 6)));
      el.dataset.shown = '';
      io?.unobserve(el);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  return io;
}

// motion-ok: cards fade up as they enter; motion-soft (reduced motion): they only fade in (no movement)
if (typeof document !== 'undefined' && typeof IntersectionObserver !== 'undefined') {
  document.documentElement.classList.add(reducedMotion() ? 'motion-soft' : 'motion-ok');
}

export function useInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { el.dataset.shown = ''; return; }
    const o = observer();
    o.observe(el);
    return () => o.unobserve(el);
  }, []);
  return ref;
}
