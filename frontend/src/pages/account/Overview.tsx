import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { sendEmailVerification } from 'firebase/auth';
import type { Order } from '@shared';
import { formatINR } from '@shared';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { useWishlist } from '@/context/Wishlist';
import { StatusPill } from '@/components/OrderBits';
import { formatDate } from '@/lib/util';

export default function Overview() {
  const { user, profile } = useAuth();
  const wl = useWishlist();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (!user) return;
    getDocs(query(collection(db, 'orders'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'), limit(3)))
      .then((s) => setOrders(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }) as Order))).catch(() => setOrders([]));
  }, [user]);
  if (!user) return null;
  return (
    <div className="space-y-10">
      <h1 className="display text-4xl">Hello{profile?.name ? `, ${profile.name.split(' ')[0]}` : ''}.</h1>
      {user.email && !user.emailVerified && user.providerData.some((p) => p.providerId === 'password') && (
        <div className="flex flex-wrap items-center justify-between gap-4 bg-champagne/25 p-4 text-[14px]">
          <span>Please verify your email address to secure your account.</span>
          <button type="button" className="link" disabled={sent} onClick={() => sendEmailVerification(user).then(() => setSent(true))}>{sent ? 'Link sent' : 'Resend link'}</button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {[['/account/orders', 'Orders', 'Track, cancel or return'], ['/account/wishlist', `Wishlist (${wl.ids.length})`, 'Saved for later'], ['/account/addresses', 'Addresses', `${profile?.addresses?.length ?? 0} saved`]].map(([to, t, d]) => (
          <Link key={to} to={to} className="border border-line p-5 hover:border-ink"><p className="font-medium">{t}</p><p className="mt-1 text-[13px] text-smoke">{d}</p></Link>
        ))}
      </div>
      <section>
        <div className="mb-4 flex items-center justify-between"><h2 className="label !mb-0">Recent orders</h2><Link to="/account/orders" className="text-[13px] link">View all</Link></div>
        {orders === null ? <div className="skeleton h-20" /> : orders.length === 0 ? <p className="text-smoke">No orders yet. <Link to="/collections/new" className="link">Discover new arrivals</Link></p> : (
          <ul className="divide-y divide-line border-y border-line">
            {orders.map((o) => (
              <li key={o.id}><Link to={`/account/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-3 py-4 text-[14px] hover:bg-bone">
                <span className="font-medium">{o.orderNumber}</span><span className="text-smoke">{formatDate(o.createdAt)}</span><StatusPill status={o.status} /><span>{formatINR(o.pricing.total)}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
