import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import type { ReturnRequest } from '@shared';
import { RETURN_STATUS_LABEL, formatINR } from '@shared';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/Auth';
import { formatDate } from '@/lib/util';
import { useSite } from '@/context/Settings';

interface Refund { id: string; orderId: string; orderNumber?: string; amount: number; status: string; provider: string; createdAt: number }

export default function Returns() {
  const { user } = useAuth();
  const { settings } = useSite();
  const [returns, setReturns] = useState<ReturnRequest[] | null>(null);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  useEffect(() => {
    if (!user) return;
    getDocs(query(collection(db, 'returns'), where('userId', '==', user.uid), orderBy('createdAt', 'desc')))
      .then((s) => setReturns(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReturnRequest, 'id'>) }) as ReturnRequest))).catch(() => setReturns([]));
    getDocs(query(collection(db, 'refunds'), where('userId', '==', user.uid)))
      .then((s) => setRefunds(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Refund, 'id'>) }) as Refund).sort((a, b) => b.createdAt - a.createdAt))).catch(() => {});
  }, [user]);
  return (
    <div className="space-y-12">
      <div>
        <h1 className="display mb-3 text-4xl">Returns &amp; refunds</h1>
        <p className="text-[14px] text-smoke">Start a return from the order page within {settings.returnWindowDays} days of delivery. <Link to="/help/returns" className="link">How returns work</Link></p>
      </div>
      <section>
        <h2 className="label">Return requests</h2>
        {returns === null ? <div className="skeleton h-20" /> : returns.length === 0 ? <p className="text-smoke">No return requests.</p> : (
          <ul className="divide-y divide-line border-y border-line">
            {returns.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4 text-[14px]">
                <div><Link to={`/account/orders/${r.orderId}`} className="font-medium link">{r.orderNumber}</Link><p className="text-smoke">{formatDate(r.createdAt)} · {r.reason} · {r.items.reduce((s, i) => s + i.qty, 0)} item(s)</p>{r.pickup?.status === 'booked' && <p className="text-[13px]">Pickup: {r.pickup.courierName} · AWB {r.pickup.awb}{r.pickup.lastStatus ? ` · ${r.pickup.lastStatus}` : ''}</p>}</div>
                <span className="bg-bone px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]">{RETURN_STATUS_LABEL[r.status]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="label">Refunds</h2>
        {refunds.length === 0 ? <p className="text-smoke">No refunds yet.</p> : (
          <ul className="divide-y divide-line border-y border-line">
            {refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-3 py-4 text-[14px]">
                <Link to={`/account/orders/${r.orderId}`} className="link">{r.orderNumber ?? 'Order'}</Link>
                <span>{formatINR(r.amount)} · {r.provider === 'manual' ? 'Bank transfer / UPI' : 'Original payment method'}</span>
                <span className="text-smoke">{r.status === 'processed' ? 'Refunded' : r.status === 'pending' ? 'In progress' : 'Failed — our team will contact you'} · {formatDate(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
