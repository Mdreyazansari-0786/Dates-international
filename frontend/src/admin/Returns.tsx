import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where, type QueryConstraint } from 'firebase/firestore';
import type { ReturnRequest, ReturnStatus, Order } from '@shared';
import { RETURN_STATUS_LABEL, formatINR } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { adminApi } from './adminApi';
import { AdminPage, Table, Td, btnGhost, inputCls, toPaise, toRupees } from './ui';

const NEXT: Record<ReturnStatus, ('approved' | 'rejected' | 'picked_up' | 'received')[]> = {
  requested: ['approved', 'rejected'], approved: ['picked_up', 'received'], picked_up: ['received'], received: [], rejected: [], refunded: [],
};

const ACTION = { approved: 'Approve', rejected: 'Reject', picked_up: 'Mark picked up', received: 'Mark received (restock)' } as const;

export default function Returns() {
  const toast = useToast();
  const [status, setStatus] = useState<ReturnStatus | ''>('requested');
  const [rows, setRows] = useState<ReturnRequest[] | null>(null);
  const [orders, setOrders] = useState<Record<string, Order>>({});
  const load = async () => {
    const c: QueryConstraint[] = status ? [where('status', '==', status)] : [];
    const s = await getDocs(query(collection(db, 'returns'), ...c, orderBy('createdAt', 'desc'), limit(100)));
    const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReturnRequest, 'id'>) }) as ReturnRequest);
    setRows(list);
    const os = await Promise.all([...new Set(list.map((r) => r.orderId))].map(async (id) => {
      const o = await getDoc(doc(db, 'orders', id));
      return o.exists() ? ({ id, ...(o.data() as Omit<Order, 'id'>) } as Order) : null;
    }));
    setOrders(Object.fromEntries(os.filter(Boolean).map((o) => [o!.id, o!])));
  };
  useEffect(() => { void load().catch((e) => toast(errorMessage(e), 'error')); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [status]);

  const act = async (r: ReturnRequest, to: (typeof NEXT)[ReturnStatus][number]) => {
    if (to === 'rejected' && !confirm('Reject this return? The order goes back to Delivered.')) return;
    try { await adminApi.updateReturn({ returnId: r.id, status: to }); toast(`Return ${to.replace('_', ' ')}`, 'ok'); await load(); }
    catch (e) { toast(errorMessage(e), 'error'); }
  };

  const [booking, setBooking] = useState('');
  const bookPickup = async (r: ReturnRequest) => {
    setBooking(r.id);
    try { const x = await adminApi.createReturnPickup({ returnId: r.id }); toast(`Pickup booked: ${x.courierName} · AWB ${x.awb}`, 'ok'); await load(); }
    catch (e) { toast(errorMessage(e), 'error'); await load(); } finally { setBooking(''); }
  };

  return (
    <AdminPage title="Returns & refunds" subtitle="Approve → book the courier pickup → picked up (updated by the courier) → received (restocks the returned items) → refund.">
      <select className={`${inputCls} w-56`} value={status} onChange={(e) => setStatus(e.target.value as ReturnStatus | '')} aria-label="Status">
        <option value="">All</option>{(Object.keys(RETURN_STATUS_LABEL) as ReturnStatus[]).map((s) => <option key={s} value={s}>{RETURN_STATUS_LABEL[s]}</option>)}
      </select>
      <Table head={['Order', 'Requested', 'Items', 'Reason', 'Status', 'Actions', 'Refund']} empty={rows !== null && !rows.length}>
        {rows?.map((r) => {
          const o = orders[r.orderId];
          return (
            <tr key={r.id} className="align-top">
              <Td><Link to={`/admin/orders/${r.orderId}`} className="font-medium link">{r.orderNumber}</Link><span className="block text-[11px] text-smoke">{o?.paymentMethod?.toUpperCase()}</span></Td>
              <Td>{formatDate(r.createdAt, true)}</Td>
              <Td>{r.items.map((i) => { const line = o?.items.find((l) => l.variantId === i.variantId); return <div key={i.variantId}>{i.qty} × {line ? `${line.name} (${line.colour}/${line.size})` : i.variantId}</div>; })}</Td>
              <Td>{r.reason}{r.comment && <span className="block text-[12px] text-smoke">“{r.comment}”</span>}</Td>
              <Td>{RETURN_STATUS_LABEL[r.status]}</Td>
              <Td><div className="flex flex-col gap-1">
                {r.status === 'approved' && r.pickup?.status !== 'booked' && <button type="button" className={btnGhost} disabled={booking === r.id} onClick={() => void bookPickup(r)}>{booking === r.id ? 'Booking…' : r.pickup?.status === 'failed' ? 'Retry courier pickup' : 'Book courier pickup'}</button>}
                {r.pickup?.status === 'booked' && <span className="text-[12px]">Pickup: {r.pickup.courierName} · AWB <span className="font-mono">{r.pickup.awb}</span>{r.pickup.lastStatus ? ` · ${r.pickup.lastStatus}` : ''}</span>}
                {r.pickup?.status === 'failed' && <span className="text-[12px] text-sale">Pickup not booked: {r.pickup.error}</span>}
                {NEXT[r.status].map((to) => <button key={to} type="button" className={btnGhost} onClick={() => void act(r, to)}>{ACTION[to]}</button>)}</div></Td>
              <Td>{r.status === 'received' && o ? <RefundForm r={r} order={o} onDone={load} /> : r.status === 'refunded' ? formatINR(r.refundAmount ?? 0) : '—'}</Td>
            </tr>
          );
        })}
      </Table>
    </AdminPage>
  );
}

function RefundForm({ r, order, onDone }: { r: ReturnRequest; order: Order; onDone: () => Promise<void> }) {
  const toast = useToast();
  // Suggested amount: item value minus a proportional share of any coupon discount.
  const share = order.pricing.subtotal ? (r.refundAmount ?? 0) * (1 - order.pricing.discount / order.pricing.subtotal) : 0;
  const [amt, setAmt] = useState(toRupees(Math.round(share)));
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex flex-col gap-1" onSubmit={async (e) => {
      e.preventDefault();
      const amount = toPaise(amt);
      if (!amount || amount <= 0) return toast('Enter an amount', 'error');
      if (!confirm(`Refund ${formatINR(amount)} ${order.paymentMethod === 'cod' ? '— confirm you have paid this by bank transfer/UPI' : 'via Razorpay'}?`)) return;
      setBusy(true);
      try { await adminApi.refund({ orderId: r.orderId, amount, returnId: r.id }); toast('Refund recorded', 'ok'); await onDone(); }
      catch (e2) { toast(errorMessage(e2), 'error'); } finally { setBusy(false); }
    }}>
      <input className="field h-8 w-28 px-2 text-[12px]" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Refund amount (₹)" />
      <button className={btnGhost} disabled={busy}>{order.paymentMethod === 'cod' ? 'Record refund' : 'Refund'}</button>
    </form>
  );
}
