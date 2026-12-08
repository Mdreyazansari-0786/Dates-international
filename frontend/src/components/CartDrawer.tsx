import { Link, useNavigate } from 'react-router';
import { formatINR } from '@shared';
import { useCart } from '@/context/Cart';
import { useSite } from '@/context/Settings';
import { useCartLines } from '@/lib/useCartLines';
import { EmptyState } from './EmptyState';
import { Modal } from './Modal';
import { QtyStepper } from './QtyStepper';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { CartSyncNotice } from './CartSyncNotice';

export function CartDrawer() {
  const cart = useCart();
  const { settings } = useSite();
  const { lines, subtotal, loading, hasProblems } = useCartLines(cart.items);
  const nav = useNavigate();
  const remaining = Math.max(0, settings.freeShippingThreshold - subtotal);
  const close = () => cart.setDrawerOpen(false);

  return (
    <Modal open={cart.drawerOpen} onClose={close} title={`Your bag (${cart.count})`} side="right">
      {cart.items.length === 0 && !cart.ready ? (
        <div className="flex h-full flex-col items-center justify-center p-10"><CartSyncNotice page /></div>
      ) : cart.items.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center p-10">
          <EmptyState icon="bag" title="Your bag is empty." body="Your next favourite piece is a click away.">
            <button type="button" className="btn-dark" onClick={() => { close(); nav('/shop/women'); }}>Start shopping</button>
          </EmptyState>
        </div>
      ) : (
        <div className="flex min-h-full flex-col">
          <div className="border-b border-line px-6 py-4 text-[13px]">
            {remaining > 0 ? <>Add <strong>{formatINR(remaining)}</strong> more for free shipping.</> : <>You qualify for <strong>free shipping</strong>.</>}
            <div className="mt-2 h-[3px] bg-line"><div className="h-full origin-left bg-champagne-dark transition-transform duration-300 ease-luxe" style={{ transform: `scaleX(${Math.min(1, subtotal / settings.freeShippingThreshold)})` }} /></div>
          </div>
          <ul className="flex-1 divide-y divide-line px-6">
            {lines.map((l) => (
              <li key={l.item.variantId} className="flex gap-4 py-5">
                <Link to={l.product ? `/product/${l.product.slug}` : '#'} onClick={close} className="w-24 shrink-0 bg-bone">
                  {l.image ? <ResponsiveImage src={l.image} alt={l.product?.name ?? ''} sizes="96px" className="aspect-[4/5] w-full object-cover" /> : <div className="aspect-[4/5] skeleton" />}
                </Link>
                <div className="flex flex-1 flex-col text-[13px]">
                  <div className="flex justify-between gap-3">
                    <p className="font-medium leading-snug">{l.product?.name ?? (loading ? '…' : 'Unavailable item')}</p>
                    <p className="shrink-0">{formatINR(l.lineTotal)}</p>
                  </div>
                  {l.variant && <p className="mt-1 text-smoke">{l.variant.colour} · {l.variant.size}</p>}
                  {l.problem && <p className="mt-1 text-sale">{l.problem}</p>}
                  <div className="mt-auto flex items-center justify-between pt-3">
                    <QtyStepper small value={l.item.qty} max={Math.max(1, Math.min(10, l.available))} onChange={(q) => cart.setQty(l.item.variantId, q)} />
                    <button type="button" className="text-[12px] text-smoke link" onClick={() => cart.remove(l.item.variantId)}>Remove</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="sticky bottom-0 space-y-3 border-t border-line bg-ivory/95 px-6 py-5 backdrop-blur-md">
            <div className="flex justify-between text-sm"><span>Subtotal</span><span className="font-medium">{formatINR(subtotal)}</span></div>
            <p className="text-[12px] text-smoke">Shipping, discounts and COD fee are calculated at checkout.</p>
            {hasProblems && <p role="alert" className="text-[13px] text-sale">Some items need attention before checkout.</p>}
            <CartSyncNotice />
            <button type="button" className="btn-dark w-full" disabled={loading || hasProblems || !cart.ready} onClick={() => { close(); nav('/checkout'); }}>Checkout</button>
            <button type="button" className="btn-outline w-full" onClick={() => { close(); nav('/cart'); }}>View bag</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
