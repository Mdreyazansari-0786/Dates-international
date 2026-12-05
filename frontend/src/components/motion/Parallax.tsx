import type { CSSProperties, ReactNode } from 'react';
import { cx } from '@/lib/util';

/**
 * Parallax for background/decorative layers only (never text or controls).
 * The layer is oversized by `amount`% so it never reveals an edge, then drifts by that amount while its
 * section scrolls through the viewport. Pure CSS (scroll-driven animation, `.parallax-layer` in index.css):
 * no scroll listeners. Browsers without scroll-driven animations, and reduced motion, show it still.
 */
export function Parallax({ children, className, amount = 10 }: { children: ReactNode; className?: string; amount?: number }) {
  return (
    <div className={cx('absolute inset-0 overflow-hidden', className)}>
      <div className="parallax-layer absolute inset-x-0" style={{ top: `-${amount / 2}%`, bottom: `-${amount / 2}%`, '--parallax': amount } as CSSProperties}>
        {children}
      </div>
    </div>
  );
}
