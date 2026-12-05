import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { trackPurchase } from '@/lib/analytics';
import { useOrder } from '@/lib/useOrder';
import { Seo } from '@/components/Seo';
import { PageLoader } from '@/components/Layout';
import { OrderAddress, OrderItems, OrderTotals, PAYMENT_LABEL } from '@/components/OrderBits';
import { IconCheck } from '@/components/Icons';
import { formatDate } from '@/lib/util';

export default function OrderConfirmation() {
  const { id } = useParams();
  const { order, error } = useOrder(id);
  // Only a server-confirmed order (paid or COD confirmed) is reported, once.
  useEffect(() => { if (order) trackPurchase(order); }, [order]);
  if (order === undefined) return <PageLoader />;
  if (!order) return <div className="container-x py-24 text-center"><p>{error || 'Order not found.'}</p><Link to="/account/orders" className="btn-dark mt-6">My orders</Link></div>;
  const awaiting = order.status === 'placed' && order.paymentMethod === 'razorpay';
  const failed = order.status === 'payment_failed';
  return (
    <div className="container-x max-w-4xl py-14">
      <Seo title="Order confirmation" noindex />
      <div className="text-center">
        {!awaiting && !failed && <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-ink text-white"><IconCheck size={26} /></span>}
        <p className="eyebrow mt-6">Order {order.orderNumber}</p>
        <h1 className="display mt-3 text-4xl md:text-5xl">{failed ? 'Payment failed' : awaiting ? 'Confirming your payment…' : 'Thank you for your order'}</h1>
        <p className="mx-auto mt-4 max-w-lg text-smoke">
          {failed ? 'Your payment did not go through and you have not been charged. The items have been released — you can place the order again.'
            : awaiting ? 'We are waiting for confirmation from the payment gateway. This page updates automatically.'
            : order.paymentMethod === 'cod' ? `Your Cash on Delivery order is confirmed. Please keep the exact amount ready. We have emailed ${order.email} with the details.`
            : `Your payment is confirmed. We have emailed ${order.email} with the details.`}
        </p>
      </div>
      <div className="mt-12 grid gap-10 border-t border-line pt-10 md:grid-cols-2">
        <div><h2 className="label">Items</h2><OrderItems order={order} /></div>
        <div className="space-y-8">
          <div><h2 className="label">Total</h2><OrderTotals order={order} /></div>
          <div><h2 className="label">Delivering to</h2><OrderAddress order={order} /></div>
          <div><h2 className="label">Payment</h2><p className="text-[14px]">{order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online (Razorpay)'} · {PAYMENT_LABEL[order.paymentStatus]}</p><p className="mt-1 text-[12px] text-smoke">Placed {formatDate(order.createdAt, true)}</p></div>
        </div>
      </div>
      <div className="mt-12 flex flex-wrap justify-center gap-3">
        <Link to={`/account/orders/${order.id}`} className="btn-dark">Track order</Link>
        <Link to="/" className="btn-outline">Continue shopping</Link>
      </div>
    </div>
  );
}
