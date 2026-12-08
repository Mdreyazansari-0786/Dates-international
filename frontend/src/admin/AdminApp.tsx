import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router';
import { useAuth } from '@/context/Auth';
import { PageLoader } from '@/components/Layout';
import { Seo } from '@/components/Seo';
import { IconMenu, IconClose } from '@/components/Icons';
import { doc, getDoc } from 'firebase/firestore';
import { db, USE_EMULATORS } from '@/lib/firebase';
import { cx } from '@/lib/util';
import { AdminSignIn } from './AdminSignIn';
import { AdminIcon } from './icons';

const Dashboard = lazy(() => import('./Dashboard'));
const Orders = lazy(() => import('./Orders'));
const OrderAdmin = lazy(() => import('./OrderAdmin'));
const Products = lazy(() => import('./Products'));
const ProductEditor = lazy(() => import('./ProductEditor'));
const Categories = lazy(() => import('./Categories'));
const Inventory = lazy(() => import('./Inventory'));
const Returns = lazy(() => import('./Returns'));
const Coupons = lazy(() => import('./Coupons'));
const Reviews = lazy(() => import('./Reviews'));
const Customers = lazy(() => import('./Customers'));
const Reports = lazy(() => import('./Reports'));
const Support = lazy(() => import('./Support'));
const SettingsPage = lazy(() => import('./Settings'));
const Payments = lazy(() => import('./Payments'));
const Shipping = lazy(() => import('./Shipping'));
const Media = lazy(() => import('./Media'));

// Same links and labels as before, grouped into sections: [path, label, icon]
type NavItem = readonly [path: string, label: string, icon: string];
const NAV_GROUPS: readonly (readonly [string, readonly NavItem[]])[] = [
  ['Overview', [['', 'Dashboard', 'dashboard'], ['reports', 'Reports', 'reports']]],
  ['Sales', [['orders', 'Orders', 'orders'], ['payments', 'Payments', 'payments'], ['shipping', 'Shipping & tracking', 'shipping'], ['returns', 'Returns & refunds', 'returns']]],
  ['Catalogue', [['products', 'Products', 'products'], ['categories', 'Categories', 'categories'], ['media', 'Media', 'media'], ['inventory', 'Inventory', 'inventory']]],
  ['Marketing', [['coupons', 'Coupons', 'coupons'], ['reviews', 'Reviews', 'reviews']]],
  ['People', [['customers', 'Customers', 'customers'], ['support', 'Support inbox', 'support']]],
  ['Store', [['settings', 'Content, SEO & team', 'settings']]],
];
const NAV: NavItem[] = NAV_GROUPS.flatMap(([, items]) => items);
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

/**
 * Admin shell. The claim check here only decides what to *show*; every admin read and write is
 * enforced server-side by Firestore rules (request.auth.token.admin) and requireAdmin() in Cloud Functions.
 */
