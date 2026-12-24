import { Fragment, type ReactNode } from 'react';
import { formatINR, type Address, type Invoice } from '@shared';
import { formatAddress } from '@/components/AddressForm';
import { PAYMENT_LABEL } from '@/components/OrderBits';
import { cx, formatDate } from '@/lib/util';

/**
 * The DATES tax invoice (layout: identity and invoice details on top, seller / buyer / shipping blocks, a GST line
 * table, totals, amount in words, payment, declaration and signatory). Shows exactly what the server stored on the
 * order; it calculates nothing.
 *
 * mode:
 * - "issued": the tax invoice.
 * - "draft" (admins): a preview built from the business details entered so far. No invoice number is used; missing
 *   details read "Pending".
 * - "summary" (customers, before the store's tax details are complete): the order lines and totals only. GST columns
 *   and the seller's tax details read "Pending"; the heading says it is not yet a tax invoice.
 */
export function InvoiceView({ inv, mode, brandEmail, missing = [] }: { inv: Invoice; mode: 'issued' | 'draft' | 'summary'; brandEmail?: string; missing?: string[] }) {
  const s = inv.seller;
  const taxCols = mode !== 'summary';
  const igst = inv.interState;
  const rows = [...inv.lines.map((l) => ({ l, charge: false })), ...inv.charges.map((l) => ({ l, charge: true }))];

  return (
    <article className="invoice relative mx-auto w-full max-w-[1000px] overflow-hidden rounded-[18px] border border-line bg-paper text-[12.5px] leading-relaxed text-ink shadow-[0_30px_60px_-40px_rgb(48_39_31/0.45)] print:max-w-none print:rounded-none print:border-0 print:shadow-none">
      {mode !== 'issued' && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0 grid place-items-center overflow-hidden">
          <span className="-rotate-[24deg] select-none text-[64px] font-semibold uppercase tracking-[0.3em] text-champagne/15 sm:text-[110px]">{mode === 'draft' ? 'Draft' : 'Summary'}</span>
        </div>
      )}

      {/* 1. Identity + invoice details */}
      <header className="relative z-[1] flex flex-col gap-5 border-b border-line bg-cream px-5 py-6 sm:flex-row sm:items-start sm:justify-between sm:px-8">
        <div className="flex items-center gap-3.5">
          <img src="/brand/dates-badge-256.png" alt="" width={56} height={56} className="h-14 w-14" />
          <div>
            <p className="text-[22px] font-semibold leading-none tracking-[0.32em]">DATES</p>
            <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.34em] text-bronze">Feel Free</p>
            {s.tradeName && <p className="mt-1 text-smoke">{s.tradeName}</p>}
          </div>
        </div>
        <div className="sm:text-right">
          <h1 className="text-[20px] font-semibold tracking-[0.04em]">{mode === 'summary' ? 'Order summary' : 'Tax Invoice'}</h1>
          {mode === 'summary' && <p className="text-smoke">Not a tax invoice yet. The tax invoice appears here once it is issued.</p>}
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 sm:justify-end sm:text-right [&_dt]:text-smoke">
            {mode !== 'summary' && <><dt>Invoice no.</dt><dd className="font-semibold tabular-nums">{inv.number || <Pending>Assigned when issued</Pending>}</dd></>}
            {mode !== 'summary' && <><dt>Invoice date</dt><dd className="tabular-nums">{mode === 'issued' ? formatDate(inv.issuedAt) : <Pending>Assigned when issued</Pending>}</dd></>}
            <dt>Order no.</dt><dd className="font-medium tabular-nums">{inv.orderNumber}</dd>
            <dt>Order date</dt><dd className="tabular-nums">{formatDate(inv.orderDate)}</dd>
          </dl>
        </div>
      </header>

      {mode === 'draft' && missing.length > 0 && (
        <div className="no-print relative z-[1] border-b border-line bg-[#fbf3e2] px-5 py-3 text-[12.5px] sm:px-8" role="note">
          <p className="font-semibold">Not issued yet: these details are missing or unconfirmed</p>
          <p className="text-smoke">{missing.join(' · ')}. Fill them in under Admin → Settings → Invoice &amp; business details.</p>
        </div>
      )}

      {/* 2. Seller / bill to / ship to */}
      <section className="relative z-[1] grid gap-5 border-b border-line px-5 py-5 sm:px-8 md:grid-cols-3 print:grid-cols-3">
        <Block title="Sold by">
          <p className="font-semibold">{s.legalName || <Pending>Legal name</Pending>}</p>
          <p className="whitespace-pre-line">{s.address || <Pending>Registered address</Pending>}</p>
          <Kv k="GSTIN" v={s.gstin} />
          <Kv k="PAN" v={s.pan} />
          <Kv k="State" v={s.state ? `${s.state} (code ${s.stateCode})` : ''} />
          {(s.supportEmail || brandEmail) && <p className="text-smoke">{s.supportEmail || brandEmail}{s.supportPhone ? ` · ${s.supportPhone}` : ''}</p>}
        </Block>
        <Block title="Bill to">
          <AddressLines a={inv.buyer.billing} />
          <p className="text-smoke">{inv.buyer.phone}{inv.buyer.email ? ` · ${inv.buyer.email}` : ''}</p>
        </Block>
        <Block title="Ship to">
          <AddressLines a={inv.buyer.shipping} />
          <Kv k="Place of supply" v={inv.placeOfSupply.code ? `${inv.placeOfSupply.state} (${inv.placeOfSupply.code})` : inv.placeOfSupply.state} always />
          {taxCols && s.stateCode && <p className="text-smoke">{igst ? 'Inter-state supply: IGST' : 'Intra-state supply: CGST + SGST'}</p>}
        </Block>
      </section>

      {/* 3. Lines: cards on phones, a table on wider screens and on paper */}
      <section className="relative z-[1] px-5 py-5 sm:px-8">
        <ol className="space-y-3 md:hidden print:hidden">
          {rows.map(({ l, charge }, i) => (
            <li key={i} className="rounded-xl border border-line p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-medium">{l.description}</p>{!charge && <p className="text-smoke">SKU {l.sku} · HSN {l.hsn || (mode === 'issued' ? '—' : 'Pending')}</p>}</div>
                <p className="shrink-0 font-semibold tabular-nums">{formatINR(l.total)}</p>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px] [&_dd]:text-right [&_dd]:tabular-nums [&_dt]:text-smoke">
                {!charge && <><dt>Qty × price</dt><dd>{l.qty} × {formatINR(l.unitPrice)}</dd></>}
                {l.discount > 0 && <><dt>Discount</dt><dd>−{formatINR(l.discount)}</dd></>}
                {taxCols ? <>
                  <dt>Taxable value</dt><dd>{formatINR(l.taxable)}</dd>
                  {igst ? <><dt>IGST {l.rate}%</dt><dd>{formatINR(l.igst)}</dd></> : <><dt>CGST {l.rate / 2}%</dt><dd>{formatINR(l.cgst)}</dd><dt>SGST {l.rate / 2}%</dt><dd>{formatINR(l.sgst)}</dd></>}
                </> : <><dt>GST</dt><dd><Pending>Pending</Pending></dd></>}
              </dl>
            </li>
          ))}
        </ol>

        <div className="hidden md:block print:block">
          <table className="w-full border-collapse text-left text-[12px] [&_td]:align-top [&_th]:font-semibold">
            <thead>
              <tr className="border-y border-ink/70 text-[10.5px] uppercase tracking-[0.08em] [&_th]:px-1.5 [&_th]:py-2">
                <th className="w-6">#</th>
                <th>Product</th>
                <th>HSN</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Unit price</th>
                <th className="text-right">Discount</th>
                {taxCols && <th className="text-right">Taxable value</th>}
                {taxCols && <th className="text-right">GST %</th>}
                {taxCols && (igst ? <th className="text-right">IGST</th> : <><th className="text-right">CGST</th><th className="text-right">SGST</th></>)}
                {!taxCols && <th className="text-right">GST</th>}
                <th className="text-right">Total</th>
              </tr>
            </thead>
            <tbody className="[&_td]:px-1.5 [&_td]:py-2 [&_td.n]:text-right [&_td.n]:tabular-nums">
              {rows.map(({ l, charge }, i) => (
                <tr key={i} className={cx('border-b border-line', charge && 'text-smoke')}>
                  <td>{charge ? '' : i + 1}</td>
                  <td><span className={cx(!charge && 'font-medium text-ink')}>{l.description}</span>{!charge && <span className="block text-smoke">SKU {l.sku}</span>}</td>
                  <td>{charge ? '' : l.hsn || (mode === 'issued' ? '—' : <Pending>Pending</Pending>)}</td>
                  <td className="n">{l.qty}</td>
                  <td className="n">{formatINR(l.unitPrice)}</td>
                  <td className="n">{l.discount ? `−${formatINR(l.discount)}` : '—'}</td>
                  {taxCols && <td className="n">{formatINR(l.taxable)}</td>}
                  {taxCols && <td className="n">{l.rate}%</td>}
                  {taxCols && (igst ? <td className="n">{formatINR(l.igst)}</td> : <><td className="n">{formatINR(l.cgst)}<span className="block text-[10.5px] text-smoke">{l.rate / 2}%</span></td><td className="n">{formatINR(l.sgst)}<span className="block text-[10.5px] text-smoke">{l.rate / 2}%</span></td></>)}
                  {!taxCols && <td className="n"><Pending>Pending</Pending></td>}
                  <td className="n font-medium text-ink">{formatINR(l.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-b-2 border-ink/70 font-semibold [&_td]:px-1.5 [&_td]:py-2.5 [&_td.n]:text-right [&_td.n]:tabular-nums">
                <td />
                <td colSpan={2}>Total</td>
                <td className="n">{inv.lines.reduce((t, l) => t + l.qty, 0)}</td>
                <td />
                <td className="n">{inv.totals.discount ? `−${formatINR(inv.totals.discount)}` : '—'}</td>
                {taxCols && <td className="n">{formatINR(inv.totals.taxable)}</td>}
                {taxCols && <td />}
                {taxCols && (igst ? <td className="n">{formatINR(inv.totals.igst)}</td> : <><td className="n">{formatINR(inv.totals.cgst)}</td><td className="n">{formatINR(inv.totals.sgst)}</td></>)}
                {!taxCols && <td />}
                <td className="n">{formatINR(inv.totals.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* 4. Totals, amount in words, payment */}
      <section className="relative z-[1] grid gap-5 border-t border-line px-5 py-5 sm:px-8 md:grid-cols-[1fr_minmax(260px,340px)] print:grid-cols-[1fr_300px]">
        <div className="space-y-3">
          <div><p className="label">Amount in words</p><p className="font-medium">{inv.amountInWords}</p></div>
          <div>
            <p className="label">Payment</p>
            <p>{inv.payment.method === 'cod' ? 'Cash on Delivery' : 'Paid online (Razorpay)'} · {PAYMENT_LABEL[inv.payment.status]}</p>
            {inv.payment.reference && <p className="text-smoke">Payment reference {inv.payment.reference}</p>}
          </div>
          <p className="text-smoke">Prices include GST. Tax payable on reverse charge: No.</p>
        </div>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 self-start rounded-xl bg-cream px-4 py-3.5 [&_dd]:text-right [&_dd]:tabular-nums">
          <dt>Items (incl. GST)</dt><dd>{formatINR(inv.lines.reduce((t, l) => t + l.gross, 0))}</dd>
          {inv.totals.discount > 0 && <><dt>Discount</dt><dd>−{formatINR(inv.totals.discount)}</dd></>}
          {inv.charges.map((c) => <Fragment key={c.description}><dt>{c.description}</dt><dd>{formatINR(c.total)}</dd></Fragment>)}
          {taxCols && <><dt className="text-smoke">Taxable value</dt><dd className="text-smoke">{formatINR(inv.totals.taxable)}</dd></>}
          {taxCols && (igst
            ? <><dt className="text-smoke">IGST</dt><dd className="text-smoke">{formatINR(inv.totals.igst)}</dd></>
            : <><dt className="text-smoke">CGST</dt><dd className="text-smoke">{formatINR(inv.totals.cgst)}</dd><dt className="text-smoke">SGST</dt><dd className="text-smoke">{formatINR(inv.totals.sgst)}</dd></>)}
          <div className="col-span-2 mt-1.5 flex items-baseline justify-between gap-4 border-t border-line pt-2 text-[14px] font-semibold">
            <dt>Grand total</dt><dd className="tabular-nums">{formatINR(inv.totals.total)}</dd>
          </div>
        </dl>
      </section>

      {/* 5. Declaration + signatory */}
      <footer className="relative z-[1] grid gap-6 border-t border-line px-5 py-6 sm:px-8 md:grid-cols-[1fr_auto] print:grid-cols-[1fr_auto]">
        <div className="max-w-xl">
          <p className="label">Declaration</p>
          <p className="text-smoke">We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</p>
          <p className="mt-3 text-[11px] text-smoke">This is a computer-generated invoice.</p>
        </div>
        <div className="min-w-[220px] md:text-right">
          <p>For <span className="font-semibold">{s.legalName || s.tradeName || <Pending>Legal name</Pending>}</span></p>
          <div className="my-3 h-12 border-b border-ink/40" />
          <p className="font-medium">Authorised signatory</p>
          {s.signatory && <p className="text-smoke">{s.signatory}</p>}
        </div>
      </footer>
    </article>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <div className="space-y-0.5"><p className="label mb-1.5">{title}</p>{children}</div>;
}

function Kv({ k, v, always }: { k: string; v: string; always?: boolean }) {
  return <p><span className="text-smoke">{k}: </span>{v ? <span className="font-medium tabular-nums">{v}</span> : always ? '—' : <Pending>Pending</Pending>}</p>;
}

function AddressLines({ a }: { a: Address }) {
  return <><p className="font-semibold">{a.name}</p><p>{formatAddress(a)}</p></>;
}

/** A detail the store has not provided yet. Never replaced by an invented value. */
function Pending({ children }: { children: ReactNode }) {
  return <span className="inv-pending rounded bg-[#f6e7c8] px-1.5 py-px text-[11px] font-semibold uppercase tracking-[0.08em] text-bronze">{children}</span>;
}

