import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { collection, doc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { ADMIN_SETTABLE, ORDER_STATUS_LABEL, canTransition, formatINR, type OrderStatus } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { useOrder } from '@/lib/useOrder';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { OrderAddress, OrderItems, OrderTotals, PAYMENT_LABEL, Timeline } from '@/components/OrderBits';
import { adminApi } from './adminApi';
import { AdminPage, Field, Panel, btn, btnDanger, btnGhost, inputCls, toPaise } from './ui';

interface Shipment { awb?: string; courierName?: string; status?: string; lastStatus?: string; labelUrl?: string; manifestUrl?: string; events?: { status: string; at: number; location?: string }[]; shipmentId?: string }
interface Refund { id: string; amount: number; status: string; provider: string; providerRefundId: string | null; createdAt: number; by: string; note: string | null }

export default function OrderAdmin() {
  const { id = '' } = useParams();
  const { order, error } = useOrder(id);
  const toast = useToast();
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [payments, setPayments] = useState<{ id: string; amount: number; status: string; method: string; source: string; at?: number }[]>([]);
  const [next, setNext] = useState<OrderStatus | ''>('');
  const [note, setNote] = useState('');
  const [refundAmt, setRefundAmt] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => onSnapshot(doc(db, 'shipments', id), (s) => setShipment(s.exists() ? (s.data() as Shipment) : null), () => {}), [id]);
  const loadMoney = () => {
    getDocs(query(collection(db, 'refunds'), where('orderId', '==', id))).then((s) => setRefunds(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Refund, 'id'>) })).sort((a, b) => b.createdAt - a.createdAt))).catch(() => {});
    getDocs(query(collection(db, 'payments'), where('orderId', '==', id))).then((s) => setPayments(s.docs.map((d) => ({ id: d.id, ...(d.data() as { amount: number; status: string; method: string; source: string; at?: number }) })))).catch(() => {});
  };
  useEffect(loadMoney, [id]);

  if (order === undefined) return <p>Loading…</p>;
  if (!order) return <p className="text-sale">{error || 'Order not found.'}</p>;

  const run = async (label: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(label);
    try { const r = await fn(); toast(ok, 'ok'); return r; } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(''); }
  };
  const options = ADMIN_SETTABLE.filter((s) => canTransition(order.status, s));
  const refunded = refunds.filter((r) => r.status !== 'failed').reduce((s, r) => s + r.amount, 0);
  const refundable = order.pricing.total - refunded;
  const paid = order.paymentStatus === 'paid' || order.paymentStatus === 'cod_collected' || order.paymentStatus === 'refund_pending' || order.paymentStatus === 'partially_refunded';
  const canShip = ['payment_confirmed', 'cod_confirmed', 'processing', 'packed'].includes(order.status);

  return (
    <AdminPage title={`Order ${order.orderNumber}`} subtitle={`Placed ${formatDate(order.createdAt, true)} · ${ORDER_STATUS_LABEL[order.status]} · ${PAYMENT_LABEL[order.paymentStatus]}`}
      actions={<Link to="/admin/orders" className={btnGhost}>← Orders</Link>}>
      {(order as { needsAttention?: string }).needsAttention && <p className="border border-sale bg-sale/5 p-3 text-[14px] text-sale">{(order as { needsAttention?: string }).needsAttention}</p>}
      <Panel title="Progress"><Timeline order={order} /></Panel>
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Panel title="Items"><OrderItems order={order} /><div className="mt-4 border-t border-line pt-4"><OrderTotals order={order} /></div></Panel>
          <Panel title="Update status">
            {options.length === 0 ? <p className="text-[13px] text-smoke">No manual status changes are allowed from “{ORDER_STATUS_LABEL[order.status]}”.</p> : (
              <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (!next) return; if (next === 'cancelled' && !confirm('Cancel this order and release its stock?')) return; void run('status', () => adminApi.updateOrderStatus({ orderId: order.id, status: next, note: note.trim() || undefined }), `Status set to ${ORDER_STATUS_LABEL[next]}`).then(() => { setNext(''); setNote(''); }); }}>
                <Field label="New status"><select className={`${inputCls} w-56`} value={next} onChange={(e) => setNext(e.target.value as OrderStatus)}><option value="">Choose…</option>{options.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}</select></Field>
                <Field label="Note (optional)"><input className={`${inputCls} w-72`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
                <button className={btn} disabled={!next || busy === 'status'}>Update</button>
              </form>
            )}
            <p className="mt-3 text-[12px] text-smoke">Only transitions allowed by the order workflow are offered; the server re-checks every change. Shipment events from Shiprocket update status automatically.</p>
          </Panel>
          <Panel title="Shipment (Shiprocket)">
            {shipment?.awb || order.shipment?.awb ? (
              <div className="space-y-3 text-[14px]">
                <p>{shipment?.courierName ?? order.shipment?.courierName} · AWB <strong>{shipment?.awb ?? order.shipment?.awb}</strong> · {shipment?.lastStatus ?? shipment?.status ?? order.shipment?.status}</p>
                <div className="flex flex-wrap gap-2">
                  {(['label', 'manifest', 'pickup', 'track'] as const).map((a) => (
                    <button key={a} type="button" className={btnGhost} disabled={Boolean(busy)} onClick={() => void run(a, async () => { const r = await adminApi.shipmentAction({ orderId: order.id, action: a }); if (r.url) window.open(r.url, '_blank', 'noopener'); return r; }, a === 'track' ? 'Tracking refreshed' : `${a[0].toUpperCase()}${a.slice(1)} done`)}>
                      {a === 'label' ? 'Label' : a === 'manifest' ? 'Manifest' : a === 'pickup' ? 'Request pickup' : 'Refresh tracking'}
                    </button>
                  ))}
                  <button type="button" className={btnDanger} disabled={Boolean(busy)} onClick={() => { if (confirm('Cancel this shipment with the courier?')) void run('cancel', () => adminApi.shipmentAction({ orderId: order.id, action: 'cancel' }), 'Shipment cancelled'); }}>Cancel shipment</button>
                </div>
                {shipment?.events && shipment.events.length > 0 && <ol className="max-h-56 space-y-1 overflow-y-auto border-l border-line pl-3 text-[12px]">{shipment.events.map((e, i) => <li key={i}>{formatDate(e.at, true)} · <strong>{e.status}</strong>{e.location ? ` · ${e.location}` : ''}</li>)}</ol>}
              </div>
            ) : canShip ? (
              <div className="space-y-3 text-[14px]">
                <p>Creates the Shiprocket order and assigns an AWB from pickup location Ludhiana (141008). The recommended courier is chosen automatically.</p>
                <button type="button" className={btn} disabled={busy === 'ship'} onClick={() => void run('ship', () => adminApi.createShipment({ orderId: order.id }), 'Shipment created')}>{busy === 'ship' ? 'Creating…' : 'Create shipment & AWB'}</button>
              </div>
            ) : <p className="text-[13px] text-smoke">Shipments can be created once the order is confirmed (paid or COD-confirmed).</p>}
          </Panel>
          <Panel title="Payments & refunds">
            <ul className="space-y-1 text-[13px]">
              {payments.map((p) => <li key={p.id}>Payment {p.id} · {formatINR(p.amount)} · {p.method} · {p.status} · via {p.source}</li>)}
              {!payments.length && <li className="text-smoke">{order.paymentMethod === 'cod' ? 'Cash on Delivery — collected by the courier.' : 'No verified payment recorded.'}</li>}
              {refunds.map((r) => <li key={r.id}>Refund {formatINR(r.amount)} · {r.provider === 'manual' ? 'manual (bank/UPI)' : `Razorpay ${r.providerRefundId}`} · {r.status} · {formatDate(r.createdAt, true)} by {r.by}{r.note ? ` — ${r.note}` : ''}</li>)}
            </ul>
            {paid && refundable > 0 && (
              <form className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4" onSubmit={(e) => {
                e.preventDefault();
                const amount = toPaise(refundAmt);
                if (!amount || amount <= 0 || amount > refundable) return toast(`Enter an amount up to ${formatINR(refundable)}`, 'error');
                if (!confirm(`Refund ${formatINR(amount)} ${order.paymentMethod === 'cod' ? '(record a manual bank/UPI refund)' : 'via Razorpay'}?`)) return;
                void run('refund', () => adminApi.refund({ orderId: order.id, amount, note: refundNote.trim() || undefined }), 'Refund recorded').then(() => { setRefundAmt(''); setRefundNote(''); loadMoney(); });
              }}>
                <Field label={`Refund amount (₹) · max ${formatINR(refundable)}`}><input className={`${inputCls} w-40`} inputMode="decimal" value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)} /></Field>
                <Field label="Note"><input className={`${inputCls} w-64`} value={refundNote} onChange={(e) => setRefundNote(e.target.value)} placeholder={order.paymentMethod === 'cod' ? 'UPI ref / bank txn id' : ''} /></Field>
                <button className={btn} disabled={busy === 'refund'}>{order.paymentMethod === 'cod' ? 'Record manual refund' : 'Refund via Razorpay'}</button>
              </form>
            )}
            {['cancelled', 'payment_failed'].includes(order.status) && !order.stockReleased && (
              <button type="button" className={`${btnGhost} mt-4`} onClick={() => void run('release', () => adminApi.releaseStock({ orderId: order.id }), 'Stock released')}>Release reserved stock</button>
            )}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Customer">
            <div className="space-y-1 text-[14px]"><p>{order.email}</p><p>{order.phone}</p><Link to={`/admin/customers?uid=${order.userId}`} className="text-[12px] link">Customer profile</Link></div>
          </Panel>
          <Panel title="Ship to"><OrderAddress order={order} /><p className="mt-2 text-[13px]">Method: {order.shippingMethod}</p></Panel>
          <Panel title="History">
            <ol className="space-y-2 text-[13px]">{[...order.statusHistory].reverse().map((e, i) => <li key={i}><strong>{ORDER_STATUS_LABEL[e.status]}</strong> · {formatDate(e.at, true)} · {e.by}{e.note ? <span className="block text-smoke">{e.note}</span> : null}</li>)}</ol>
          </Panel>
          {order.coupon && <Panel title="Coupon"><p className="text-[14px]">{order.coupon.code} · −{formatINR(order.coupon.discount)}</p></Panel>}
        </div>
      </div>
    </AdminPage>
  );
}
