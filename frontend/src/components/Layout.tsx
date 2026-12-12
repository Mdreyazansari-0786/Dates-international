import { Suspense, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Header } from './Header';
import { Footer } from './Footer';
import { CartDrawer } from './CartDrawer';
import { ChatWidget } from './ChatWidget';
import { ConsentBanner } from './ConsentBanner';
import { LOCAL_BACKEND, USE_EMULATORS, firebaseConfigured } from '@/lib/env';

/** Loading indicator: the DATES crest inside a thin champagne ring that turns (static ring under reduced motion). */
export function PageLoader() {
  return (
    <div className="fade-in flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading">
      <span className="relative grid h-14 w-14 place-items-center">
        <span aria-hidden className="absolute inset-0 animate-spin rounded-full border border-line border-t-champagne-dark [animation-duration:1.1s]" />
        <img src="/brand/dates-badge-64.png" alt="" width={28} height={28} className="h-7 w-7 opacity-90" />
      </span>
    </div>
  );
}

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

export function Layout() {
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    // Page change: the new page fades up (380 ms; a plain fade under reduced motion). Not on the first load,
    // where the hero has its own entrance. Web Animations API: nothing is re-mounted, no state is lost.
    if (first.current) { first.current = false; return; }
    const el = main.current;
    if (!el?.animate) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.animate(reduce ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { duration: reduce ? 200 : 380, easing: EASE_OUT });
  }, [pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:bg-ink focus:px-4 focus:py-2 focus:text-white">Skip to content</a>
      {USE_EMULATORS && (
        <div className="bg-champagne px-4 py-1 text-center text-[11px] font-medium tracking-wide text-ink no-print">
          Development mode · local Firebase emulators · demo catalogue · payments use the local Razorpay test simulator
        </div>
      )}
      {LOCAL_BACKEND && (
        <div className="bg-champagne px-4 py-1 text-center text-[11px] font-medium tracking-wide text-ink no-print">
          Test setup · checkout, payments and shipping run on this computer (npm run backend:local) · Razorpay test mode, no real money · courier: dummy or your real Shiprocket account (the backend terminal says which)
        </div>
      )}
      {!firebaseConfigured && <div className="bg-sale px-4 py-2 text-center text-[12px] text-white">Firebase is not configured. Copy frontend/.env.example to frontend/.env.local.</div>}
      <Header />
      <main ref={main} id="main" className="min-h-[100svh] flex-1">
        <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
      </main>
      <Footer />
      <CartDrawer />
      <ChatWidget />
      <ConsentBanner />
    </div>
  );
}
