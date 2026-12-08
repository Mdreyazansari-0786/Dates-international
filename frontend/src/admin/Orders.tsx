import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { collection, getDocs, limit, orderBy, query, startAfter, where, type QueryConstraint, type QueryDocumentSnapshot } from 'firebase/firestore';
import type { Order, OrderStatus } from '@shared';
import { ORDER_STATUS_LABEL, formatINR } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { downloadCsv, formatDate } from '@/lib/util';
import { PAYMENT_LABEL } from '@/components/OrderBits';
import { AdminPage, Table, Td, btnGhost, inputCls, StatusBadge } from './ui';

const PAGE = 50;

export default function Orders() {
  const [sp, setSp] = useSearchParams();
  const status = sp.get('status') ?? '';
  const payment = sp.get('payment') ?? '';
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [orders, setOrders] = useState<Order[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = async (after: QueryDocumentSnapshot | null) => {
    setLoading(true); setErr('');
    try {
      const c: QueryConstraint[] = [];
      const term = (sp.get('q') ?? '').trim().toUpperCase();
      if (/^DT\d{6}-[A-Z0-9]{5}$/.test(term)) c.push(where('orderNumber', '==', term));
      else if (status) c.push(where('status', '==', status));
      else if (payment) c.push(where('paymentStatus', '==', payment));
      c.push(orderBy('createdAt', 'desc'), limit(PAGE));
      if (after) c.push(startAfter(after));
      const s = await getDocs(query(collection(db, 'orders'), ...c));
      const rows = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }) as Order);
      setOrders((prev) => (after ? [...prev, ...rows] : rows));
      setCursor(s.docs[s.docs.length - 1] ?? null);
      setMore(s.size === PAGE);
    } catch (e) { setErr(errorMessage(e)); } finally { setLoading(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(null); }, [status, payment, sp.get('q')]);

  const term = (sp.get('q') ?? '').trim().toLowerCase();
  const shown = term && !/^dt\d{6}-/.test(term)
    ? orders.filter((o) => [o.orderNumber, o.email, o.phone, o.shippingAddress?.name, o.shippingAddress?.pincode, o.shipment?.awb].join(' ').toLowerCase().includes(term))
    : orders;
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); if (k === 'status') n.delete('payment'); if (k === 'payment') n.delete('status'); setSp(n); };

  const exportCsv = () => downloadCsv(`dates-orders-${new Date().toISOString().slice(0, 10)}.csv`, [
    ['Order', 'Date', 'Customer', 'Email', 'Phone', 'City', 'PIN', 'Status', 'Payment method', 'Payment status', 'Items', 'Subtotal', 'Discount', 'Shipping', 'COD fee', 'Total', 'AWB'],
    ...shown.map((o) => [o.orderNumber, new Date(o.createdAt).toISOString(), o.shippingAddress.name, o.email, o.phone, o.shippingAddress.city, o.shippingAddress.pincode, o.status, o.paymentMethod, o.paymentStatus,
      o.items.reduce((s, i) => s + i.qty, 0), o.pricing.subtotal / 100, o.pricing.discount / 100, o.pricing.shipping / 100, o.pricing.codFee / 100, o.pricing.total / 100, o.shipment?.awb ?? '']),
  ]);

  return (
    <AdminPage title="Orders" actions={<button type="button" className={btnGhost} onClick={exportCsv} disabled={!shown.length}>Export CSV</button>}>
      <div className="flex flex-wrap gap-3">
        <form onSubmit={(e) => { e.preventDefault(); set('q', q.trim()); }} className="flex">
          <input className={`${inputCls} w-72`} placeholder="Order no. (exact), or name / email / phone / AWB" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
          <button className={btnGhost}>Search</button>
        </form>
        <select className={`${inputCls} w-52`} value={status} onChange={(e) => set('status', e.target.value)} aria-label="Status filter">
          <option value="">All statuses</option>
          {(Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]).map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
        </select>
        <select className={`${inputCls} w-52`} value={payment} onChange={(e) => set('payment', e.target.value)} aria-label="Payment filter">
          <option value="">All payment states</option>
          {Object.entries(PAYMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {term && !/^dt\d{6}-/.test(term) && <p className="text-[12px] text-smoke">Name/email/phone search filters the orders loaded below. Use “Load more” to search further back.</p>}
      {err && <p className="text-sale">{err}</p>}
      <Table head={['Order', 'Date', 'Customer', 'Items', 'Total', 'Payment', 'Status', 'Shipment']} empty={!loading && !shown.length}>
        {shown.map((o) => (
          <tr key={o.id} className="hover:bg-bone">
            <Td className="whitespace-nowrap"><Link className="font-medium link" to={`/admin/orders/${o.id}`}>{o.orderNumber}</Link>{o.isTest && <span className="ml-1 text-[10px] text-smoke">TEST</span>}</Td>
            <Td>{formatDate(o.createdAt, true)}</Td>
            <Td>{o.shippingAddress?.name}<span className="block text-[11px] text-smoke">{o.shippingAddress?.city} {o.shippingAddress?.pincode}</span></Td>
            <Td>{o.items.reduce((s, i) => s + i.qty, 0)}</Td>
            <Td>{formatINR(o.pricing.total)}</Td>
            <Td>{o.paymentMethod.toUpperCase()}<span className="block text-[11px] text-smoke">{PAYMENT_LABEL[o.paymentStatus]}</span></Td>
            <Td><StatusBadge status={o.status} /></Td>
            <Td>{o.shipment?.awb ?? '—'}</Td>
          </tr>
        ))}
      </Table>
      {more && <button type="button" className={btnGhost} disabled={loading} onClick={() => void load(cursor)}>{loading ? 'Loading…' : 'Load more'}</button>}
    </AdminPage>
  );
}
