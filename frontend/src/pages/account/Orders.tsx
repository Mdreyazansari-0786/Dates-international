import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import type { Order } from '@shared';
import { formatINR } from '@shared';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { StatusPill } from '@/components/OrderBits';
import { formatDate } from '@/lib/util';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';

export default function Orders() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[] | null>(null);
  useEffect(() => {
    if (!user) return;
    getDocs(query(collection(db, 'orders'), where('userId', '==', user.uid), orderBy('createdAt', 'desc')))
      .then((s) => setOrders(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }) as Order))).catch(() => setOrders([]));
  }, [user]);
  return (
    <div>
      <h1 className="display mb-8 text-4xl">Orders</h1>
      {orders === null ? <div className="space-y-3">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-28" />)}</div>
        : orders.length === 0 ? <p className="text-smoke">You have not placed any orders yet.</p>
        : (
          <ul className="space-y-4">
            {orders.map((o) => (
              <li key={o.id} className="border border-line">
                <Link to={`/account/orders/${o.id}`} className="block p-5 hover:bg-bone">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><p className="font-medium">{o.orderNumber}</p><p className="text-[13px] text-smoke">{formatDate(o.createdAt)} · {o.items.reduce((s, i) => s + i.qty, 0)} items · {formatINR(o.pricing.total)}</p></div>
                    <StatusPill status={o.status} />
                  </div>
                  <div className="mt-4 flex gap-2">{o.items.slice(0, 5).map((i) => <ResponsiveImage key={i.variantId} src={i.image} alt={i.name} sizes="56px" className="aspect-[4/5] w-14 object-cover" />)}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
