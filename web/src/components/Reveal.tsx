import { useEffect, useRef, type ReactNode, type ElementType } from 'react';
import { gsap, EASE_OUT, reducedMotion } from '@/lib/motion';

/** Scroll reveal: children fade up with a short stagger as they enter the viewport (once). Reduced motion: no movement. */
export function Reveal({ children, as: Tag = 'div', className, stagger = 0.06, y = 24 }: { children: ReactNode; as?: ElementType; className?: string; stagger?: number; y?: number }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    const targets = el.querySelectorAll<HTMLElement>('[data-reveal]');
    const items = targets.length ? targets : [el];
    const ctx = gsap.context(() => {
      gsap.from(items, {
        y, opacity: 0, duration: 0.9, ease: EASE_OUT, stagger,
        scrollTrigger: { trigger: el, start: 'top 85%', once: true },
      });
    }, el);
    return () => ctx.revert();
  }, [stagger, y]);
  return <Tag ref={ref} className={className}>{children}</Tag>;
}
