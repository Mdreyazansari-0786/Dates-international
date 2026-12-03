import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router';
import { useSite } from '@/context/Settings';
import { analyticsAvailable, configureAnalytics, getConsent, onConsentChange, setConsent, trackPageView } from '@/lib/analytics';

/** Hook: re-render when the analytics id or the visitor's choice changes. */
function useConsentState() {
  return useSyncExternalStore(onConsentChange, () => `${analyticsAvailable()}|${getConsent()}`);
}

/**
 * Asks once before any analytics loads. Shown only when the store has an analytics id configured.
 * Also sends a page view on every route change (only if the visitor agreed).
 */
export function ConsentBanner() {
  const { settings, loaded } = useSite();
  const state = useConsentState();
  const [reopen, setReopen] = useState(false);
  const { pathname, search } = useLocation();
  useEffect(() => { if (loaded) configureAnalytics(settings.analyticsId ?? ''); }, [loaded, settings.analyticsId]);
  useEffect(() => {
    const t = setTimeout(() => trackPageView(pathname + search, document.title), 300); // after <Seo> sets the title
    return () => clearTimeout(t);
  }, [pathname, search, state]);
  useEffect(() => {
    const open = () => setReopen(true);
    window.addEventListener('dates:cookie-settings', open);
    return () => window.removeEventListener('dates:cookie-settings', open);
  }, []);
  const [available, consent] = state.split('|');
  if (available !== 'true' || (consent !== 'null' && !reopen) || pathname.startsWith('/admin')) return null;
  const choose = (v: 'granted' | 'denied') => { setConsent(v); setReopen(false); };
  return (
    <div role="dialog" aria-live="polite" aria-label="Analytics cookies" className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-xl border border-line bg-paper p-4 text-[13px] shadow-lg sm:inset-x-auto sm:left-4">
      <p>We'd like to use Google Analytics cookies to understand how the shop is used and improve it. No advertising cookies. <Link to="/help/privacy" className="link">Privacy policy</Link></p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn-dark btn-sm" onClick={() => choose('granted')}>Allow analytics</button>
        <button type="button" className="btn-outline btn-sm" onClick={() => choose('denied')}>No thanks</button>
      </div>
    </div>
  );
}

/** Footer link to change the choice later. Hidden when analytics is not configured. */
export function CookieSettingsLink({ className }: { className?: string }) {
  const [available] = useConsentState().split('|');
  if (available !== 'true') return null;
  return <button type="button" className={className} onClick={() => window.dispatchEvent(new Event('dates:cookie-settings'))}>Cookie settings</button>;
}
