import type { Order, OrderStatus } from '@shared';
import { ORDER_STATUS_LABEL, ORDER_TIMELINE, formatINR } from '@shared';
import { cx, formatDate } from '@/lib/util';
import { formatAddress } from './AddressForm';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';

const TONE: Partial<Record<OrderStatus, string>> = {
  delivered: 'bg-ok text-white', payment_failed: 'bg-sale text-white', cancelled: 'bg-neutral-300', rto: 'bg-sale text-white',
  refunded: 'bg-neutral-300', placed: 'bg-champagne/50',
};
export function StatusPill({ status }: { status: OrderStatus }) {
  return <span className={cx('inline-block px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]', TONE[status] ?? 'bg-ink text-white')}>{ORDER_STATUS_LABEL[status]}</span>;
}

export const PAYMENT_LABEL: Record<string, string> = {
  pending: 'Awaiting payment', paid: 'Paid', failed: 'Failed', cod_pending: 'Pay on delivery', cod_collected: 'Paid (COD)',
  refund_pending: 'Refund pending', refunded: 'Refunded', partially_refunded: 'Partially refunded',
};

/** Order progress: main flow, with exceptional states shown from the history. */
export function Timeline({ order }: { order: Order }) {
  const flow = ORDER_TIMELINE.map((s) => (s === 'payment_confirmed' && order.paymentMethod === 'cod' ? 'cod_confirmed' : s));
  const reached = new Map(order.statusHistory.map((e) => [e.status, e.at]));
  const exceptional = order.statusHistory.filter((e) => !flow.includes(e.status));
  const currentIdx = flow.indexOf(order.status);
  const lastFlowIdx = Math.max(...flow.map((s, i) => (reached.has(s) ? i : -1)));
  return (
    <div>
      <ol className="grid grid-cols-1 gap-0 sm:grid-cols-7">
        {flow.map((s, i) => {
          const done = i <= (currentIdx >= 0 ? currentIdx : lastFlowIdx);
          return (
            <li key={s} className="flex gap-3 sm:flex-col sm:gap-2">
              <div className="flex flex-col items-center sm:h-3 sm:flex-row">
                <span className={cx('h-3 w-3 shrink-0 rounded-full border-2', done ? 'border-ink bg-ink' : 'border-line bg-paper')} />
                {i < flow.length - 1 && <span className={cx('min-h-6 w-px flex-1 sm:h-px sm:min-h-0 sm:w-full', done && i < (currentIdx >= 0 ? currentIdx : lastFlowIdx) ? 'bg-ink' : 'bg-line')} />}
              </div>
              <div className="pb-4 sm:pr-2">
                <p className={cx('text-[12px] font-medium', !done && 'text-smoke')}>{ORDER_STATUS_LABEL[s]}</p>
                {reached.get(s) && <p className="text-[11px] text-smoke">{formatDate(reached.get(s)!, true)}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {exceptional.length > 0 && (
        <ul className="mt-4 space-y-1 border-l-2 border-sale pl-4 text-[13px]">
          {exceptional.map((e, i) => <li key={i}><strong>{ORDER_STATUS_LABEL[e.status]}</strong> · {formatDate(e.at, true)}{e.note ? ` — ${e.note}` : ''}</li>)}
        </ul>
      )}
    </div>
  );
}

export function OrderItems({ order }: { order: Order }) {
  return (
    <ul className="divide-y divide-line">
      {order.items.map((it) => (
        <li key={it.variantId} className="flex gap-4 py-4 text-[14px]">
          <ResponsiveImage src={it.image} alt="" sizes="64px" className="aspect-[4/5] w-16 shrink-0 object-cover" />
          <div className="flex-1"><p className="font-medium">{it.name}</p><p className="text-smoke">{it.colour} · {it.size} · Qty {it.qty}</p><p className="text-[12px] text-smoke">SKU {it.sku}</p></div>
          <p>{formatINR(it.lineTotal)}</p>
        </li>
      ))}
    </ul>
  );
}

export function OrderTotals({ order }: { order: Order }) {
  const p = order.pricing;
  return (
    <dl className="space-y-2 text-[14px]">
      <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatINR(p.subtotal)}</dd></div>
      {p.discount > 0 && <div className="flex justify-between text-ok"><dt>Discount{order.coupon ? ` (${order.coupon.code})` : ''}</dt><dd>−{formatINR(p.discount)}</dd></div>}
      <div className="flex justify-between"><dt>Shipping ({order.shippingMethod})</dt><dd>{p.shipping ? formatINR(p.shipping) : 'Free'}</dd></div>
      {p.codFee > 0 && <div className="flex justify-between"><dt>COD fee</dt><dd>{formatINR(p.codFee)}</dd></div>}
      <div className="flex justify-between border-t border-line pt-2 text-[16px] font-medium"><dt>Total</dt><dd>{formatINR(p.total)}</dd></div>
    </dl>
  );
}

export function OrderAddress({ order }: { order: Order }) {
  const a = order.shippingAddress;
  return <div className="text-[14px]"><p className="font-medium">{a.name}</p><p className="text-smoke">{formatAddress(a)}</p><p className="text-smoke">{a.phone}</p></div>;
}
