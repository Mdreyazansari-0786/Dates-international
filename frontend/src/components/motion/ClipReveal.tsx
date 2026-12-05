import { useEffect, useRef, type ReactNode } from 'react';
import { cx } from '@/lib/util';

/**
 * Clip-path reveal for editorial images: the frame opens from the bottom edge while the image
 * settles from a slight zoom, once, as it scrolls into view (CSS transition, `.clip-reveal` in index.css).
 * Marketing context, so the longer duration is deliberate. Reduced motion: a plain opacity fade.
 */
export function ClipReveal({ children, className }: { children: ReactNode; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') { node.dataset.shown = ''; return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { node.dataset.shown = ''; io.disconnect(); }
    }, { rootMargin: '0px 0px -15% 0px' });
    io.observe(node);
    return () => io.disconnect();
  }, []);
  return <div ref={el} className={cx('clip-reveal overflow-hidden', className)}>{children}</div>;
}
