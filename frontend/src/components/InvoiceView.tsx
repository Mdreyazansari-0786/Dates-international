import { Fragment, type ReactNode } from 'react';
import { formatINR, stateCodeFor, type Address, type Invoice, type InvoiceLine } from '@shared';
import { formatAddress } from '@/components/AddressForm';
import { PAYMENT_LABEL } from '@/components/OrderBits';
import { cx, formatDate } from '@/lib/util';

/**
 * The DATES tax invoice, laid out like a GST tax invoice (Rule 46 of the CGST Rules):
 * brand and title; an invoice-details strip (number, dates, place of supply, reverse charge); seller / bill to /
 * ship to with GSTIN, PAN and state codes; the line table (HSN, quantity in pieces, rate, discount, taxable value,
 * GST); an HSN-wise tax summary; totals and the amount in words; payment; declaration, terms and the signatory.
 *
 * It shows exactly what the server stored on the order and calculates no tax. The HSN summary only groups and adds
 * up the stored lines (shipping and the COD fee, being part of the supply of the goods, are grouped with the line
 * whose rate they were taxed at).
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
  const pieces = inv.lines.reduce((t, l) => t + l.qty, 0);
  const taxTotal = inv.totals.cgst + inv.totals.sgst + inv.totals.igst;
  const pending = (label: string) => (mode === 'issued' ? '—' : <Pending>{label}</Pending>);
  const pos = inv.placeOfSupply.code ? `${inv.placeOfSupply.state} (${inv.placeOfSupply.code})` : inv.placeOfSupply.state;
  const sellerName = s.tradeName || s.legalName;

  return (
    <article className="invoice relative mx-auto w-full max-w-[1000px] overflow-hidden rounded-[18px] border border-line bg-paper text-[12.5px] leading-relaxed text-ink shadow-[0_30px_60px_-40px_rgb(48_39_31/0.45)] print:max-w-none print:rounded-none print:border-0 print:shadow-none">
      {mode !== 'issued' && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0 grid place-items-center overflow-hidden">
          <span className="-rotate-[24deg] select-none text-[64px] font-semibold uppercase tracking-[0.3em] text-champagne/15 sm:text-[110px]">{mode === 'draft' ? 'Draft' : 'Summary'}</span>
        </div>
      )}

      {/* 1. Brand + title */}
      <header className="relative z-[1] flex flex-col gap-4 border-b border-line bg-cream px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-center gap-3.5">
          <img src="/brand/dates-badge-256.png" alt="" width={60} height={60} className="h-[60px] w-[60px]" />
          <div>
            <p className="text-[24px] font-semibold leading-none tracking-[0.32em]">DATES</p>
            <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.34em] text-bronze">Feel Free</p>
            {s.tradeName && <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-smoke">{s.tradeName}</p>}
          </div>
        </div>
        <div className="sm:text-right">
          <h1 className="text-[22px] font-semibold uppercase tracking-[0.14em]">{mode === 'summary' ? 'Order summary' : 'Tax Invoice'}</h1>
          {mode === 'summary'
            ? <p className="text-smoke">Not a tax invoice yet. The tax invoice appears here once it is issued.</p>
            : <p className="mt-1 inline-block rounded-full border border-champagne/60 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-bronze">{mode === 'issued' ? 'Original for recipient' : 'Preview · not issued'}</p>}
        </div>
      </header>

      {/* 2. Invoice details */}
      <section aria-label="Invoice details" className={cx('inv-meta relative z-[1] grid gap-px border-b border-line bg-line', mode === 'summary' ? 'grid-cols-2 lg:grid-cols-4 print:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 print:grid-cols-6')}>
        {mode !== 'summary' && <Meta k="Invoice no." v={inv.number || <Pending>Assigned when issued</Pending>} strong />}
        {mode !== 'summary' && <Meta k="Invoice date" v={mode === 'issued' ? formatDate(inv.issuedAt) : <Pending>Assigned when issued</Pending>} />}
        <Meta k="Order no." v={inv.orderNumber} strong={mode === 'summary'} />
        <Meta k="Order date" v={formatDate(inv.orderDate)} />
        <Meta k="Place of supply" v={pos || '—'} />
        <Meta k="Reverse charge" v="No" />
      </section>

      {mode === 'draft' && missing.length > 0 && (
        <div className="no-print relative z-[1] border-b border-line bg-[#fbf3e2] px-5 py-3 text-[12.5px] sm:px-8" role="note">
          <p className="font-semibold">Not issued yet: these details are missing or unconfirmed</p>
          <p className="text-smoke">{missing.join(' · ')}. Fill them in under Admin → Settings → Invoice &amp; business details.</p>
        </div>
      )}

      {/* 3. Seller / bill to / ship to */}
      <section className="relative z-[1] grid gap-5 border-b border-line px-5 py-5 sm:px-8 md:grid-cols-3 print:grid-cols-3">
        <Block title="Sold by">
          <p className="font-semibold uppercase tracking-[0.04em]">{sellerName || <Pending>Legal name</Pending>}</p>
          {s.tradeName && <p><span className="text-smoke">Legal name: </span>{s.legalName ? <span className="font-medium">{s.legalName}</span> : <Pending>Legal name</Pending>}</p>}
          <p className="whitespace-pre-line">{s.address || <Pending>Registered address</Pending>}</p>
          <Kv k="GSTIN" v={s.gstin} />
          <Kv k="PAN" v={s.pan} />
          <Kv k="State" v={s.state ? `${s.state} (${s.stateCode})` : ''} />
          {(s.supportEmail || brandEmail || s.supportPhone) && <p className="text-smoke">{[s.supportEmail || brandEmail, s.supportPhone].filter(Boolean).join(' · ')}</p>}
        </Block>
        <Block title="Bill to">
          <AddressLines a={inv.buyer.billing} />
          <p className="text-smoke">{inv.buyer.phone}{inv.buyer.email ? ` · ${inv.buyer.email}` : ''}</p>
        </Block>
        <Block title="Ship to">
          <AddressLines a={inv.buyer.shipping} />
          {taxCols && s.stateCode && <p className="text-smoke">{igst ? 'Inter-state supply: IGST' : 'Intra-state supply: CGST + SGST'}</p>}
        </Block>
      </section>

      {/* 4. Lines: cards on phones, a table on wider screens and on paper */}
      <section className="relative z-[1] px-5 py-5 sm:px-8">
        <ol className="space-y-3 md:hidden print:hidden">
          {rows.map(({ l, charge }, i) => (
            <li key={i} className="rounded-xl border border-line p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-medium">{l.description}</p>{!charge && <p className="text-smoke">SKU {l.sku} · HSN {l.hsn || (mode === 'issued' ? '—' : 'Pending')}</p>}</div>
                <p className="shrink-0 font-semibold tabular-nums">{formatINR(l.total)}</p>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px] [&_dd]:text-right [&_dd]:tabular-nums [&_dt]:text-smoke">
                {!charge && <><dt>Qty × rate</dt><dd>{l.qty} PCS × {formatINR(l.unitPrice)}</dd></>}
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
          <table className="inv-lines w-full border-collapse text-left text-[12px] [&_td]:align-top [&_th]:font-semibold">
            <thead>
              <tr className="border-y border-ink/70 bg-cream text-[10.5px] uppercase tracking-[0.08em] [&_th]:px-1.5 [&_th]:py-2">
                <th className="w-6">#</th>
                <th>Item</th>
                <th>HSN</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Rate</th>
                <th className="text-right">Discount</th>
                {taxCols && <th className="text-right">Taxable value</th>}
                {taxCols && <th className="text-right">GST</th>}
                {taxCols && (igst ? <th className="text-right">IGST</th> : <><th className="text-right">CGST</th><th className="text-right">SGST</th></>)}
                {!taxCols && <th className="text-right">GST</th>}
                <th className="text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="[&_td]:px-1.5 [&_td]:py-2 [&_td.n]:text-right [&_td.n]:tabular-nums">
              {rows.map(({ l, charge }, i) => (
                <tr key={i} className={cx('border-b border-line', charge && 'text-smoke')}>
                  <td>{charge ? '' : i + 1}</td>
                  <td><span className={cx(!charge && 'font-medium text-ink')}>{l.description}</span>{!charge && <span className="block text-smoke">SKU {l.sku}</span>}</td>
                  <td className="tabular-nums">{charge ? '' : l.hsn || pending('Pending')}</td>
                  <td className="n whitespace-nowrap">{l.qty}{!charge && <span className="text-[10.5px] text-smoke"> PCS</span>}</td>
                  <td className="n">{formatINR(l.unitPrice)}</td>
                  <td className="n">{l.discount ? `−${formatINR(l.discount)}` : '—'}</td>
                  {taxCols && <td className="n">{formatINR(l.taxable)}</td>}
                  {taxCols && <td className="n">{l.rate}%</td>}
                  {taxCols && (igst
                    ? <td className="n">{formatINR(l.igst)}</td>
                    : <><td className="n">{formatINR(l.cgst)}<span className="block text-[10.5px] text-smoke">{l.rate / 2}%</span></td><td className="n">{formatINR(l.sgst)}<span className="block text-[10.5px] text-smoke">{l.rate / 2}%</span></td></>)}
                  {!taxCols && <td className="n"><Pending>Pending</Pending></td>}
                  <td className="n font-medium text-ink">{formatINR(l.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-b-2 border-ink/70 font-semibold [&_td]:px-1.5 [&_td]:py-2.5 [&_td.n]:text-right [&_td.n]:tabular-nums">
                <td />
                <td colSpan={2}>Total</td>
                <td className="n whitespace-nowrap">{pieces}<span className="text-[10.5px] font-normal text-smoke"> PCS</span></td>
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

      {/* 5. HSN-wise tax summary + totals */}
      <section className="relative z-[1] grid gap-5 border-t border-line px-5 py-5 sm:px-8 md:grid-cols-[1fr_minmax(260px,330px)] print:grid-cols-[1fr_280px]">
        <div className="min-w-0">
          {taxCols ? <HsnSummary inv={inv} pending={pending} /> : <p className="text-smoke">The GST breakdown appears on the tax invoice.</p>}
        </div>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 self-start rounded-xl bg-cream px-4 py-3.5 [&_dd]:text-right [&_dd]:tabular-nums">
          <dt>Items (incl. GST)</dt><dd>{formatINR(inv.lines.reduce((t, l) => t + l.gross, 0))}</dd>
          {inv.totals.discount > 0 && <><dt>Discount</dt><dd>−{formatINR(inv.totals.discount)}</dd></>}
          {inv.charges.map((c) => <Fragment key={c.description}><dt>{c.description}</dt><dd>{formatINR(c.total)}</dd></Fragment>)}
          {taxCols && <>
            <div aria-hidden className="col-span-2 my-1 border-t border-line" />
            <dt className="text-smoke">Taxable value</dt><dd className="text-smoke">{formatINR(inv.totals.taxable)}</dd>
            {igst
              ? <><dt className="text-smoke">IGST</dt><dd className="text-smoke">{formatINR(inv.totals.igst)}</dd></>
              : <><dt className="text-smoke">CGST</dt><dd className="text-smoke">{formatINR(inv.totals.cgst)}</dd><dt className="text-smoke">SGST</dt><dd className="text-smoke">{formatINR(inv.totals.sgst)}</dd></>}
            <dt className="text-smoke">Total GST</dt><dd className="text-smoke">{formatINR(taxTotal)}</dd>
          </>}
          <div className="col-span-2 mt-1.5 flex items-baseline justify-between gap-4 border-t border-ink/60 pt-2 text-[15px] font-semibold">
            <dt>Grand total</dt><dd className="tabular-nums">{formatINR(inv.totals.total)}</dd>
          </div>
        </dl>
      </section>

      {/* 6. Amount in words + payment */}
      <section className="relative z-[1] grid gap-4 border-t border-line px-5 py-4 sm:px-8 md:grid-cols-2 print:grid-cols-2">
        <div><p className="label">Amount in words</p><p className="font-medium">{inv.amountInWords}</p></div>
        <div>
          <p className="label">Payment</p>
          <p>{inv.payment.method === 'cod' ? 'Cash on Delivery' : 'Paid online (Razorpay)'} · {PAYMENT_LABEL[inv.payment.status]}</p>
          {inv.payment.reference && <p className="text-smoke">Payment reference {inv.payment.reference}</p>}
        </div>
      </section>

      {/* 7. Declaration, terms + signatory */}
      <footer className="relative z-[1] grid gap-6 border-t border-line px-5 py-6 sm:px-8 md:grid-cols-[1fr_auto] print:grid-cols-[1fr_auto]">
        <div className="max-w-xl space-y-3">
          <div>
            <p className="label">Declaration</p>
            <p className="text-smoke">We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</p>
          </div>
          <ul className="list-disc space-y-0.5 pl-4 text-[11.5px] text-smoke">
            <li>Prices include GST. Tax payable on reverse charge: No.</li>
            <li>Supply to an unregistered buyer (B2C).</li>
            <li>This is a computer-generated invoice. E. &amp; O.E.</li>
          </ul>
        </div>
        <div className="min-w-[230px] md:text-right">
          <p>For <span className="font-semibold uppercase tracking-[0.04em]">{sellerName || <Pending>Legal name</Pending>}</span></p>
          <div className="inv-sign my-3 h-12 border-b border-ink/40" />
          <p className="font-medium">Authorised signatory</p>
          {s.signatory && <p className="text-smoke">{s.signatory}</p>}
        </div>
      </footer>
      <p className="inv-thanks relative z-[1] border-t border-line bg-cream px-5 py-2.5 text-center text-[11px] uppercase tracking-[0.2em] text-smoke sm:px-8">Thank you for shopping with DATES</p>
    </article>
  );
}

/**
 * HSN-wise tax summary: the stored lines grouped by HSN and rate. Shipping and the COD fee are taxed at the rate of
 * the principal goods (composite supply), so they are counted with the first line at that rate.
 */
function HsnSummary({ inv, pending }: { inv: Invoice; pending: (label: string) => ReactNode }) {
  const igst = inv.interState;
  const groups: { hsn: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number }[] = [];
  const add = (hsn: string, l: InvoiceLine) => {
    let g = groups.find((x) => x.hsn === hsn && x.rate === l.rate);
    if (!g) groups.push((g = { hsn, rate: l.rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 }));
    g.taxable += l.taxable; g.cgst += l.cgst; g.sgst += l.sgst; g.igst += l.igst;
  };
  inv.lines.forEach((l) => add(l.hsn, l));
  inv.charges.forEach((c) => add(inv.lines.find((l) => l.rate === c.rate)?.hsn ?? '', c));
  const t = groups.reduce((a, g) => ({ taxable: a.taxable + g.taxable, cgst: a.cgst + g.cgst, sgst: a.sgst + g.sgst, igst: a.igst + g.igst }), { taxable: 0, cgst: 0, sgst: 0, igst: 0 });

  return (
    <div>
      <p className="label mb-1.5">HSN-wise tax summary</p>
      <div className="overflow-x-auto">
        <table className="inv-hsn w-full border-collapse text-left text-[11.5px] [&_td]:px-1.5 [&_td]:py-1.5 [&_th]:px-1.5 [&_th]:py-1.5 [&_th]:font-semibold [&_.n]:text-right [&_.n]:tabular-nums">
          <thead>
            <tr className="border-y border-line bg-cream text-[10px] uppercase tracking-[0.08em]">
              <th>HSN</th>
              <th className="n">Taxable value</th>
              {igst ? <th className="n">IGST</th> : <><th className="n">CGST</th><th className="n">SGST</th></>}
              <th className="n">Total tax</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g, i) => (
              <tr key={i} className="border-b border-line">
                <td className="tabular-nums">{g.hsn || pending('Pending')}</td>
                <td className="n">{formatINR(g.taxable)}</td>
                {igst
                  ? <td className="n">{formatINR(g.igst)}<span className="block text-[10px] text-smoke">{g.rate}%</span></td>
                  : <><td className="n">{formatINR(g.cgst)}<span className="block text-[10px] text-smoke">{g.rate / 2}%</span></td><td className="n">{formatINR(g.sgst)}<span className="block text-[10px] text-smoke">{g.rate / 2}%</span></td></>}
                <td className="n">{formatINR(g.cgst + g.sgst + g.igst)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td>Total</td>
              <td className="n">{formatINR(t.taxable)}</td>
              {igst ? <td className="n">{formatINR(t.igst)}</td> : <><td className="n">{formatINR(t.cgst)}</td><td className="n">{formatINR(t.sgst)}</td></>}
              <td className="n">{formatINR(t.cgst + t.sgst + t.igst)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-1.5 text-[11px] text-smoke">Shipping and cash-on-delivery charges are part of the supply of the goods and are taxed with them.</p>
    </div>
  );
}

function Meta({ k, v, strong }: { k: string; v: ReactNode; strong?: boolean }) {
  return (
    <div className="bg-paper px-5 py-3 sm:px-6 lg:px-4 print:px-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-smoke">{k}</p>
      <p className={cx('mt-0.5 tabular-nums', strong && 'font-semibold')}>{v}</p>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <div className="space-y-0.5"><p className="label mb-1.5">{title}</p>{children}</div>;
}

function Kv({ k, v, always }: { k: string; v: string; always?: boolean }) {
  return <p><span className="text-smoke">{k}: </span>{v ? <span className="font-medium tabular-nums">{v}</span> : always ? '—' : <Pending>Pending</Pending>}</p>;
}

function AddressLines({ a }: { a: Address }) {
  const code = stateCodeFor(a.state);
  return <><p className="font-semibold">{a.name}</p><p>{formatAddress(a)}</p>{a.state && <p><span className="text-smoke">State: </span>{a.state}{code ? ` (${code})` : ''}</p>}</>;
}

/** A detail the store has not provided yet. Never replaced by an invented value. */
function Pending({ children }: { children: ReactNode }) {
  return <span className="inv-pending rounded bg-[#f6e7c8] px-1.5 py-px text-[11px] font-semibold uppercase tracking-[0.08em] text-bronze">{children}</span>;
}
