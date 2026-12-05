import { useEffect, useMemo, useState } from 'react';
import type { CartItem, Product, ProductVariant } from '@shared';
import { effectivePrice } from '@shared';
import { getProductsByIds, getVariantsByIds } from './catalog';
import { imageFor } from './util';

export interface CartLine {
  item: CartItem;
  product: Product | null;
  variant: ProductVariant | null;
  unitPrice: number;
  lineTotal: number;
  image: string;
  available: number;
  problem: string | null;
}

/** Resolves bag items to live product + variant data. Prices shown here are indicative; the server re-prices at checkout. */
export function useCartLines(items: CartItem[]) {
  const [products, setProducts] = useState<Map<string, Product>>(new Map());
  const [variants, setVariants] = useState<Map<string, ProductVariant>>(new Map());
  const [loading, setLoading] = useState(true);
  const key = items.map((i) => `${i.variantId}`).sort().join('|');

  useEffect(() => {
    let live = true;
    if (!items.length) { setLoading(false); return; }
    setLoading(true);
    Promise.all([getProductsByIds(items.map((i) => i.productId)), getVariantsByIds(items.map((i) => i.variantId))])
      .then(([ps, vs]) => { if (!live) return; setProducts(new Map(ps.map((p) => [p.id, p]))); setVariants(vs); })
      .finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const lines = useMemo<CartLine[]>(() => items.map((item) => {
    const product = products.get(item.productId) ?? null;
    const variant = variants.get(item.variantId) ?? null;
    const unitPrice = product ? effectivePrice(product) : 0;
    const available = variant?.active === false ? 0 : variant?.stock ?? 0;
    let problem: string | null = null;
    if (!loading) {
      if (!product || !variant) problem = 'No longer available';
      else if (available <= 0) problem = 'Out of stock';
      else if (available < item.qty) problem = `Only ${available} left`;
    }
    return { item, product, variant, unitPrice, lineTotal: unitPrice * item.qty, image: product ? imageFor(product, variant?.colour) : '', available, problem };
  }), [items, products, variants, loading]);

  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const hasProblems = lines.some((l) => l.problem);
  return { lines, subtotal, loading, hasProblems };
}
