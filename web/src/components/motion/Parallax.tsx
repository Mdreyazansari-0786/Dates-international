import { useEffect, useRef, type ReactNode } from 'react';
import { gsap, reducedMotion } from '@/lib/motion';
import { cx } from '@/lib/util';

/**
 * Parallax for background/decorative layers only (never text or controls).
 * The layer is oversized by `amount`% so it never reveals an edge, then drifts
 * by that amount while its section scrolls through the viewport (scrubbed, linear).
 */
export function Parallax({ children, className, amount = 10 }: { children: ReactNode; className?: string; amount?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!wrap.current || !layer.current || reducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(layer.current, { yPercent: -amount / 2 }, {
        yPercent: amount / 2, ease: 'none',
        scrollTrigger: { trigger: wrap.current, start: 'top bottom', end: 'bottom top', scrub: 0.5 },
      });
    }, wrap);
    return () => ctx.revert();
  }, [amount]);
  return (
    <div ref={wrap} className={cx('absolute inset-0 overflow-hidden', className)}>
      <div ref={layer} className="absolute inset-x-0 will-change-transform" style={{ top: `-${amount / 2}%`, bottom: `-${amount / 2}%` }}>
        {children}
      </div>
    </div>
  );
}
