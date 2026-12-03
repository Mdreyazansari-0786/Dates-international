import { useRef, type ReactNode, type PointerEvent } from 'react';
import { finePointer, reducedMotion } from '@/lib/motion';
import { cx } from '@/lib/util';

/**
 * 3D tilt: the card rotates a few degrees toward the pointer (rotateX/rotateY under perspective),
 * and a soft highlight follows the cursor. Decorative, so it is limited to hover-capable fine
 * pointers and switched off under reduced motion. Transform only; no layout properties.
 */
export function Tilt({ children, className, max = 6, glare = true }: { children: ReactNode; className?: string; max?: number; glare?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const shine = useRef<HTMLSpanElement>(null);
  const frame = useRef(0);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !finePointer() || reducedMotion()) return;
    const node = el.current;
    if (!node) return;
    const r = node.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      // while tracking, follow the pointer closely; the transition only smooths small jumps
      node.style.transition = 'transform 120ms cubic-bezier(0.23, 1, 0.32, 1)';
      node.style.transform = `perspective(1000px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg)`;
      if (shine.current) {
        shine.current.style.opacity = '1';
        shine.current.style.background = `radial-gradient(circle at ${((px + 0.5) * 100).toFixed(1)}% ${((py + 0.5) * 100).toFixed(1)}%, rgba(255,255,255,0.18), transparent 55%)`;
      }
    });
  };
  const leave = () => {
    cancelAnimationFrame(frame.current);
    const node = el.current;
    if (!node) return;
    // settle back with the strong ease-out; a transition (not keyframes) so re-entry retargets smoothly
    node.style.transition = 'transform 500ms cubic-bezier(0.23, 1, 0.32, 1)';
    node.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)';
    if (shine.current) shine.current.style.opacity = '0';
  };

  return (
    <div ref={el} onPointerMove={move} onPointerLeave={leave} className={cx('relative [transform-style:preserve-3d]', className)}>
      {children}
      {glare && <span ref={shine} aria-hidden className="pointer-events-none absolute inset-0 z-[1] opacity-0 mix-blend-soft-light transition-opacity duration-300" />}
    </div>
  );
}
