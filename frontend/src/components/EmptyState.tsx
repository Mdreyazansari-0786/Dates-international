import type { ReactNode } from 'react';
import { IconBag, IconHeart } from './Icons';

/** Empty bag / wishlist: the icon in a champagne ring, then title, copy and actions rising in one after another. */
export function EmptyState({ icon, title, body, children, as: Title = 'p' }: { icon: 'bag' | 'heart'; title: string; body?: string; children?: ReactNode; as?: 'h1' | 'p' }) {
  const Icon = icon === 'bag' ? IconBag : IconHeart;
  return (
    <div className="flex flex-col items-center text-center">
      <span className="rise-in grid h-20 w-20 place-items-center rounded-full border border-champagne/60 bg-bone text-ink" aria-hidden><Icon size={28} /></span>
      <Title className="rise-in display mt-7 text-3xl md:text-4xl" style={{ '--i': 1 } as React.CSSProperties}>{title}</Title>
      {body && <p className="rise-in mt-3 max-w-sm text-smoke" style={{ '--i': 2 } as React.CSSProperties}>{body}</p>}
      {children && <div className="rise-in mt-8 flex flex-wrap justify-center gap-3" style={{ '--i': 3 } as React.CSSProperties}>{children}</div>}
    </div>
  );
}
