import { useLayoutEffect, useRef, type ReactNode, type ElementType } from 'react';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'; // same curve as --ease-luxe and the GSAP "dates-out" ease
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Scroll reveal: children marked `data-reveal` fade up with a short stagger the first time they enter the viewport.
 * Built on IntersectionObserver + the Web Animations API (no GSAP), so product pages do not load the animation library.
 * Reduced motion: no movement, content is shown as is.
 */
export function Reveal({ children, as: Tag = 'div', className, stagger = 0.06, y = 24 }: { children: ReactNode; as?: ElementType; className?: string; stagger?: number; y?: number }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced() || typeof IntersectionObserver === 'undefined' || !el.animate) return;
    const found = el.querySelectorAll<HTMLElement>('[data-reveal]');
    const items = found.length ? [...found] : [el];
    // hidden before the first paint, so there is no flash of content that then jumps
    for (const it of items) { it.style.opacity = '0'; it.style.transform = `translateY(${y}px)`; }
    const show = () => items.forEach((it, i) => {
      it.style.opacity = ''; it.style.transform = '';
      it.animate([{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 900, easing: EASE_OUT, delay: i * stagger * 1000, fill: 'backwards' });
    });
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); show(); } }, { rootMargin: '0px 0px -15% 0px' });
    io.observe(el);
    return () => { io.disconnect(); for (const it of items) { it.style.opacity = ''; it.style.transform = ''; } };
  }, [stagger, y]);
  return <Tag ref={ref} className={className}>{children}</Tag>;
}
