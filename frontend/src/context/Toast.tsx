import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Toast = { id: number; text: string; tone: 'ok' | 'error' | 'info'; action?: { label: string; href: string }; leaving?: boolean };
const Ctx = createContext<(text: string, tone?: Toast['tone'], action?: Toast['action']) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'info', action?: Toast['action']) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone, action }]);
    // short exit animation (.toast-out) before it is removed
    setTimeout(() => setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x))), 4000);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role="status" className={`${t.leaving ? 'toast-out' : 'toast-in'} pointer-events-auto flex max-w-md items-center gap-3.5 border-l-2 px-5 py-3.5 text-sm shadow-[0_18px_40px_-16px_rgb(0_0_0/0.5)] ${t.tone === 'error' ? 'border-white/60 bg-sale text-white' : 'border-champagne bg-ink text-white'}`}>
            <ToneIcon tone={t.tone} />
            <span>{t.text}</span>
            {t.action && <a href={t.action.href} className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.2em] text-champagne">{t.action.label}</a>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);

function ToneIcon({ tone }: { tone: Toast['tone'] }) {
  const path = tone === 'ok' ? 'm5 12.5 4.5 4.5L19 7.5' : tone === 'error' ? 'M12 7v6M12 16.5v.5' : 'M12 11v6M12 7.5v.5';
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden
      className={tone === 'ok' ? 'shrink-0 text-champagne' : 'shrink-0'}>
      {tone !== 'ok' && <circle cx="12" cy="12" r="9" />}
      <path d={path} className={tone === 'ok' ? 'check-draw' : undefined} />
    </svg>
  );
}
