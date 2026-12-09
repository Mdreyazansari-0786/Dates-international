import { useEffect, type RefObject } from 'react';

/**
 * Pointer depth for the sign-in scenes. Desktop mouse only, and nothing at all when the visitor prefers reduced motion
 * (the scene then stays still, exactly as rendered).
 *
 * Inside the scene element:
 * - `[data-depth="n"]` moves up to n px with the pointer (negative: against it), like layers at different distances.
 * - `[data-tilt="deg"]` turns in 3D toward the pointer by up to deg degrees. With `data-calm` it settles flat while the
 *   pointer is over it or focus is inside it, so a form never moves while someone is using it.
 * - `[data-sheen]` gets `--mx` / `--my` (px) for a light that follows the pointer across its surface.
 *
 * One rAF loop eases every layer toward the pointer (transform only, written straight to each element) and stops as
 * soon as everything has settled, so an idle page does no work.
 */
export function useDepthScene(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const scene = ref.current;
    if (!scene) return;
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const layers = [...scene.querySelectorAll<HTMLElement>('[data-depth]')].map((el) => ({ el, d: Number(el.dataset.depth) || 0 }));
    const tilts = [...scene.querySelectorAll<HTMLElement>('[data-tilt]')].map((el) => ({
      el, max: Number(el.dataset.tilt) || 4, calm: el.hasAttribute('data-calm'), over: false, rx: 0, ry: 0,
    }));
    const sheens = [...scene.querySelectorAll<HTMLElement>('[data-sheen]')];
    let tx = 0, ty = 0, x = 0, y = 0, raf = 0;

    const frame = () => {
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      let moving = Math.abs(tx - x) > 0.0005 || Math.abs(ty - y) > 0.0005;
      for (const l of layers) l.el.style.transform = `translate3d(${(x * l.d).toFixed(2)}px, ${(y * l.d).toFixed(2)}px, 0)`;
      for (const t of tilts) {
        const flat = t.calm && (t.over || t.el.matches(':focus-within'));
        const gx = flat ? 0 : -y * t.max;
        const gy = flat ? 0 : x * t.max;
        t.rx += (gx - t.rx) * 0.1;
        t.ry += (gy - t.ry) * 0.1;
        if (Math.abs(gx - t.rx) > 0.01 || Math.abs(gy - t.ry) > 0.01) moving = true;
        t.el.style.transform = `rotateX(${t.rx.toFixed(3)}deg) rotateY(${t.ry.toFixed(3)}deg)`;
      }
      raf = moving ? requestAnimationFrame(frame) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = scene.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
      for (const t of tilts) {
        const b = t.el.getBoundingClientRect();
        t.over = e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
      }
      for (const s of sheens) {
        const b = s.getBoundingClientRect();
        s.style.setProperty('--mx', `${Math.round(e.clientX - b.left)}px`);
        s.style.setProperty('--my', `${Math.round(e.clientY - b.top)}px`);
      }
      kick();
    };
    const onLeave = () => { tx = 0; ty = 0; for (const t of tilts) t.over = false; kick(); };

    scene.addEventListener('pointermove', onMove, { passive: true });
    scene.addEventListener('pointerleave', onLeave);
    scene.addEventListener('focusin', kick);
    scene.addEventListener('focusout', kick);
    return () => {
      cancelAnimationFrame(raf);
      scene.removeEventListener('pointermove', onMove);
      scene.removeEventListener('pointerleave', onLeave);
      scene.removeEventListener('focusin', kick);
      scene.removeEventListener('focusout', kick);
      for (const l of layers) l.el.style.transform = '';
      for (const t of tilts) t.el.style.transform = '';
    };
  }, [ref]);
}
