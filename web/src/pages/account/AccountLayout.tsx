import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/context/Auth';
import { PageLoader } from '@/components/Layout';
import { Seo } from '@/components/Seo';
import { cx } from '@/lib/util';

const LINKS = [
  ['/account', 'Overview'], ['/account/orders', 'Orders'], ['/account/returns', 'Returns & refunds'], ['/account/wishlist', 'Wishlist'],
  ['/account/addresses', 'Addresses'], ['/account/profile', 'Profile'], ['/account/reviews', 'My reviews'], ['/account/notifications', 'Notifications'],
] as const;

export default function AccountLayout() {
  const { user, loading, signOut, isAdmin } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <PageLoader />;
  // The wishlist works for guests too (stored on this device).
  if (!user && pathname !== '/account/wishlist') return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />;
  return (
    <div className="container-x grid grid-cols-1 gap-10 py-10 md:py-14 lg:grid-cols-[220px_1fr]">
      <Seo title="My account" noindex />
      <aside className="min-w-0">
        <p className="eyebrow mb-5">My account</p>
        <nav aria-label="Account" className="hide-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:px-0">
          {LINKS.filter(([to]) => user || to === '/account/wishlist').map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/account'} className={({ isActive }) => cx('shrink-0 px-3 py-2 text-[14px] lg:px-0', isActive ? 'font-semibold underline underline-offset-8' : 'text-smoke hover:text-ink')}>{label}</NavLink>
          ))}
          {isAdmin && <NavLink to="/admin" className="shrink-0 px-3 py-2 text-[14px] text-champagne-dark lg:px-0">Admin panel →</NavLink>}
          {user && <button type="button" onClick={() => void signOut()} className="shrink-0 px-3 py-2 text-left text-[14px] text-smoke hover:text-ink lg:px-0 lg:pt-6">Sign out</button>}
        </nav>
      </aside>
      <div className="min-w-0"><Outlet /></div>
    </div>
  );
}
