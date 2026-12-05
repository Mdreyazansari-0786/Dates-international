import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router';
import { useAuth } from '@/context/Auth';
import { PageLoader } from '@/components/Layout';
import { Seo } from '@/components/Seo';
import { IconMenu, IconClose } from '@/components/Icons';
import { doc, getDoc } from 'firebase/firestore';
import { db, USE_EMULATORS } from '@/lib/firebase';
import { cx } from '@/lib/util';
import { AdminSignIn } from './AdminSignIn';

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

const NAV = [
  ['', 'Dashboard'], ['orders', 'Orders'], ['payments', 'Payments'], ['shipping', 'Shipping & tracking'], ['returns', 'Returns & refunds'],
  ['products', 'Products'], ['categories', 'Categories'], ['media', 'Media'], ['inventory', 'Inventory'], ['coupons', 'Coupons'],
  ['reviews', 'Reviews'], ['customers', 'Customers'], ['reports', 'Reports'],
  ['support', 'Support inbox'], ['settings', 'Content, SEO & team'],
] as const;

/**
 * Admin shell. The claim check here only decides what to *show*; every admin read and write is
 * enforced server-side by Firestore rules (request.auth.token.admin) and requireAdmin() in Cloud Functions.
 */
export default function AdminApp() {
  const { user, isAdmin, loading, refreshClaims, signOut } = useAuth();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [pathname]);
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
      <button type="button" className="btn-outline" onClick={() => void refreshClaims()}>Refresh session</button>
      <button type="button" className="btn-outline" onClick={() => void signOut()}>Use another account</button>
      <Link className="btn-dark" to="/">Back to store</Link>
    </Gate>
  );

  const sidebar = (
    <nav aria-label="Admin" className="flex flex-col gap-0.5 p-3 text-[14px]">
      {NAV.map(([to, label]) => (
        <NavLink key={to} to={`/admin${to ? `/${to}` : ''}`} end={to === ''} className={({ isActive }) => cx('px-3 py-2', isActive ? 'bg-ink text-white' : 'text-neutral-700 hover:bg-bone')}>{label}</NavLink>
      ))}
      <Link to="/" className="mt-6 px-3 py-2 text-smoke hover:text-ink">← View store</Link>
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#fafaf9]">
      <Seo title="Admin" noindex />
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-paper px-4">
        <div className="flex items-center gap-3">
          <button type="button" className="lg:hidden" onClick={() => setMenu((m) => !m)} aria-label="Toggle menu">{menu ? <IconClose /> : <IconMenu />}</button>
          <Link to="/admin" className="flex items-center gap-2"><img src="/brand/dates-badge-64.png" alt="" className="h-7 w-7" /><span className="font-semibold tracking-[0.25em]">DATES</span><span className="text-[11px] uppercase tracking-[0.2em] text-smoke">Admin</span></Link>
        </div>
        <div className="flex items-center gap-3 text-[12px] text-smoke">{USE_EMULATORS && <span className="bg-champagne/40 px-2 py-1 text-ink">Emulator · demo data</span>}<span className="hidden sm:inline">{user.email}</span></div>
      </header>
      <div className="flex">
        <aside className={cx('fixed inset-y-14 left-0 z-20 w-60 overflow-y-auto border-r border-line bg-paper transition-transform lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:translate-x-0', menu ? 'translate-x-0' : '-translate-x-full')}>{sidebar}</aside>
        <main className="min-w-0 flex-1 p-4 md:p-8">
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
  );
}

function Gate({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-bone p-6 text-center">
      <Seo title="Admin" noindex />
      <div className="rise-in w-full max-w-lg border border-line bg-paper px-8 py-12 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.25)]">
        <img src="/brand/dates-badge-128.png" alt="" className="mx-auto h-16 w-16" />
        <p className="eyebrow mt-6">DATES Admin</p>
        <h1 className="display mt-3 text-3xl">{title}</h1>
        <p className="mt-3 text-smoke">{body}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div>
      </div>
    </div>
  );
}