export default function AdminApp() {
  const { user, isAdmin, loading, refreshClaims, signOut } = useAuth();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [pathname]);
  // Page change: the new admin page fades up (Web Animations API: nothing re-mounts, no state is lost).
  const main = useRef<HTMLElement>(null);
  const firstPage = useRef(true);
  useEffect(() => {
    if (firstPage.current) { firstPage.current = false; return; }
    const el = main.current;
    if (!el?.animate) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.animate(reduce ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: reduce ? 180 : 320, easing: EASE_OUT });
  }, [pathname]);
  // The server and rules also require an adminUsers record (the claim alone can be up to an hour stale after removal).
  const [registered, setRegistered] = useState<boolean | null>(null);
  useEffect(() => {
    if (!user || !isAdmin) { setRegistered(null); return; }
    let live = true;
    getDoc(doc(db, 'adminUsers', user.uid)).then((s) => live && setRegistered(s.exists()), () => live && setRegistered(false));
    return () => { live = false; };
  }, [user, isAdmin]);

  if (loading || (user && isAdmin && registered === null)) return <PageLoader />;
  if (!user) return <AdminSignIn />;
  if (!isAdmin || !registered) return (
    <Gate title="No admin access" body="This account does not have admin access. If access was just granted, refresh your session.">
      <button type="button" className="btn-ghost-light" onClick={() => void refreshClaims()}>Refresh session</button>
      <button type="button" className="btn-ghost-light" onClick={() => void signOut()}>Use another account</button>
      <Link className="btn-gold" to="/">Back to store</Link>
    </Gate>
  );

  const section = pathname.replace(/^\/admin\/?/, '').split('/')[0];
  const current = NAV.find(([to]) => to === section)?.[1] ?? 'Dashboard';
  const initial = (user.displayName || user.email || '?').trim().charAt(0).toUpperCase();

  const sidebar = (
    <nav aria-label="Admin" className="flex min-h-full flex-col gap-6 px-3 pb-6 pt-5 text-[14px]">
      {NAV_GROUPS.map(([group, items]) => (
        <div key={group}>
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.26em] text-white/45">{group}</p>
          <ul className="space-y-0.5">
            {items.map(([to, label, icon]) => (
              <li key={to}>
                <NavLink to={`/admin${to ? `/${to}` : ''}`} end={to === ''}
                  className={({ isActive }) => cx('side-link flex items-center gap-3 rounded-md px-3 py-2', isActive ? 'bg-white/[0.08] text-white' : 'text-white/70 hover:bg-white/[0.04] hover:text-white')}>
                  {({ isActive }) => <><AdminIcon name={icon} className={isActive ? 'text-champagne' : 'text-white/50'} />{label}</>}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="mt-auto space-y-0.5 border-t border-white/10 pt-4">
        <Link to="/" className="flex items-center gap-3 rounded-md px-3 py-2 text-white/70 transition-colors hover:bg-white/[0.04] hover:text-white"><AdminIcon name="store" className="text-white/50" />View store</Link>
        <button type="button" onClick={() => void signOut()} className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-white/70 transition-colors hover:bg-white/[0.04] hover:text-white"><AdminIcon name="signout" className="text-white/50" />Sign out</button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-ivory">
      <Seo title="Admin" noindex />
      <div className="flex">
        {/* Sidebar: deep black with champagne accents; slides in over the page on small screens */}
        <aside className={cx('fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-ink text-white transition-transform duration-300 ease-luxe lg:sticky lg:top-0 lg:h-screen lg:translate-x-0', menu ? 'translate-x-0 shadow-2xl' : '-translate-x-full')}>
          <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-5">
            <Link to="/admin" className="flex items-center gap-2.5"><img src="/brand/dates-badge-64.png" alt="" className="h-8 w-8" /><span className="font-semibold tracking-[0.28em]">DATES</span></Link>
            <span className="rounded-full border border-champagne/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-champagne">Admin</span>
          </div>
          <div className="hide-scrollbar flex-1 overflow-y-auto">{sidebar}</div>
        </aside>
        {menu && <button type="button" aria-label="Close menu" className="fade-in fixed inset-0 z-30 bg-black/40 backdrop-blur-[2px] lg:hidden" onClick={() => setMenu(false)} />}

        <div className="min-w-0 flex-1">
          {/* Top bar: frosted ivory glass over the page */}
          <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line/80 bg-ivory/80 px-4 backdrop-blur-xl backdrop-saturate-150 md:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button type="button" className="press -ml-1 rounded-md p-2 hover:bg-cream lg:hidden" onClick={() => setMenu((m) => !m)} aria-label="Toggle menu">{menu ? <IconClose /> : <IconMenu />}</button>
              <p className="truncate text-[13px] text-smoke"><span className="hidden sm:inline">DATES Admin <span aria-hidden className="mx-1.5 text-champagne-dark">/</span></span><span className="font-medium text-ink">{current}</span></p>
            </div>
            <div className="flex items-center gap-3 text-[12px] text-smoke">
              {USE_EMULATORS && <span className="rounded-full bg-champagne/30 px-2.5 py-1 text-ink">Emulator · demo data</span>}
              <span className="hidden max-w-[220px] truncate md:inline">{user.email}</span>
              <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-ink text-[13px] font-semibold text-champagne ring-2 ring-champagne/30">{initial}</span>
            </div>
          </header>
          <main ref={main} className="mx-auto w-full max-w-[1400px] p-4 md:p-8">
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route index element={<Dashboard />} />
                <Route path="orders" element={<Orders />} />
                <Route path="orders/:id" element={<OrderAdmin />} />
                <Route path="payments" element={<Payments />} />
                <Route path="shipping" element={<Shipping />} />
                <Route path="media" element={<Media />} />
                <Route path="products" element={<Products />} />
                <Route path="products/:id" element={<ProductEditor />} />
                <Route path="categories" element={<Categories />} />
                <Route path="inventory" element={<Inventory />} />
                <Route path="returns" element={<Returns />} />
                <Route path="coupons" element={<Coupons />} />
                <Route path="reviews" element={<Reviews />} />
                <Route path="customers" element={<Customers />} />
                <Route path="reports" element={<Reports />} />
                <Route path="support" element={<Support />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<p>Not found.</p>} />
              </Routes>
            </Suspense>
          </main>
        </div>
      </div>
    </div>
  );
}

function Gate({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="bg-lux-dark relative grid min-h-screen place-items-center overflow-hidden p-6 text-center text-white">
      <Seo title="Admin" noindex />
      <div aria-hidden className="aurora" />
      <div className="glass-dark glass-in relative w-full max-w-lg px-8 py-12">
        <img src="/brand/dates-badge-128.png" alt="" className="mx-auto h-16 w-16" />
        <p className="kicker kicker-light mt-6">DATES Admin</p>
        <h1 className="display mt-3 text-3xl">{title}</h1>
        <p className="mt-3 text-white/70">{body}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div>
      </div>
    </div>
  );
}
