// Run non-essential work after the page has loaded: when the browser is idle `delay` ms after the load event,
// or as soon as the visitor interacts (tap, key, scroll), whichever comes first. Keeps the first paint and the
// largest image free of downloads and script that the visitor does not need yet.
type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
const INTERACTIONS = ['pointerdown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const;

export function afterLoad(fn: () => void, delay = 0): () => void {
  if (typeof window === 'undefined') return () => {};
  const w = window as IdleWindow;
  let done = false;
  let timer = 0;
  let idle = 0;
  const cleanup = () => {
    removeEventListener('load', onLoad);
    INTERACTIONS.forEach((e) => removeEventListener(e, run, true));
    if (timer) clearTimeout(timer);
    if (idle) w.cancelIdleCallback?.(idle);
  };
  function run() { if (done) return; done = true; cleanup(); fn(); }
  function onLoad() {
    timer = window.setTimeout(() => { timer = 0; if (w.requestIdleCallback) idle = w.requestIdleCallback(run, { timeout: 2000 }); else run(); }, delay);
  }
  INTERACTIONS.forEach((e) => addEventListener(e, run, { capture: true, passive: true, once: true }));
  if (document.readyState === 'complete') onLoad(); else addEventListener('load', onLoad, { once: true });
  return () => { done = true; cleanup(); };
}
