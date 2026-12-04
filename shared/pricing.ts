import type { Coupon, OrderPricing, PaymentMethod, ShippingMethod, SiteSettings } from './types';

export const effectivePrice = (p: { price: number; salePrice: number | null }) =>
  p.salePrice != null && p.salePrice > 0 && p.salePrice < p.price ? p.salePrice : p.price;

export const discountPercent = (p: { price: number; salePrice: number | null }) =>
  p.salePrice != null && p.salePrice < p.price ? Math.round(((p.price - p.salePrice) / p.price) * 100) : 0;

// Creating a number formatter is slow (it showed up in mobile profiles of product grids), so make each one once.
const inr = (decimals: boolean) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: decimals ? 2 : 0,
  maximumFractionDigits: decimals ? 2 : 0,
});
let INR0: Intl.NumberFormat | null = null;
let INR2: Intl.NumberFormat | null = null;

export function formatINR(paise: number, opts: { decimals?: boolean } = {}): string {
  const rupees = paise / 100;
  const decimals = opts.decimals ?? !Number.isInteger(rupees);
  const f = decimals ? (INR2 ??= inr(true)) : (INR0 ??= inr(false));
  return f.format(rupees);
}

export interface PricedLine {
  productId: string;
  categoryId: string;
  unitPrice: number;
  qty: number;
}

export type CouponCheck =
  | { ok: true; discount: number }
  | { ok: false; reason: string };

/**
 * Pure coupon evaluation. Usage counts and first-order status are looked up by the caller
 * (server) and passed in — the client may run this for display only.
 */
export function evaluateCoupon(
  coupon: Coupon,
  lines: PricedLine[],
  ctx: { now: number; customerUses: number; isFirstOrder: boolean },
): CouponCheck {
  if (!coupon.active) return { ok: false, reason: 'This code is not active.' };
  if (coupon.startsAt && ctx.now < coupon.startsAt) return { ok: false, reason: 'This code is not active yet.' };
  if (coupon.endsAt && ctx.now > coupon.endsAt) return { ok: false, reason: 'This code has expired.' };
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return { ok: false, reason: 'This code has reached its usage limit.' };
  if (coupon.perCustomerLimit != null && ctx.customerUses >= coupon.perCustomerLimit)
    return { ok: false, reason: 'You have already used this code the maximum number of times.' };
  if (coupon.firstOrderOnly && !ctx.isFirstOrder) return { ok: false, reason: 'This code is valid on your first order only.' };

  const scoped = lines.filter((l) => {
    const byCat = coupon.categoryIds?.length ? coupon.categoryIds.includes(l.categoryId) : true;
    const byProd = coupon.productIds?.length ? coupon.productIds.includes(l.productId) : true;
    return byCat && byProd;
  });
  const cartTotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const eligible = scoped.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  if (eligible === 0) return { ok: false, reason: 'This code does not apply to the items in your bag.' };
  if (cartTotal < coupon.minCartValue)
    return { ok: false, reason: `Add ${formatINR(coupon.minCartValue - cartTotal)} more to use this code.` };

  let discount = coupon.type === 'percent' ? Math.floor((eligible * coupon.value) / 100) : coupon.value;
  if (coupon.maxDiscount != null) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.min(discount, eligible);
  return { ok: true, discount };
}

export function shippingFee(settings: Pick<SiteSettings, 'freeShippingThreshold' | 'standardShipping' | 'expressShipping'>, subtotalAfterDiscount: number, method: ShippingMethod): number {
  if (method === 'express') return settings.expressShipping;
  return subtotalAfterDiscount >= settings.freeShippingThreshold ? 0 : settings.standardShipping;
}

export function computePricing(
  settings: Pick<SiteSettings, 'freeShippingThreshold' | 'standardShipping' | 'expressShipping' | 'codFee'>,
  lines: PricedLine[],
  discount: number,
  method: ShippingMethod,
  payment: PaymentMethod,
): OrderPricing {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const afterDiscount = Math.max(0, subtotal - discount);
  const shipping = shippingFee(settings, afterDiscount, method);
  const codFee = payment === 'cod' ? settings.codFee : 0;
  return { subtotal, discount, shipping, codFee, total: afterDiscount + shipping + codFee };
}
