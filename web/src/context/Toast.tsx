import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Toast = { id: number; text: string; tone: 'ok' | 'error' | 'info'; action?: { label: string; href: string } };
const Ctx = createContext<(text: string, tone?: Toast['tone'], action?: Toast['action']) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'info', action?: Toast['action']) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role="status" className={`pointer-events-auto flex max-w-md items-center gap-4 px-5 py-3.5 text-sm shadow-lg ${t.tone === 'error' ? 'bg-sale text-white' : 'bg-ink text-white'}`}>
            <span>{t.text}</span>
            {t.action && <a href={t.action.href} className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.2em] text-champagne">{t.action.label}</a>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);
