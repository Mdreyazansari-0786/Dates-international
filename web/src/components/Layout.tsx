import { Suspense, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Header } from './Header';
import { Footer } from './Footer';
import { CartDrawer } from './CartDrawer';
import { ChatWidget } from './ChatWidget';
import { ConsentBanner } from './ConsentBanner';
import { USE_EMULATORS, firebaseConfigured } from '@/lib/firebase';

export function PageLoader() {
  return <div className="flex min-h-[50vh] items-center justify-center"><span className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-ink" aria-label="Loading" /></div>;
}

export function Layout() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:bg-ink focus:px-4 focus:py-2 focus:text-white">Skip to content</a>
      {USE_EMULATORS && (
        <div className="bg-champagne px-4 py-1 text-center text-[11px] font-medium tracking-wide text-ink no-print">
          Development mode · local Firebase emulators · demo catalogue · payments use the local Razorpay test simulator
        </div>
      )}
      {!firebaseConfigured && <div className="bg-sale px-4 py-2 text-center text-[12px] text-white">Firebase is not configured. Copy web/.env.example to web/.env.local.</div>}
      <Header />
      <main id="main" className="min-h-[100svh] flex-1">
        <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
      </main>
      <Footer />
      <CartDrawer />
      <ChatWidget />
      <ConsentBanner />
    </div>
  );
}
