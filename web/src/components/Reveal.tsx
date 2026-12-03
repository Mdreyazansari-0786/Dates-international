import { useEffect, useRef, type ReactNode, type ElementType } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/** Fades children up as they scroll into view. Respects prefers-reduced-motion. */
export function Reveal({ children, as: Tag = 'div', className, stagger = 0.08, y = 28 }: { children: ReactNode; as?: ElementType; className?: string; stagger?: number; y?: number }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const targets = el.querySelectorAll<HTMLElement>('[data-reveal]');
    const items = targets.length ? targets : [el];
    const ctx = gsap.context(() => {
      gsap.from(items, {
        y, opacity: 0, duration: 1, ease: 'power3.out', stagger,
        scrollTrigger: { trigger: el, start: 'top 85%', once: true },
      });
    }, el);
    return () => ctx.revert();
  }, [stagger, y]);
  return <Tag ref={ref} className={className}>{children}</Tag>;
}
