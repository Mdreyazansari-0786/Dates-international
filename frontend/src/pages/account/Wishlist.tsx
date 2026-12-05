import { useEffect, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Link } from 'react-router';
import type { Product, ProductVariant } from '@shared';
import { getProductsByIds, getVariants } from '@/lib/catalog';
import { useWishlist } from '@/context/Wishlist';
import { useCart } from '@/context/Cart';
import { useAuth } from '@/context/Auth';
import { useToast } from '@/context/Toast';
import { Price } from '@/components/Price';
import { imageFor } from '@/lib/util';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';

export default function Wishlist() {
  const wl = useWishlist();
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[] | null>(null);
  useEffect(() => { getProductsByIds(wl.ids).then((ps) => setProducts(wl.ids.map((id) => ps.find((p) => p.id === id)).filter((p): p is Product => Boolean(p)))); }, [wl.ids]);
  return (
    <div>
      <h1 className="display mb-3 text-4xl">Wishlist</h1>
      {!user && <p className="mb-8 text-[14px] text-smoke">Saved on this device. <Link to="/login?next=/account/wishlist" className="link">Sign in</Link> to keep your wishlist across devices.</p>}
      {products === null ? <div className="skeleton h-60" /> : products.length === 0 ? (
        <div className="py-16"><EmptyState icon="heart" title="Nothing saved yet" body="Tap the heart on any product to save it here."><Link to="/collections/new" className="btn-dark">Discover new arrivals</Link></EmptyState></div>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3">
          {products.map((p) => <WishItem key={p.id} p={p} />)}
        </ul>
      )}
    </div>
  );
}

function WishItem({ p }: { p: Product }) {
  const wl = useWishlist();
  const cart = useCart();
  const toast = useToast();
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [vid, setVid] = useState('');
  useEffect(() => { getVariants(p.id).then((vs) => { setVariants(vs); setVid(vs.find((v) => v.stock > 0)?.id ?? ''); }); }, [p.id]);
  const v = variants.find((x) => x.id === vid);
  return (
    <li>
      <Link to={`/product/${p.slug}`}><ResponsiveImage src={imageFor(p, v?.colour)} alt={p.name} sizes="(min-width: 768px) 25vw, 50vw" className="aspect-[4/5] w-full bg-bone object-cover" /></Link>
      <p className="mt-3 text-[13px] font-medium">{p.name}</p>
      <Price p={p} />
      <label className="mt-3 block"><span className="sr-only">Colour and size</span>
        <select className="field h-10 text-[13px]" value={vid} onChange={(e) => setVid(e.target.value)}>
          {variants.length === 0 && <option value="">Loading…</option>}
          {variants.map((x) => <option key={x.id} value={x.id} disabled={x.stock <= 0}>{x.colour} · {x.size}{x.stock <= 0 ? ' — sold out' : ''}</option>)}
        </select>
      </label>
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn-dark btn-sm flex-1" disabled={!v || v.stock <= 0} onClick={() => {
          const inBag = cart.items.find((i) => i.variantId === vid)?.qty ?? 0;
          if (!v || inBag >= Math.min(10, v.stock)) { toast('Your bag already has all we can sell you in this size.', 'error'); return; }
          cart.add({ productId: p.id, variantId: vid, qty: 1 }); toast('Added to bag', 'ok'); cart.setDrawerOpen(true);
        }}>Add to bag</button>
        <button type="button" className="btn-outline btn-sm" onClick={() => wl.remove(p.id)} aria-label={`Remove ${p.name}`}>✕</button>
      </div>
    </li>
  );
}
