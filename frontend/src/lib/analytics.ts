/**
 * Google Analytics 4, loaded only after the visitor agrees (consent stored on this device).
 * The measurement id comes from Admin → Content, SEO & team → Social & analytics; empty means analytics is off.
 * Purchases are reported only from the confirmation page once the server has confirmed the order (paid or COD).
 */
import type { Order, Product } from '@shared';
import { effectivePrice } from '@shared';

type Params = Record<string, unknown>;
declare global { interface Window { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void } }

const KEY = 'dates.analyticsConsent';
let measurementId = '';
let started = false;
let configured = false;
// Events from a visitor who already agreed, sent before the store settings (and so the measurement id) have loaded.
let pending: [string, Params][] = [];
const listeners = new Set<() => void>();

export type Consent = 'granted' | 'denied' | null;
export const getConsent = (): Consent => { try { const v = localStorage.getItem(KEY); return v === 'granted' || v === 'denied' ? v : null; } catch { return null; } };
export const analyticsAvailable = () => Boolean(measurementId);
export const onConsentChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function setConsent(v: 'granted' | 'denied') {
  try { localStorage.setItem(KEY, v); } catch { /* private mode: ask again next visit */ }
  if (v === 'granted') start();
  else if (window.gtag) window.gtag('consent', 'update', { analytics_storage: 'denied' });
  listeners.forEach((f) => f());
}

/** Called once settings are loaded. Starts analytics only if an id is set and the visitor already agreed. */
export function configureAnalytics(id: string) {
  measurementId = /^G-[A-Z0-9]{4,20}$/.test(id) ? id : '';
  configured = true;
  if (measurementId && getConsent() === 'granted') start();
  else pending = [];
  listeners.forEach((f) => f());
}

function start() {
  if (started || !measurementId) return;
  started = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer!.push(arguments); }; // eslint-disable-line prefer-rest-params
  window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  window.gtag('js', new Date());
  window.gtag('config', measurementId, { send_page_view: false, anonymize_ip: true });
  for (const [e, p] of pending) window.gtag('event', e, p);
  pending = [];
  // Local development never contacts Google; events still go to window.dataLayer so they can be checked.
  if (import.meta.env.VITE_USE_EMULATORS === 'true') return;
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(s);
}

export function track(event: string, params: Params = {}) {
  if (started && window.gtag) { window.gtag('event', event, params); return; }
  if (!configured && getConsent() === 'granted' && pending.length < 20) pending.push([event, params]);
}

const rupees = (paise: number) => Math.round(paise) / 100;
export const itemOf = (p: Product, extra: { variant?: string; qty?: number } = {}) => ({
  item_id: p.sku || p.id, item_name: p.name, item_brand: 'DATES', item_category: p.gender, item_category2: p.categoryId,
  ...(extra.variant ? { item_variant: extra.variant } : {}), price: rupees(effectivePrice(p)), quantity: extra.qty ?? 1,
});

export const trackPageView = (path: string, title: string) => track('page_view', { page_location: location.origin + path, page_path: path, page_title: title });
export const trackViewItem = (p: Product) => track('view_item', { currency: 'INR', value: rupees(effectivePrice(p)), items: [itemOf(p)] });
export const trackAddToCart = (p: Product, variant: string, qty: number) => track('add_to_cart', { currency: 'INR', value: rupees(effectivePrice(p) * qty), items: [itemOf(p, { variant, qty })] });

/** Report a purchase once per order, and only for an order the server has confirmed. */
export function trackPurchase(o: Order) {
  if (o.status !== 'payment_confirmed' && o.status !== 'cod_confirmed' && !(o.paymentStatus === 'paid')) return;
  const k = `dates.purchaseSent.${o.id}`;
  try { if (localStorage.getItem(k)) return; } catch { /* ignore */ }
  if (!started && (configured || getConsent() !== 'granted')) return; // not allowed, or analytics is off
  track('purchase', {
    transaction_id: o.orderNumber, currency: 'INR', value: rupees(o.pricing.total), shipping: rupees(o.pricing.shipping + o.pricing.codFee),
    ...(o.coupon ? { coupon: o.coupon.code } : {}),
    items: o.items.map((i) => ({ item_id: i.sku, item_name: i.name, item_variant: `${i.colour} / ${i.size}`, price: rupees(i.unitPrice), quantity: i.qty })),
  });
  try { localStorage.setItem(k, '1'); } catch { /* ignore */ }
}
