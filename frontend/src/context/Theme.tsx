import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { reducedMotion } from '@/lib/prefs';

/**
 * Colour theme for the whole site: 'beige' (default) or 'olive' (light olive).
 *
 * - First-time visitors get beige. A choice is saved in localStorage (same pattern as the other `dates:` keys) and
 *   restored on the next visit; other open tabs follow along through the `storage` event.
 * - index.html applies the saved theme to <html data-theme> before the page is painted, so there is never a flash of
 *   the wrong colours; this provider only reads that attribute and keeps it, the browser UI colour and storage in sync.
 * - Switching animates with the View Transitions API (the new palette spreads in a circle from the switch); browsers
 *   without it get a short colour cross-fade, and reduced motion gets a plain cross-fade.
 * - The theme only changes CSS colour variables (index.css): photos are never tinted.
 */
export type ThemeName = 'beige' | 'olive';
export const THEMES: { id: ThemeName; label: string; swatch: string }[] = [
  { id: 'beige', label: 'Beige', swatch: '#e8ddcc' },
  { id: 'olive', label: 'Olive', swatch: '#a8aa8b' },
];
const KEY = 'dates:theme';
/** The browser UI colour (mobile address bar) for each theme: the announcement bar's ink. */
const META: Record<ThemeName, string> = { beige: '#211c18', olive: '#292a22' };

const isTheme = (v: unknown): v is ThemeName => v === 'beige' || v === 'olive';
const current = (): ThemeName => (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'olive' ? 'olive' : 'beige');

function apply(t: ThemeName) {
  const root = document.documentElement;
  if (t === 'olive') root.dataset.theme = 'olive';
  else delete root.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META[t]);
}

interface ThemeCtx {
  theme: ThemeName;
  /** Change the theme. `from` is the element that asked (the switch), used as the centre of the reveal. */
  setTheme: (t: ThemeName, from?: Element | null) => void;
}
const Ctx = createContext<ThemeCtx>({ theme: 'beige', setTheme: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setState] = useState<ThemeName>(current);

  useEffect(() => { apply(theme); }, [theme]);

  // another tab changed it
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === KEY) setState(isTheme(e.newValue) ? e.newValue : 'beige'); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);

  const setTheme = useCallback((t: ThemeName, from?: Element | null) => {
    if (t === current()) return;
    try { localStorage.setItem(KEY, t); } catch { /* private mode: the choice lasts for this page only */ }
    const swap = () => { flushSync(() => setState(t)); apply(t); };
    const root = document.documentElement;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !document.hidden) {
      if (!reducedMotion()) {
        const r = from?.getBoundingClientRect();
        const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
        const y = r ? r.top + r.height / 2 : 0;
        root.style.setProperty('--theme-x', `${x}px`);
        root.style.setProperty('--theme-y', `${y}px`);
        root.style.setProperty('--theme-r', `${Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))}px`);
      }
      doc.startViewTransition(swap);
      return;
    }
    root.classList.add('theme-fade');
    swap();
    window.setTimeout(() => root.classList.remove('theme-fade'), 500);
  }, []);

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
