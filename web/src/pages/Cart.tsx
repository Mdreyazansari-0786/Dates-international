import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatINR, shippingFee, type ProductVariant } from '@shared';
import { useCart } from '@/context/Cart';
import { useAuth } from '@/context/Auth';
import { useWishlist } from '@/context/Wishlist';
import { useSite } from '@/context/Settings';
import { useToast } from '@/context/Toast';
import { useCartLines, type CartLine } from '@/lib/useCartLines';
import { getVariants } from '@/lib/catalog';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { QtyStepper } from '@/components/QtyStepper';
import { Seo } from '@/components/Seo';
import { PageHead } from '@/components/Listing';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { CartSyncNotice } from '@/components/CartSyncNotice';

export default function Cart() {
  const cart = useCart();
  const { user } = useAuth();
  const { settings } = useSite();
  const nav = useNavigate();
  const { lines, subtotal, loading, hasProblems } = useCartLines(cart.items);
  const [code, setCode] = useState(cart.couponCode ?? '');
  const [coupon, setCoupon] = useState<{ code: string; discount: number; description: string } | null>(null);
  const [couponErr, setCouponErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Re-validate an applied coupon whenever the bag changes (server decides the discount).
  useEffect(() => {
    if (!cart.couponCode || !user || !cart.items.length) { setCoupon(null); return; }
    api.validateCoupon({ code: cart.couponCode, items: cart.items }).then(setCoupon).catch((e) => { setCoupon(null); setCouponErr(errorMessage(e)); });
  }, [cart.couponCode, cart.items, user]);

  const apply = async (e: React.FormEvent) => {
    e.preventDefault(); setCouponErr('');
    const c = code.trim().toUpperCase();
    if (!c) return;
    if (!user) { cart.setCouponCode(c); setCouponErr('Sign in at checkout to apply this code — we have saved it for you.'); return; }
    setBusy(true);
    try { setCoupon(await api.validateCoupon({ code: c, items: cart.items })); cart.setCouponCode(c); }
    catch (e2) { setCouponErr(errorMessage(e2)); cart.setCouponCode(null); }
    finally { setBusy(false); }
  };

  const discount = coupon?.discount ?? 0;
  const ship = shippingFee(settings, subtotal - discount, 'standard');

  if (!cart.items.length && !cart.ready) {
    // Never show "empty" while the saved bag is still loading or failed to load.
    return (
      <div className="container-x py-24 text-center">
        <Seo title="Your bag" noindex />
        <h1 className="display text-4xl">Your bag</h1>
        <CartSyncNotice page className="mt-8" />
      </div>
    );
  }

  if (!cart.items.length) {
    return (
      <div className="container-x py-24 text-center">
        <Seo title="Your bag" noindex />
        <h1 className="display text-4xl">Your bag is empty</h1>
        <p className="mt-4 text-smoke">Discover new arrivals and fill it with something you love.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3"><Link to="/shop/women" className="btn-dark">Shop women</Link><Link to="/shop/men" className="btn-outline">Shop men</Link><Link to="/shop/kids" className="btn-outline">Shop kids</Link></div>
      </div>
    );
  }

  return (
    <>
      <Seo title="Your bag" noindex />
      <PageHead title="Your bag" />
      <div className="container-x grid gap-12 pb-24 lg:grid-cols-[1fr_400px]">
        <ul className="divide-y divide-line border-y border-line">
          {lines.map((l) => <Line key={l.item.variantId} l={l} />)}
        </ul>
        <aside className="h-max space-y-5 bg-bone p-6 lg:sticky lg:top-24" aria-label="Order summary">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.22em]">Summary</h2>
          <form onSubmit={apply} className="flex">
            <label htmlFor="coupon" className="sr-only">Coupon code</label>
            <input id="coupon" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Coupon code" className="field h-11 uppercase" />
            <button className="btn-dark btn-sm h-11" disabled={busy}>{busy ? '…' : 'Apply'}</button>
          </form>
          {coupon && <p className="flex justify-between text-[13px] text-ok"><span>✓ {coupon.code} — {coupon.description}</span><button type="button" className="link text-smoke" onClick={() => { cart.setCouponCode(null); setCoupon(null); setCode(''); }}>Remove</button></p>}
          {couponErr && <p role="alert" className="text-[13px] text-sale">{couponErr}</p>}
          <dl className="space-y-2.5 border-t border-line pt-5 text-[14px]">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatINR(subtotal)}</dd></div>
            {discount > 0 && <div className="flex justify-between text-ok"><dt>Discount</dt><dd>−{formatINR(discount)}</dd></div>}
            <div className="flex justify-between"><dt>Shipping (standard)</dt><dd>{ship === 0 ? 'Free' : formatINR(ship)}</dd></div>
            <div className="flex justify-between border-t border-line pt-3 text-[16px] font-medium"><dt>Estimated total</dt><dd>{formatINR(subtotal - discount + ship)}</dd></div>
          </dl>
          <p className="text-[12px] text-smoke">Final amount, including express delivery or COD fee if chosen, is confirmed at checkout.</p>
          {hasProblems && <p role="alert" className="text-[13px] text-sale">Some items need attention before checkout.</p>}
          <CartSyncNotice />
          <button type="button" className="btn-dark w-full" disabled={loading || hasProblems || !cart.ready} onClick={() => nav('/checkout')}>Proceed to checkout</button>
          <Link to="/" className="block text-center text-[13px] link">Continue shopping</Link>
        </aside>
      </div>
    </>
  );
}

