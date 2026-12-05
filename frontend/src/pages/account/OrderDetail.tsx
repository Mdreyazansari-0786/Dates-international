import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { CUSTOMER_CANCELLABLE, RETURN_REASONS } from '@shared';
import { db } from '@/lib/firebase';
import { errorMessage } from '@/lib/errors';
import { api } from '@/lib/api';
import { useOrder } from '@/lib/useOrder';
import { usePayment } from '@/lib/usePayment';
import { useSite } from '@/context/Settings';
import { useToast } from '@/context/Toast';
import { PageLoader } from '@/components/Layout';
import { Modal } from '@/components/Modal';
import { OrderAddress, OrderItems, OrderTotals, PAYMENT_LABEL, StatusPill, Timeline } from '@/components/OrderBits';
import { formatDate } from '@/lib/util';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';

interface Shipment { awb?: string; courierName?: string; trackingUrl?: string; lastStatus?: string; events?: { status: string; at: number; location?: string }[] }

export default function OrderDetail() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const { order, error } = useOrder(id);
  const { settings } = useSite();
  const toast = useToast();
  const payment = usePayment();
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id || !order?.shipment?.awb) return;
    return onSnapshot(doc(db, 'shipments', id), (s) => setShipment((s.data() as Shipment) ?? null), () => {});
  }, [id, order?.shipment?.awb]);

  if (order === undefined) return <PageLoader />;
  if (!order) return <p>{error || 'Order not found.'}</p>;

  const paymentNotice = sp.get('payment');
  const deliveredAt = [...order.statusHistory].reverse().find((e) => e.status === 'delivered')?.at;
  const canReturn = order.status === 'delivered' && deliveredAt != null && Date.now() - deliveredAt < settings.returnWindowDays * 86400000;
  const canCancel = CUSTOMER_CANCELLABLE.includes(order.status) && order.status !== 'payment_failed';
  const awaitingPayment = order.status === 'placed' && order.paymentMethod === 'razorpay';

  const retry = async () => {
    setBusy(true);
    try {
      const res = await api.retryPayment({ orderId: order.id });
      const out = await payment.run(res);
      setSp({}, { replace: true });
      if (out.status === 'paid') toast('Payment confirmed — thank you!', 'ok');
      else if (out.error) toast(out.error, 'error');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-10">
      {paymentNotice && awaitingPayment && (
        <div role="alert" className="bg-champagne/30 p-4 text-[14px]">
          {paymentNotice === 'failed' ? `Payment did not complete${sp.get('reason') ? `: ${sp.get('reason')}` : ''}.` : 'Payment was not completed.'} Your items are reserved for 30 minutes — you have not been charged.
          <button type="button" className="btn-dark btn-sm ml-0 mt-3 block sm:ml-4 sm:mt-0 sm:inline-flex" onClick={() => void retry()} disabled={busy}>Retry payment</button>
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/account/orders" className="text-[13px] link">← All orders</Link>
          <h1 className="display mt-3 text-3xl md:text-4xl">Order {order.orderNumber}</h1>
          <p className="mt-2 text-[14px] text-smoke">Placed {formatDate(order.createdAt, true)}</p>
        </div>
        <StatusPill status={order.status} />
      </div>

      <section className="border border-line p-5 sm:p-6"><h2 className="label">Progress</h2><Timeline order={order} /></section>

      {order.shipment?.awb && (
        <section className="border border-line p-5 sm:p-6">
          <h2 className="label">Shipment</h2>
          <p className="text-[14px]">{order.shipment.courierName ?? 'Courier'} · AWB <strong>{order.shipment.awb}</strong>{shipment?.lastStatus ? ` · ${shipment.lastStatus}` : ''}</p>
          {order.shipment.trackingUrl && <a href={order.shipment.trackingUrl} target="_blank" rel="noreferrer noopener" className="mt-2 inline-block text-[13px] link">Track on courier website ↗</a>}
          {shipment?.events && shipment.events.length > 0 && (
            <ol className="mt-4 space-y-2 border-l border-line pl-4 text-[13px]">
              {shipment.events.map((e, i) => <li key={i}><strong>{e.status}</strong> · {formatDate(e.at, true)}{e.location ? ` · ${e.location}` : ''}</li>)}
            </ol>
          )}
        </section>
      )}

      <div className="grid gap-10 md:grid-cols-[1.4fr_1fr]">
        <section><h2 className="label">Items</h2><OrderItems order={order} /></section>
        <div className="space-y-8">
          <section><h2 className="label">Payment</h2><p className="text-[14px]">{order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online (Razorpay)'} · <strong>{PAYMENT_LABEL[order.paymentStatus]}</strong></p></section>
          <section><h2 className="label">Total</h2><OrderTotals order={order} /></section>
          <section><h2 className="label">Delivery address</h2><OrderAddress order={order} /></section>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 border-t border-line pt-8">
        {awaitingPayment && !paymentNotice && <button type="button" className="btn-dark" onClick={() => void retry()} disabled={busy}>Complete payment</button>}
        {canReturn && <button type="button" className="btn-dark" onClick={() => setReturnOpen(true)}>Request return</button>}
        {canCancel && <button type="button" className="btn-outline" onClick={() => setCancelOpen(true)}>Cancel order</button>}
        {!['placed', 'payment_failed'].includes(order.status) && <Link to={`/account/orders/${order.id}/invoice`} className="btn-outline">Invoice</Link>}
        <Link to="/help/contact" className="btn-outline">Get help</Link>
      </div>
      {order.status === 'delivered' && !canReturn && <p className="text-[13px] text-smoke">The {settings.returnWindowDays}-day return window for this order has closed.</p>}

      <CancelDialog open={cancelOpen} onClose={() => setCancelOpen(false)} orderId={order.id} prepaid={order.paymentStatus === 'paid'} />
      <ReturnDialog open={returnOpen} onClose={() => setReturnOpen(false)} order={order} />
      {payment.dialog}
    </div>
  );
}

function CancelDialog({ open, onClose, orderId, prepaid }: { open: boolean; onClose: () => void; orderId: string; prepaid: boolean }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();
  return (
    <Modal open={open} onClose={onClose} title="Cancel order">
      <form className="space-y-4 p-6" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        try { await api.cancelMyOrder({ orderId, reason: reason.trim() || undefined }); toast('Order cancelled', 'ok'); onClose(); }
        catch (e2) { setErr(errorMessage(e2)); } finally { setBusy(false); }
      }}>
        <p className="text-[14px]">Are you sure? {prepaid ? 'Your refund will be started to the original payment method (usually 5–7 working days).' : 'Nothing has been charged.'}</p>
        <div><label className="label" htmlFor="cx-reason">Reason (optional)</label><textarea id="cx-reason" className="field-area" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        {err && <p role="alert" className="text-[13px] text-sale">{err}</p>}
        <div className="flex gap-3"><button className="btn-dark" disabled={busy} aria-busy={busy}>{busy ? 'Cancelling…' : 'Yes, cancel order'}</button><button type="button" className="btn-outline" onClick={onClose}>Keep order</button></div>
      </form>
    </Modal>
  );
}

function ReturnDialog({ open, onClose, order }: { open: boolean; onClose: () => void; order: NonNullable<ReturnType<typeof useOrder>['order']> }) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState(RETURN_REASONS[0]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();
  const items = Object.entries(qty).filter(([, q]) => q > 0).map(([variantId, q]) => ({ variantId, qty: q }));
  return (
    <Modal open={open} onClose={onClose} title="Request a return" wide>
      <form className="space-y-5 p-6" onSubmit={async (e) => {
        e.preventDefault(); setErr('');
        if (!items.length) return setErr('Choose at least one item to return.');
        setBusy(true);
        try { await api.requestReturn({ orderId: order.id, items, reason, comment: comment.trim() || undefined }); toast('Return requested — we will email you pickup details', 'ok'); onClose(); }
        catch (e2) { setErr(errorMessage(e2)); } finally { setBusy(false); }
      }}>
        <ul className="divide-y divide-line">
          {order.items.map((it) => (
            <li key={it.variantId} className="flex items-center gap-4 py-3 text-[14px]">
              <ResponsiveImage src={it.image} alt="" sizes="48px" className="aspect-[4/5] w-12 object-cover" />
              <span className="flex-1">{it.name}<span className="block text-[12px] text-smoke">{it.colour} · {it.size}</span></span>
              <label className="text-[13px]">Qty&nbsp;
                <select value={qty[it.variantId] ?? 0} onChange={(e) => setQty({ ...qty, [it.variantId]: Number(e.target.value) })} className="h-9 border border-line px-2">
                  {Array.from({ length: it.qty + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
                </select>
              </label>
            </li>
          ))}
        </ul>
        <div><label className="label" htmlFor="rt-reason">Reason</label><select id="rt-reason" className="field" value={reason} onChange={(e) => setReason(e.target.value)}>{RETURN_REASONS.map((r) => <option key={r}>{r}</option>)}</select></div>
        <div><label className="label" htmlFor="rt-comment">Details (optional)</label><textarea id="rt-comment" className="field-area" rows={3} maxLength={600} value={comment} onChange={(e) => setComment(e.target.value)} /></div>
        <p className="text-[12px] text-smoke">Items must be unworn with tags attached. Once we receive and check them, your refund goes to the original payment method (COD orders: bank transfer or UPI).</p>
        {err && <p role="alert" className="text-[13px] text-sale">{err}</p>}
        <button className="btn-dark" disabled={busy} aria-busy={busy}>{busy ? 'Submitting…' : 'Submit return request'}</button>
      </form>
    </Modal>
  );
}
