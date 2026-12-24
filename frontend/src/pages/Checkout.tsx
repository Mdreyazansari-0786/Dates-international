import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { doc, updateDoc } from 'firebase/firestore';
import type { Address, PaymentMethod, ShippingMethod } from '@shared';
import { EMAIL_RE, PHONE_RE, PINCODE_RE, formatINR } from '@shared';
import { useCart } from '@/context/Cart';
import { useAuth } from '@/context/Auth';
import { useSite } from '@/context/Settings';
import { useCartLines } from '@/lib/useCartLines';
import { api, type Quote, type Serviceability } from '@/lib/api';
import { db } from '@/lib/firebase';
import { errorMessage } from '@/lib/errors';
import { usePayment } from '@/lib/usePayment';
import { uid, cx } from '@/lib/util';
import { track } from '@/lib/analytics';
import { AddressForm, emptyAddress, formatAddress, validateAddress } from '@/components/AddressForm';
import { Seo } from '@/components/Seo';
import { Logo } from '@/components/Header';
import { IconShield } from '@/components/Icons';
import { ResponsiveImage } from '@/components/media/ResponsiveImage';
import { CartSyncNotice } from '@/components/CartSyncNotice';

export default function Checkout() {
  const { user, profile, loading: authLoading } = useAuth();
  const cart = useCart();
  const nav = useNavigate();
  // The server empties the bag as soon as it creates the order; keep the form (and its payment dialog)
  // mounted until the payment step has finished and we navigate away.
  const [inFlight, setInFlight] = useState(false);
  useEffect(() => { track('begin_checkout', { currency: 'INR', items: cart.items.map((i) => ({ item_id: i.variantId, quantity: i.qty })) }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (authLoading) return <div className="min-h-[60vh]" />;
  if (!cart.ready && !inFlight) {
    // The saved bag must be confirmed by the server before anything is priced or paid for.
    return <div className="container-x min-h-[60vh] py-24 text-center"><Seo title="Checkout" noindex /><h1 className="display text-3xl">Checkout</h1><CartSyncNotice page className="mt-8" /></div>;
  }
  if (!cart.items.length && !inFlight) {
    return <div className="container-x py-24 text-center"><Seo title="Checkout" noindex /><h1 className="display text-3xl">Your bag is empty</h1><Link to="/" className="btn-dark mt-8">Continue shopping</Link></div>;
  }
  if (!user || user.isAnonymous) {
    return (
      <div className="container-x max-w-xl py-24 text-center">
        <Seo title="Checkout" noindex />
        <h1 className="display text-4xl">Sign in to check out</h1>
        <p className="mt-4 text-smoke">An account lets you track delivery, request returns and see your order history. Sign in with email, Google or your mobile number — it takes a few seconds. Your bag is saved.</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button type="button" className="btn-dark" onClick={() => nav('/login?next=/checkout')}>Sign in</button>
          <button type="button" className="btn-outline" onClick={() => nav('/login?mode=register&next=/checkout')}>Create account</button>
        </div>
      </div>
    );
  }
  return <CheckoutForm key={user.uid} onInFlight={setInFlight} email0={user.email ?? profile?.email ?? ''} phone0={profile?.phone || user.phoneNumber || (profile?.addresses ?? []).find((a) => a.isDefault)?.phone || profile?.addresses?.[0]?.phone || ''} saved={profile?.addresses ?? []} name0={profile?.name ?? user.displayName ?? ''} />;
}

function CheckoutForm({ email0, phone0, saved, name0, onInFlight }: { email0: string; phone0: string; saved: Address[]; name0: string; onInFlight: (v: boolean) => void }) {
  const { user } = useAuth();
  const cart = useCart();
  // Snapshot of the bag while an order is being placed/paid, so the summary does not empty out underneath the customer.
  const [frozen, setFrozen] = useState<typeof cart.items | null>(null);
  const items = frozen ?? cart.items;
  const { settings } = useSite();
  const nav = useNavigate();
  const payment = usePayment();
  const { lines, subtotal, loading, hasProblems } = useCartLines(items);

  const [email, setEmail] = useState(email0);
  const [phone, setPhone] = useState(phone0.replace(/^\+91/, ''));
  const defaultIdx = Math.max(0, saved.findIndex((a) => a.isDefault));
  const [addrChoice, setAddrChoice] = useState<number | 'new'>(saved.length ? defaultIdx : 'new');
  const [newAddr, setNewAddr] = useState<Address>(() => ({ ...emptyAddress(), name: name0, phone: phone0.replace(/^\+91/, '') }));
  const [saveAddr, setSaveAddr] = useState(true);
  const [addrErrors, setAddrErrors] = useState<Partial<Record<keyof Address, string>>>({});
  const address = addrChoice === 'new' ? newAddr : saved[addrChoice];

  const [svc, setSvc] = useState<Serviceability | null>(null);
  const [svcBusy, setSvcBusy] = useState(false);
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>('standard');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('razorpay');
  const [couponInput, setCouponInput] = useState(cart.couponCode ?? '');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteErr, setQuoteErr] = useState('');
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteTry, setQuoteTry] = useState(0); // bumped by "Try again" after a failed price check
  // Which bag / coupon / delivery / payment choice the shown totals belong to. The order button stays off until the
  // server has priced the current choice, so the customer never confirms a total that is out of date.
  const quoteKey = JSON.stringify([items, cart.couponCode, shippingMethod, paymentMethod]);
  const [quotedKey, setQuotedKey] = useState('');
  const [placing, setPlacing] = useState(false);
  const [formErr, setFormErr] = useState('');

  // Live courier check for the delivery PIN code.
  const pin = address?.pincode ?? '';
  useEffect(() => {
    setSvc(null);
    if (!PINCODE_RE.test(pin)) return;
    let live = true;
    setSvcBusy(true);
    const units = items.reduce((s, i) => s + i.qty, 0);
    api.checkServiceability({ pincode: pin, cod: paymentMethod === 'cod', units })
      .then((r) => live && setSvc(r)).catch(() => live && setSvc(null)).finally(() => live && setSvcBusy(false));
    return () => { live = false; };
  }, [pin, paymentMethod, items]);
  useEffect(() => { if (shippingMethod === 'express' && !svc?.express) setShippingMethod('standard'); }, [svc, shippingMethod]);

  // Authoritative totals from the server.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      setQuoteBusy(true);
      api.quoteOrder({ items, couponCode: cart.couponCode, shippingMethod, paymentMethod })
        .then((q) => { if (live) { setQuote(q); setQuotedKey(quoteKey); setQuoteErr(''); } })
        .catch((e) => live && setQuoteErr(errorMessage(e)))
        .finally(() => live && setQuoteBusy(false));
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [items, cart.couponCode, shippingMethod, paymentMethod, quoteTry]); // eslint-disable-line react-hooks/exhaustive-deps -- quoteKey is derived from these
  useEffect(() => { if (quote && !quote.codAllowed && paymentMethod === 'cod') setPaymentMethod('razorpay'); }, [quote, paymentMethod]);

  // One idempotency key per distinct order attempt: double-clicks / network retries reuse it.
  const fingerprint = JSON.stringify([items, address, shippingMethod, paymentMethod, cart.couponCode, email, phone]);
  const keyRef = useRef({ fp: '', key: '' });
  if (keyRef.current.fp !== fingerprint) keyRef.current = { fp: fingerprint, key: uid() };

  const codBlocked = (quote && !quote.codAllowed) || (svc?.configured && svc.serviceable && svc.codAvailable === false);
  const notServiceable = svc?.configured && svc.serviceable === false;
  const pricing = quote?.pricing;
  const quoteStale = Boolean(quote) && quotedKey !== quoteKey;
  const stockIssue = (quote?.stockIssues.length ?? 0) > 0 || hasProblems;

  const place = async () => {
    setFormErr('');
    if (!cart.ready) return setFormErr('Your saved bag is still loading. Please wait a moment and try again.');
    if (!EMAIL_RE.test(email.trim())) return setFormErr('Please enter a valid email address.');
    if (!PHONE_RE.test(phone.trim())) return setFormErr('Please enter a valid 10-digit mobile number.');
    if (!address) return setFormErr('Please add a delivery address.');
    const errs = validateAddress(address);
    setAddrErrors(errs);
    if (Object.keys(errs).length) return setFormErr('Please check the delivery address.');
    if (notServiceable) return setFormErr('We cannot deliver to this PIN code yet.');
    if (stockIssue) return setFormErr('Some items in your bag are no longer available in the quantity requested.');
    setPlacing(true);
    setFrozen(cart.items); onInFlight(true);
    try {
      if (addrChoice === 'new' && saveAddr && user) {
        const next = [...saved, { ...newAddr, isDefault: saved.length === 0 }].slice(-10);
        await updateDoc(doc(db, 'users', user.uid), { addresses: next, updatedAt: Date.now() }).catch(() => {});
      }
      const res = await api.createOrder({
        items, address: { ...address, country: 'IN' }, email: email.trim(), phone: phone.trim(),
        shippingMethod, paymentMethod, couponCode: cart.couponCode, idempotencyKey: keyRef.current.key,
      });
      if (res.paymentMethod === 'cod') {
        cart.setCouponCode(null);
        nav(`/order/${res.orderId}/confirmation`, { replace: true });
        return;
      }
      const outcome = await payment.run(res);
      cart.setCouponCode(null);
      if (outcome.status === 'paid') nav(`/order/${res.orderId}/confirmation`, { replace: true });
      else nav(`/account/orders/${res.orderId}?payment=${outcome.status}${outcome.error ? `&reason=${encodeURIComponent(outcome.error)}` : ''}`, { replace: true });
    } catch (e) {
      setFormErr(errorMessage(e));
      setFrozen(null); onInFlight(false);
    } finally {
      setPlacing(false);
    }
  };

  const applyCoupon = (e: React.FormEvent) => { e.preventDefault(); cart.setCouponCode(couponInput.trim().toUpperCase() || null); };
  const summaryItems = useMemo(() => lines.filter((l) => l.product), [lines]);

  return (
    <div className="min-h-screen bg-paper">
      <Seo title="Checkout" noindex />
      <div className="container-x flex h-[72px] items-center justify-between border-b border-line">
        <Link to="/" aria-label="DATES home"><Logo live /></Link>
        <p className="flex items-center gap-2 text-[12px] text-smoke"><IconShield size={16} /> Secure checkout</p>
      </div>
      <div className="container-x grid gap-12 py-10 lg:grid-cols-[1fr_420px]">
        <div className="space-y-12">
          <Section n={1} title="Contact">
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="label" htmlFor="co-email">Email</label><input id="co-email" type="email" autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
              <div><label className="label" htmlFor="co-phone">Mobile (for delivery updates)</label><input id="co-phone" type="tel" autoComplete="tel" inputMode="tel" className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile" /></div>
            </div>
          </Section>

          <Section n={2} title="Delivery address">
            {saved.length > 0 && (
              <div className="mb-5 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Saved addresses">
                {saved.map((a, i) => (
                  <label key={i} className={cx('cursor-pointer border p-4 text-[14px]', addrChoice === i ? 'border-ink' : 'border-line hover:border-ink/40')}>
                    <input type="radio" name="addr" className="sr-only" checked={addrChoice === i} onChange={() => setAddrChoice(i)} />
                    <p className="font-medium">{a.name}{a.isDefault && <span className="ml-2 text-[11px] uppercase tracking-wider text-smoke">Default</span>}</p>
                    <p className="mt-1 text-smoke">{formatAddress(a)}</p><p className="mt-1 text-smoke">{a.phone}</p>
                  </label>
                ))}
                <label className={cx('grid cursor-pointer place-items-center border border-dashed p-4 text-[13px] font-medium uppercase tracking-[0.16em]', addrChoice === 'new' ? 'border-ink' : 'border-line')}>
                  <input type="radio" name="addr" className="sr-only" checked={addrChoice === 'new'} onChange={() => setAddrChoice('new')} />+ New address
                </label>
              </div>
            )}
            {addrChoice === 'new' && (
              <>
                <AddressForm value={newAddr} onChange={setNewAddr} errors={addrErrors} idPrefix="co-addr" />
                <label className="mt-4 flex items-center gap-3 text-[14px]"><input type="checkbox" checked={saveAddr} onChange={(e) => setSaveAddr(e.target.checked)} className="accent-ink" />Save this address to my account</label>
              </>
            )}
            <div className="mt-4 min-h-6 text-[13px]" aria-live="polite">
              {svcBusy && <span className="text-smoke">Checking couriers for {pin}…</span>}
              {svc && !svc.configured && <span className="text-smoke">{svc.message}</span>}
              {svc?.configured && svc.serviceable && <span className="text-ok">✓ We deliver to {pin}{svc.fastestDays != null ? ` · fastest courier about ${svc.fastestDays} day${svc.fastestDays === 1 ? '' : 's'}` : ''}</span>}
              {notServiceable && <span className="text-sale">{svc?.message}</span>}
            </div>
          </Section>

          <Section n={3} title="Delivery method">
            <div className="grid gap-3">
              <Choice checked={shippingMethod === 'standard'} onChange={() => setShippingMethod('standard')} title="Standard delivery" detail="3–7 working days" right={pricing && shippingMethod === 'standard' ? (pricing.shipping === 0 ? 'Free' : formatINR(pricing.shipping)) : formatINR(settings.standardShipping)} />
              <Choice checked={shippingMethod === 'express'} disabled={!svc?.express} onChange={() => setShippingMethod('express')}
                title="Express — same / next day" detail={svc?.express ? 'A same- or next-day courier serves your PIN code' : 'Not available for this PIN code'} right={formatINR(settings.expressShipping)} />
            </div>
          </Section>

          <Section n={4} title="Payment">
            <div className="grid gap-3">
              <Choice checked={paymentMethod === 'razorpay'} onChange={() => setPaymentMethod('razorpay')} title="Pay online" detail="UPI, cards, net banking and wallets via Razorpay" />
              <Choice checked={paymentMethod === 'cod'} disabled={Boolean(codBlocked)} onChange={() => setPaymentMethod('cod')} title="Cash on Delivery"
                detail={codBlocked ? (quote && !quote.codAllowed ? `Available on orders up to ${formatINR(settings.codMaxOrderValue)}` : 'Not available for this PIN code') : `Pay when it arrives · ${formatINR(settings.codFee)} COD fee`} />
            </div>
          </Section>
        </div>

        <aside className="h-max space-y-5 bg-bone p-6 lg:sticky lg:top-6" aria-label="Order summary">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.22em]">Order summary</h2>
          <ul className="max-h-80 space-y-4 overflow-y-auto">
            {summaryItems.map((l) => (
              <li key={l.item.variantId} className="flex gap-3 text-[13px]">
                <div className="relative w-16 shrink-0"><ResponsiveImage src={l.image} alt="" sizes="64px" className="aspect-[4/5] w-full object-cover" /><span className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full bg-ink text-[10px] text-white">{l.item.qty}</span></div>
                <div className="flex-1"><p className="font-medium">{l.product!.name}</p><p className="text-smoke">{l.variant?.colour} · {l.variant?.size}</p>{l.problem && <p className="text-sale">{l.problem}</p>}</div>
                <p>{formatINR(l.lineTotal)}</p>
              </li>
            ))}
          </ul>
          <form onSubmit={applyCoupon} className="flex border-t border-line pt-5">
            <label htmlFor="co-coupon" className="sr-only">Coupon code</label>
            <input id="co-coupon" className="field h-11 uppercase" placeholder="Coupon code" value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} />
            <button className="btn-dark btn-sm h-11">Apply</button>
          </form>
          {cart.couponCode && quote && !quote.couponError && <p className="flex justify-between text-[13px] text-ok"><span>✓ {cart.couponCode} applied</span><button type="button" className="link text-smoke" onClick={() => { cart.setCouponCode(null); setCouponInput(''); }}>Remove</button></p>}
          {quote?.couponError && <p role="alert" className="flex justify-between gap-3 text-[13px] text-sale"><span>{quote.couponError}</span><button type="button" className="link shrink-0 text-smoke" onClick={() => { cart.setCouponCode(null); setCouponInput(''); }}>Remove code</button></p>}
          <dl className="space-y-2.5 border-t border-line pt-5 text-[14px]">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatINR(pricing?.subtotal ?? subtotal)}</dd></div>
            {pricing && pricing.discount > 0 && <div className="flex justify-between text-ok"><dt>Discount</dt><dd>−{formatINR(pricing.discount)}</dd></div>}
            <div className="flex justify-between"><dt>Shipping</dt><dd>{pricing ? (pricing.shipping === 0 ? 'Free' : formatINR(pricing.shipping)) : '—'}</dd></div>
            {pricing && pricing.codFee > 0 && <div className="flex justify-between"><dt>COD fee</dt><dd>{formatINR(pricing.codFee)}</dd></div>}
            <div className="flex justify-between border-t border-line pt-3 text-[17px] font-medium"><dt>Total payable</dt><dd>{pricing ? formatINR(pricing.total) : '—'}</dd></div>
          </dl>
          <p className="text-[12px] text-smoke">Prices include GST. Totals are calculated by our server from current prices.</p>
          {!quoteErr && (quoteStale || (!quote && quoteBusy)) && <p role="status" className="text-[13px] text-smoke">{quote ? 'Updating your total…' : 'Calculating your total…'}</p>}
          {quoteErr && (
            <p role="alert" className="flex items-start justify-between gap-3 text-[13px] text-sale">
              <span>{quoteErr}</span>
              <button type="button" className="link shrink-0 text-ink disabled:opacity-50" disabled={quoteBusy} onClick={() => { setQuoteErr(''); setQuoteTry((n) => n + 1); }}>{quoteBusy ? 'Checking…' : 'Try again'}</button>
            </p>
          )}
          {formErr && <p role="alert" className="text-[13px] text-sale">{formErr}</p>}
          <button type="button" className="btn-dark w-full" onClick={() => void place()} aria-busy={placing} disabled={placing || loading || !pricing || quoteStale || Boolean(quoteErr) || Boolean(notServiceable) || (!cart.ready && !placing)}>
            {placing ? 'Placing order…' : paymentMethod === 'cod' ? `Place order · ${pricing ? formatINR(pricing.total) : ''}` : `Pay ${pricing ? formatINR(pricing.total) : ''}`}
          </button>
          <p className="text-center text-[12px] text-smoke">By placing your order you agree to our <Link to="/help/terms" className="link">terms</Link> and <Link to="/help/returns" className="link">returns policy</Link>.</p>
        </aside>
      </div>
      {payment.dialog}
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`co-s${n}`}>
      <h2 id={`co-s${n}`} className="mb-5 flex items-center gap-3 text-[13px] font-semibold uppercase tracking-[0.22em]"><span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-[11px] text-white">{n}</span>{title}</h2>
      {children}
    </section>
  );
}

function Choice({ checked, onChange, title, detail, right, disabled }: { checked: boolean; onChange: () => void; title: string; detail: string; right?: string; disabled?: boolean }) {
  return (
    <label className={cx('flex items-center gap-4 border p-4 text-[14px]', disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer', checked ? 'border-ink' : 'border-line')}>
      <input type="radio" checked={checked} onChange={onChange} disabled={disabled} className="accent-ink" />
      <span className="flex-1"><span className="block font-medium">{title}</span><span className="text-[13px] text-smoke">{detail}</span></span>
      {right && <span className="font-medium">{right}</span>}
    </label>
  );
}
