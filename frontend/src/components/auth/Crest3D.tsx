import type { CSSProperties } from 'react';
import { cx } from '@/lib/util';

const EDGE = Array.from({ length: 10 }, (_, i) => -(i + 1) * 0.8);

/**
 * The DATES crest as a 3D coin (CSS 3D, no WebGL): the badge on a front and back face with stacked gold discs between
 * them as its edge. Decorative only (aria-hidden). Size it with a width class. `tilt` (degrees) turns it toward the
 * mouse and `depth` (px, optional) shifts it with the pointer, both through useDepthScene (desktop mouse only).
 */
export function Crest3D({ className, depth = 0, tilt = 24 }: { className?: string; depth?: number; tilt?: number }) {
  return (
    <div aria-hidden data-depth={depth || undefined} className={cx('crest3d pointer-events-none select-none', className)}>
      <div className="crest3d-glow" />
      <div data-tilt={tilt} className="crest3d-body">
        <div className="crest3d-sway">
          <span className="crest3d-face crest3d-back" />
          {EDGE.map((z) => <span key={z} className="crest3d-edge" style={{ '--z': `${z}px` } as CSSProperties} />)}
          <span className="crest3d-face crest3d-front" />
        </div>
      </div>
    </div>
  );
}
