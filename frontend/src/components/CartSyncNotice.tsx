import { useCart } from '@/context/Cart';
import { cx } from '@/lib/util';

/**
 * Says when a signed-in customer's saved bag is still loading or could not be loaded, with a retry.
 * Renders nothing once the bag is confirmed. Checkout stays blocked until then (see CartProvider).
 */
export function CartSyncNotice({ className, page = false }: { className?: string; page?: boolean }) {
  const cart = useCart();
  if (cart.status === 'ready') return null;
  if (cart.status === 'loading') {
    return (
      <p role="status" data-cart-status="loading" className={cx('flex items-center gap-3 text-[13px] text-smoke', page && 'justify-center', className)}>
        <span aria-hidden className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-line border-t-ink motion-reduce:animate-none" />
        Loading your bag…
      </p>
    );
  }
  return (
    <div role="alert" data-cart-status="error" className={cx('border border-sale/40 bg-sale/5 p-4 text-[13px]', page && 'mx-auto max-w-md text-center', className)}>
      <p className="font-medium text-sale">We couldn't load your saved bag.</p>
      <p className="mt-1 text-smoke">Your items are safe. Check your connection and try again. Checkout is paused until your bag is up to date.</p>
      <button type="button" className="btn-outline mt-3" onClick={cart.retry}>Try again</button>
    </div>
  );
}
