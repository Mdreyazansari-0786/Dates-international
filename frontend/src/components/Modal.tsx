import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconClose } from './Icons';
import { cx } from '@/lib/util';

/** Accessible dialog / side drawer with focus management and Escape to close. */
export function Modal({ open, onClose, title, children, side, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; side?: 'right' | 'left'; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => panel.current?.focus(), 10);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[rgb(17_14_12/0.45)] backdrop-blur-[3px] animate-[fade_.25s_ease]" onClick={onClose} />
      <div
        ref={panel} tabIndex={-1}
        className={cx(
          'absolute flex flex-col bg-ivory outline-none shadow-[0_40px_90px_-30px_rgb(0_0_0/0.55)]',
          side ? cx('inset-y-0 w-full max-w-[460px]', side === 'right' ? 'right-0 animate-[slideL_.35s_var(--ease-luxe)]' : 'left-0 animate-[slideR_.35s_var(--ease-luxe)]')
            : cx('left-1/2 top-1/2 max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 animate-[pop_.2s_var(--ease-luxe)]', wide ? 'max-w-3xl' : 'max-w-lg'),
        )}
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="kicker !text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 p-2"><IconClose /></button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
      <style>{`@keyframes fade{from{opacity:0}}@keyframes slideL{from{transform:translateX(100%)}}@keyframes slideR{from{transform:translateX(-100%)}}@keyframes pop{from{opacity:0;transform:scale(.96)}}`}</style>
    </div>,
    document.body,
  );
}
