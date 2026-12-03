import { Link, useParams } from 'react-router';
import { formatINR } from '@shared';
import { useOrder } from '@/lib/useOrder';
import { PageLoader } from '@/components/Layout';
import { formatAddress } from '@/components/AddressForm';
import { PAYMENT_LABEL } from '@/components/OrderBits';
import { formatDate } from '@/lib/util';
import { useSite } from '@/context/Settings';

/** Printable order invoice (browser "Save as PDF"). GST registration details are added once provided. */
export default function Invoice() {
  const { id } = useParams();
  const { order } = useOrder(id);
  const { settings } = useSite();
  if (order === undefined) return <PageLoader />;
  if (!order) return <p>Order not found.</p>;
  return (
    <div className="mx-auto max-w-3xl bg-paper p-8 text-[13px] print:p-0">
      <div className="no-print mb-6 flex gap-3"><button type="button" className="btn-dark btn-sm" onClick={() => window.print()}>Print / save as PDF</button><Link to={`/account/orders/${order.id}`} className="btn-outline btn-sm">Back</Link></div>
      <div className="flex items-start justify-between border-b border-ink pb-6">
        <div className="flex items-center gap-3"><img src="/brand/dates-badge-128.png" alt="" className="h-12 w-12" /><div><p className="text-xl font-semibold tracking-[0.3em]">DATES</p><p className="text-smoke">Ludhiana, Punjab 141008 · {settings.supportEmail}</p></div></div>
        <div className="text-right"><p className="text-lg font-semibold">Tax invoice</p><p>Order {order.orderNumber}</p><p>{formatDate(order.createdAt)}</p></div>
      </div>
      <div className="grid grid-cols-2 gap-6 py-6">
        <div><p className="label">Bill / ship to</p><p className="font-medium">{order.shippingAddress.name}</p><p>{formatAddress(order.shippingAddress)}</p><p>{order.phone} · {order.email}</p></div>
        <div className="text-right"><p className="label">Payment</p><p>{order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online (Razorpay)'}</p><p>{PAYMENT_LABEL[order.paymentStatus]}</p></div>
      </div>
      <table className="w-full text-left">
        <thead><tr className="border-b border-ink"><th className="py-2">Item</th><th>SKU</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{order.items.map((i) => <tr key={i.variantId} className="border-b border-line"><td className="py-2">{i.name} ({i.colour}, {i.size})</td><td>{i.sku}</td><td className="text-right">{i.qty}</td><td className="text-right">{formatINR(i.unitPrice)}</td><td className="text-right">{formatINR(i.lineTotal)}</td></tr>)}</tbody>
      </table>
      <dl className="ml-auto mt-4 w-64 space-y-1">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatINR(order.pricing.subtotal)}</dd></div>
        {order.pricing.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{formatINR(order.pricing.discount)}</dd></div>}
        <div className="flex justify-between"><dt>Shipping</dt><dd>{formatINR(order.pricing.shipping)}</dd></div>
        {order.pricing.codFee > 0 && <div className="flex justify-between"><dt>COD fee</dt><dd>{formatINR(order.pricing.codFee)}</dd></div>}
        <div className="flex justify-between border-t border-ink pt-1 font-semibold"><dt>Total (incl. GST)</dt><dd>{formatINR(order.pricing.total)}</dd></div>
      </dl>
      <p className="mt-10 text-[11px] text-smoke">Prices are inclusive of applicable GST. GSTIN and HSN-wise tax breakup will appear here once the business GST details are configured. This is a computer-generated document.</p>
    </div>
  );
}
