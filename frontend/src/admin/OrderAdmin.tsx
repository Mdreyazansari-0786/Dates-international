import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { collection, doc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { ADMIN_SETTABLE, ORDER_STATUS_LABEL, canTransition, formatINR, type OrderStatus } from '@shared';
import { db, errorMessage } from '@/lib/firebase';
import { downloadInvoicePdf } from '@/lib/invoicePdf';
import { useOrder } from '@/lib/useOrder';
import { useToast } from '@/context/Toast';
import { formatDate } from '@/lib/util';
import { OrderAddress, OrderItems, OrderTotals, PAYMENT_LABEL, Timeline } from '@/components/OrderBits';
import { adminApi, type ShippingQuote } from './adminApi';
import { AdminPage, Field, Panel, btn, btnDanger, btnGhost, inputCls, toPaise } from './ui';

interface Shipment { awb?: string; courierName?: string; status?: string; history?: { awb: string | null; courierName: string | null }[]; lastError?: string; lastStatus?: string; labelUrl?: string; manifestUrl?: string; events?: { status: string; at: number; location?: string }[]; shipmentId?: string }
interface Refund { id: string; amount: number; status: string; provider: string; providerRefundId: string | null; createdAt: number; by: string; note: string | null }
interface InvoiceMail { id: string; to: string; status: 'queued' | 'sent' | 'failed' | 'skipped'; error: string | null; createdAt: number }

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
  const [invoiceMails, setInvoiceMails] = useState<InvoiceMail[]>([]);

  useEffect(() => onSnapshot(doc(db, 'shipments', id), (s) => setShipment(s.exists() ? (s.data() as Shipment) : null), () => {}), [id]);
  const loadMoney = () => {
    getDocs(query(collection(db, 'refunds'), where('orderId', '==', id))).then((s) => setRefunds(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Refund, 'id'>) })).sort((a, b) => b.createdAt - a.createdAt))).catch(() => {});
    getDocs(query(collection(db, 'payments'), where('orderId', '==', id))).then((s) => setPayments(s.docs.map((d) => ({ id: d.id, ...(d.data() as { amount: number; status: string; method: string; source: string; at?: number }) })))).catch(() => {});
  };
  useEffect(loadMoney, [id]);
  useEffect(() => onSnapshot(query(collection(db, 'notifications'), where('orderId', '==', id), where('template', '==', 'invoice')),
    (s) => setInvoiceMails(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceMail, 'id'>) })).sort((a, b) => b.createdAt - a.createdAt)), () => {}), [id]);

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
  const liveShipment = Boolean(shipment?.awb && shipment.status !== 'cancelled');

  return (
    <AdminPage title={`Order ${order.orderNumber}`} subtitle={`Placed ${formatDate(order.createdAt, true)} · ${ORDER_STATUS_LABEL[order.status]} · ${PAYMENT_LABEL[order.paymentStatus]}`}
      actions={<><Link to="/admin/orders" className={btnGhost}>← Orders</Link>{!['placed', 'payment_failed'].includes(order.status) && <Link to={`/account/orders/${order.id}/invoice`} className={btnGhost}>Invoice</Link>}</>}>
      {order.needsAttention && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-sale bg-sale/5 p-3 text-[14px] text-sale">
          <p>{order.needsAttention}</p>
          <button type="button" className={btnGhost} disabled={Boolean(busy)} onClick={() => {
            const note = prompt('What was done? (kept in the order log)');
            if (note?.trim()) void run('resolve', () => adminApi.resolveAttention({ orderId: order.id, note: note.trim() }), 'Marked as resolved');
          }}>Mark resolved</button>
        </div>
      )}
      {order.attentionLog?.length ? (
        <details className="text-[13px] text-smoke"><summary className="cursor-pointer">Resolved issues</summary>
          <ul className="mt-2 space-y-1">{order.attentionLog!.map((l, i) => <li key={i}>{formatDate(l.at, true)} · {l.by}: <span className="text-ink">{l.resolution}</span> — was: {l.flag}</li>)}</ul>
        </details>
      ) : null}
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
            {liveShipment ? (
              <div className="space-y-3 text-[14px]">
                <p>{shipment?.courierName ?? order.shipment?.courierName} · AWB <strong>{shipment?.awb ?? order.shipment?.awb}</strong> · {shipment?.lastStatus ?? shipment?.status ?? order.shipment?.status}</p>
                <div className="flex flex-wrap gap-2">
                  {(['label', 'pickup', 'manifest', 'track'] as const).map((a) => (
                    <button key={a} type="button" className={btnGhost} disabled={Boolean(busy)} onClick={() => void run(a, async () => { const r = await adminApi.shipmentAction({ orderId: order.id, action: a }); if (r.url) window.open(r.url, '_blank', 'noopener'); return r; }, a === 'track' ? 'Tracking refreshed' : `${a[0].toUpperCase()}${a.slice(1)} done`)}>
                      {a === 'label' ? 'Label' : a === 'manifest' ? 'Manifest' : a === 'pickup' ? 'Request pickup' : 'Refresh tracking'}
                    </button>
                  ))}
                  <button type="button" className={btnDanger} disabled={Boolean(busy)} onClick={() => { if (confirm('Cancel this shipment with the courier?')) void run('cancel', () => adminApi.shipmentAction({ orderId: order.id, action: 'cancel' }), 'Shipment cancelled'); }}>Cancel shipment</button>
                </div>
                <p className="text-[12px] text-smoke">Print the label and stick it on the parcel, request the pickup, then download the manifest and hand it to the courier with the parcel. Tracking updates arrive by themselves; Refresh tracking fetches the latest now.</p>
                {shipment?.events && shipment.events.length > 0 && <ol className="max-h-56 space-y-1 overflow-y-auto border-l border-line pl-3 text-[12px]">{shipment.events.map((e, i) => <li key={i}>{formatDate(e.at, true)} · <strong>{e.status}</strong>{e.location ? ` · ${e.location}` : ''}</li>)}</ol>}
              </div>
            ) : canShip ? (
              <ShipmentCreator orderId={order.id} express={order.shippingMethod === 'express'} cod={order.paymentMethod === 'cod'} busy={busy} run={run}
                previous={shipment?.status === 'cancelled' ? shipment.history?.length ? 'A previous shipment was cancelled. Creating a new one gives a new courier reference and AWB.' : 'The previous shipment was cancelled. Creating a new one gives a new AWB.' : null}
                lastError={shipment?.lastError ?? null} />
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
          <InvoicePanel order={order} mails={invoiceMails} busy={busy} run={run} />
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

/** Courier choice with live rates and delivery estimates from Shiprocket (pickup: Ludhiana 141008). */
function ShipmentCreator({ orderId, express, cod, busy, run, previous, lastError }: {
  orderId: string; express: boolean; cod: boolean; busy: string; previous: string | null; lastError: string | null;
  run: (label: string, fn: () => Promise<unknown>, ok: string) => Promise<unknown>;
}) {
  const [quote, setQuote] = useState<ShippingQuote | null>(null);
  const [courierId, setCourierId] = useState<number | null>(null);
  const [weight, setWeight] = useState('');
  const [slower, setSlower] = useState(false);
  const load = async () => {
    const q = (await run('quote', () => adminApi.shippingQuote({ orderId, weightKg: Number(weight) || null }), 'Courier rates loaded')) as ShippingQuote | undefined;
    if (!q) return;
    setQuote(q);
    setCourierId(q.suggestedCourierId);
    if (!weight) setWeight(String(q.parcel.weightKg));
  };
  const chosen = quote?.couriers.find((c) => c.courierId === courierId);
  const slowExpress = express && chosen != null && !(chosen.etdDays != null && chosen.etdDays <= 1);
  return (
    <div className="space-y-3 text-[14px]">
      {previous && <p className="text-[13px] text-smoke">{previous}</p>}
      {lastError && <p className="text-[13px] text-sale">Last attempt failed: {lastError}</p>}
      <p>Pickup from Ludhiana (141008). {cod ? 'Only couriers that collect cash are shown.' : ''}{express ? ' The customer paid for express: pick a courier that confirms next-day delivery.' : ''}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Parcel weight (kg)"><input inputMode="decimal" className={`${inputCls} w-28`} value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="auto" /></Field>
        <button type="button" className={btnGhost} disabled={Boolean(busy)} onClick={() => void load()}>{busy === 'quote' ? 'Checking…' : quote ? 'Refresh rates' : 'See couriers & rates'}</button>
      </div>
      {quote && (
        quote.couriers.length === 0 ? <p className="text-sale">{quote.warning ?? 'No courier available.'}</p> : (
          <fieldset className="space-y-1">
            <legend className="sr-only">Courier</legend>
            {quote.couriers.map((c) => (
              <label key={c.courierId} className="flex cursor-pointer items-center gap-3 border border-line px-3 py-2 has-[:checked]:border-ink">
                <input type="radio" name="courier" checked={courierId === c.courierId} onChange={() => { setCourierId(c.courierId); setSlower(false); }} />
                <span className="flex-1"><strong>{c.name}</strong>{c.recommended && <span className="ml-2 text-[11px] uppercase tracking-wider text-smoke">recommended</span>}</span>
                <span>{formatINR(c.rate)}</span>
                <span className="w-24 text-right text-smoke">{c.etdDays != null ? `${c.etdDays} day${c.etdDays === 1 ? '' : 's'}` : c.etd ?? '—'}</span>
              </label>
            ))}
            {quote.warning && <p className="text-[13px] text-sale">{quote.warning}</p>}
          </fieldset>
        )
      )}
      {slowExpress && <label className="flex items-center gap-2 text-[13px] text-sale"><input type="checkbox" checked={slower} onChange={(e) => setSlower(e.target.checked)} /> Ship slower than next-day anyway (the order will be flagged to refund the express fee)</label>}
      <button type="button" className={btn} disabled={busy === 'ship' || !quote || !courierId || (slowExpress && !slower)}
        onClick={() => void run('ship', () => adminApi.createShipment({ orderId, courierId, weightKg: Number(weight) || null, allowSlowerExpress: slowExpress && slower }), 'Shipment created')}>
        {busy === 'ship' ? 'Creating…' : 'Create shipment & AWB'}
      </button>
    </div>
  );
}

const MAIL_STATUS: Record<InvoiceMail['status'], string> = { queued: 'Sending…', sent: 'Emailed', failed: 'Not delivered', skipped: 'Not sent' };

/**
 * The tax invoice: issued state, the emails sent with it (the customer gets it automatically when the order ships),
 * and ways to send it now: email with the PDF attached, a WhatsApp chat with the invoice link, or the PDF to download.
 */
function InvoicePanel({ order, mails, busy, run }: {
  order: NonNullable<ReturnType<typeof useOrder>['order']>; mails: InvoiceMail[]; busy: string;
  run: (label: string, fn: () => Promise<unknown>, ok: string) => Promise<unknown>;
}) {
  const canInvoice = Boolean(order.invoice) || !['placed', 'payment_failed', 'cancelled', 'rto'].includes(order.status);
  const digits = order.phone.replace(/\D/g, '');
  const waNumber = digits.length === 10 ? `91${digits}` : digits;
  const link = `${window.location.origin}/account/orders/${order.id}/invoice`;
  const name = (order.invoice?.buyer.name || order.shippingAddress.name || '').trim().split(/\s+/)[0];
  const waText = order.invoice
    ? `Hello${name ? ` ${name}` : ''}, thank you for shopping with DATES. Your tax invoice ${order.invoice.number} for order ${order.orderNumber} (${formatINR(order.invoice.totals.total)}) is ready. You can view and download it here: ${link}`
    : '';
  const send = () => {
    if (!confirm(`Email the tax invoice (PDF) to ${order.email}?`)) return;
    void run('invoice-email', async () => {
      const r = await adminApi.sendInvoice({ orderId: order.id });
      if (r.status === 'skipped') throw new Error(/EMAIL_PROVIDER=log/.test(r.error ?? '') ? 'Not sent: email sending is switched off on the backend (EMAIL_PROVIDER=log). docs/EMAIL_AND_INVOICES.md shows how to send from Gmail.' : `Not sent: ${r.error ?? 'email is not set up on the backend yet'}.`);
      if (r.status === 'failed') throw new Error(`The email could not be sent: ${r.error ?? 'unknown error'}`);
      return r;
    }, `Invoice emailed to ${order.email}`);
  };
  return (
    <Panel title="Tax invoice">
      <div className="space-y-3 text-[14px]">
        {order.invoice
          ? <p>Invoice <strong>{order.invoice.number}</strong> · issued {formatDate(order.invoice.issuedAt, true)}</p>
          : <p className="text-[13px] text-smoke">{canInvoice ? 'Not issued yet. It is issued and emailed to the customer when the order ships, or now if you email or open it.' : 'An invoice is available once the order is confirmed.'}</p>}
        {mails.length > 0 && (
          <ul className="space-y-1 text-[12px]" aria-label="Invoice emails">
            {mails.map((m) => <li key={m.id} className={m.status === 'failed' ? 'text-sale' : m.status === 'sent' ? '' : 'text-smoke'}>{MAIL_STATUS[m.status]} · {m.to} · {formatDate(m.createdAt, true)}{m.status !== 'sent' && m.error ? ` — ${/EMAIL_PROVIDER=log/.test(m.error) ? 'email sending is off' : m.error}` : ''}</li>)}
          </ul>
        )}
        {canInvoice && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} disabled={Boolean(busy)} onClick={send}>{busy === 'invoice-email' ? 'Sending…' : mails.some((m) => m.status === 'sent') ? 'Email invoice again' : 'Email invoice'}</button>
            {order.invoice && <button type="button" className={btnGhost} disabled={Boolean(busy)} onClick={() => void run('invoice-pdf', () => downloadInvoicePdf(order.id), 'Invoice PDF downloaded')}>{busy === 'invoice-pdf' ? 'Preparing…' : 'Download PDF'}</button>}
            {order.invoice && waNumber.length >= 10 && <a className={btnGhost} href={`https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
          </div>
        )}
        {canInvoice && <p className="text-[12px] text-smoke">Email sends the PDF to {order.email}. WhatsApp opens a chat with {order.phone} and a ready message with the invoice link (the customer signs in to open it); to send the PDF itself, download it and attach it in the chat.</p>}
      </div>
    </Panel>
  );
}
