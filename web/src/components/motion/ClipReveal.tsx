import { useEffect, useRef, type ReactNode } from 'react';
import { gsap, EASE_OUT, reducedMotion } from '@/lib/motion';
import { cx } from '@/lib/util';

/**
 * Clip-path reveal for editorial images: the frame opens from the bottom edge while the image
 * settles from a slight zoom, once, as it scrolls into view. Marketing context, so the longer
 * duration is deliberate. Reduced motion: a plain opacity fade, no movement.
 */
export function ClipReveal({ children, className }: { children: ReactNode; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const inner = node.firstElementChild as HTMLElement | null;
    const ctx = gsap.context(() => {
      const trigger = { trigger: node, start: 'top 85%', once: true };
      if (reducedMotion()) {
        gsap.from(node, { opacity: 0, duration: 0.4, ease: 'none', scrollTrigger: trigger });
        return;
      }
      gsap.fromTo(node, { clipPath: 'inset(18% 0% 0% 0%)', opacity: 0.001 }, { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1, duration: 1.1, ease: EASE_OUT, scrollTrigger: trigger });
      if (inner) gsap.fromTo(inner, { scale: 1.08 }, { scale: 1, duration: 1.4, ease: EASE_OUT, scrollTrigger: trigger });
    }, el);
    return () => ctx.revert();
  }, []);
  return <div ref={el} className={cx('overflow-hidden', className)}>{children}</div>;
}