function Line({ l }: { l: CartLine }) {
  const cart = useCart();
  const wl = useWishlist();
  const toast = useToast();
  const [loaded, setVariants] = useState<ProductVariant[] | null>(null); // null = sizes still loading
  useEffect(() => { if (l.product) getVariants(l.product.id, true).then(setVariants).catch(() => setVariants([])); }, [l.product]);
  const variants = loaded ?? [];
  const p = l.product;
  const v = l.variant;
  const pick = (colour: string, size: string) => {
    if (!loaded) return;
    const target = variants.find((x) => x.colour === colour && x.size === size);
    if (!target) return toast('That combination is not available.', 'error');
    if (target.stock <= 0) return toast(`${colour} / ${size} is sold out.`, 'error');
    cart.swapVariant(l.item.variantId, target.id);
  };
  return (
    <li className="flex gap-5 py-6">
      <Link to={p ? `/product/${p.slug}` : '#'} className="w-28 shrink-0 bg-bone sm:w-36">
        {l.image ? <ResponsiveImage src={l.image} alt={p?.name ?? ''} sizes="128px" className="aspect-[4/5] w-full object-cover" /> : <div className="skeleton aspect-[4/5]" />}
      </Link>
      <div className="flex flex-1 flex-col gap-3 text-[14px]">
        <div className="flex justify-between gap-4">
          <div>
            <p className="font-medium">{p ? <Link to={`/product/${p.slug}`} className="hover:underline">{p.name}</Link> : 'Unavailable item'}</p>
            <p className="mt-1 text-smoke">{formatINR(l.unitPrice)} each</p>
          </div>
          <p className="font-medium">{formatINR(l.lineTotal)}</p>
        </div>
        {p && v && (
          <div className="flex flex-wrap gap-3">
            <label className="text-[12px]"><span className="sr-only">Colour</span>
              <select value={v.colour} onChange={(e) => pick(e.target.value, v.size)} className="h-9 border border-line bg-paper px-2">
                {p.colours.map((c) => <option key={c.key} value={c.name}>{c.name}</option>)}
              </select>
            </label>
            <label className="text-[12px]"><span className="sr-only">Size</span>
              <select value={v.size} onChange={(e) => pick(v.colour, e.target.value)} className="h-9 border border-line bg-paper px-2">
                {p.sizes.map((s) => { const sv = variants.find((x) => x.colour === v.colour && x.size === s); const out = loaded !== null && s !== v.size && (!sv || sv.stock <= 0); return <option key={s} value={s} disabled={out}>{s}{out ? ' — sold out' : ''}</option>; })}
              </select>
            </label>
          </div>
        )}
        {l.problem && <p className="text-[13px] text-sale">{l.problem}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-4">
          <QtyStepper small value={l.item.qty} max={Math.max(1, Math.min(10, l.available))} onChange={(q) => cart.setQty(l.item.variantId, q)} />
          <button type="button" className="text-[13px] link" onClick={() => cart.remove(l.item.variantId)}>Remove</button>
          {p && <button type="button" className="text-[13px] link" onClick={() => { if (!wl.has(p.id)) wl.toggle(p.id); cart.remove(l.item.variantId); toast('Moved to wishlist'); }}>Move to wishlist</button>}
        </div>
      </div>
    </li>
  );
}
