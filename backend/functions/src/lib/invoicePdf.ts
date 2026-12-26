// The tax invoice as an A4 PDF, drawn on the server from the invoice stored on the order (the same data the
// invoice page shows; nothing is recalculated here). Used for the invoice email attachment and "Download PDF".
// Fonts: Inter (SIL Open Font License, assets/fonts/OFL.txt), which has the ₹ sign; PDF's built-in fonts do not.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { formatINR, hsnSummary, stateCodeFor, type Address, type Invoice, type InvoiceLine } from '../../../../shared';

const INK = '#211c18';
const SMOKE = '#6b6055';
const LINE = '#d8c9b5';
const CREAM = '#f2ebdd';
const GOLD = '#9c7a3c';

const PAYMENT_LABEL: Record<string, string> = {
  pending: 'Awaiting payment', paid: 'Paid', failed: 'Failed', cod_pending: 'Pay on delivery', cod_collected: 'Paid (COD)',
  refund_pending: 'Refund pending', refunded: 'Refunded', partially_refunded: 'Partially refunded',
};

/** assets/ sits next to lib/ when deployed or emulated, and two levels up from src/lib/ when tests import this file. */
function assetsDir() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const found = [path.join(here, '../assets'), path.join(here, '../../assets')].find((d) => existsSync(path.join(d, 'fonts/Inter-Regular.ttf')));
  if (!found) throw new Error('Invoice PDF fonts are missing (backend/functions/assets/fonts).');
  return found;
}

const IST = 'Asia/Kolkata';
const day = (ms: number) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST });
const withCode = (state: string, code?: string | null) => (state ? `${state}${(code ?? stateCodeFor(state)) ? ` (${code ?? stateCodeFor(state)})` : ''}` : '');
const addressLines = (a: Address) => [a.line1, a.line2, a.landmark, `${a.city}, ${a.state} ${a.pincode}`].filter(Boolean).join(', ');
export const invoicePdfName = (inv: Pick<Invoice, 'number'>) => `DATES-invoice-${inv.number.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;

/** Renders an issued invoice (it must have a number). Resolves to the PDF bytes. */
export function renderInvoicePdf(inv: Invoice): Promise<Buffer> {
  if (!inv.number) return Promise.reject(new Error('Only an issued invoice (with a number) can be rendered.'));
  const dir = assetsDir();
  const doc = new PDFDocument({
    size: 'A4', margins: { top: 36, bottom: 30, left: 36, right: 36 }, compress: true,
    info: { Title: `Tax invoice ${inv.number}`, Author: inv.seller.tradeName || inv.seller.legalName, Subject: `Order ${inv.orderNumber}` },
  });
  doc.registerFont('R', path.join(dir, 'fonts/Inter-Regular.ttf'));
  doc.registerFont('B', path.join(dir, 'fonts/Inter-SemiBold.ttf'));
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => { doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject); });

  const L = 36;
  const W = doc.page.width - 72;
  const R = L + W;
  const BOTTOM = doc.page.height - 30;
  const sellerName = inv.seller.tradeName || inv.seller.legalName;
  const igst = inv.interState;
  let y = 36;

  const t = (s: string, x: number, yy: number, o: { w?: number; size?: number; font?: 'R' | 'B'; color?: string; align?: 'left' | 'right' | 'center'; spacing?: number; gap?: number } = {}) => {
    doc.font(o.font ?? 'R').fontSize(o.size ?? 8).fillColor(o.color ?? INK)
      .text(s, x, yy, { width: o.w, align: o.align ?? 'left', characterSpacing: o.spacing ?? 0, lineGap: o.gap ?? 1.5, lineBreak: o.w !== undefined });
  };
  const h = (s: string, w: number, size = 8, font: 'R' | 'B' = 'R', gap = 1.5) => doc.font(font).fontSize(size).heightOfString(s, { width: w, lineGap: gap });
  const label = (s: string, x: number, yy: number, w?: number) => t(s.toUpperCase(), x, yy, { size: 6.2, color: SMOKE, spacing: 0.9, w, font: 'B' });
  const hr = (yy: number, x1 = L, x2 = R, color = LINE, width = 0.6) => doc.moveTo(x1, yy).lineTo(x2, yy).lineWidth(width).strokeColor(color).stroke();
  const ensure = (need: number) => { if (y + need > BOTTOM - 10) { doc.addPage(); y = 36; } };

  // 1. header band
  doc.rect(L, y, W, 68).fill(CREAM);
  doc.image(readFileSync(path.join(dir, 'dates-badge.png')), L + 14, y + 9, { width: 50, height: 50 });
  t('DATES', L + 76, y + 12, { size: 19, font: 'B', spacing: 4.5 });
  t('FEEL FREE', L + 77, y + 37, { size: 6.5, color: GOLD, spacing: 2.2, font: 'B' });
  if (inv.seller.tradeName) t(inv.seller.tradeName.toUpperCase(), L + 77, y + 48, { size: 6.5, color: SMOKE, spacing: 1.6, font: 'B' });
  t('TAX INVOICE', L, y + 14, { w: W - 16, align: 'right', size: 15, font: 'B', spacing: 2.4 });
  const pill = 'ORIGINAL FOR RECIPIENT';
  doc.font('B').fontSize(6);
  const pw = doc.widthOfString(pill, { characterSpacing: 1.1 }) + 16;
  doc.roundedRect(R - 16 - pw, y + 39, pw, 15, 7.5).lineWidth(0.6).strokeColor(GOLD).stroke();
  t(pill, R - 16 - pw, y + 43.5, { w: pw, align: 'center', size: 6, color: GOLD, spacing: 1.1, font: 'B' });
  y += 68;

  // 2. invoice details strip
  const meta: [string, string][] = [
    ['Invoice no.', inv.number], ['Invoice date', day(inv.issuedAt)], ['Order no.', inv.orderNumber], ['Order date', day(inv.orderDate)],
    ['Place of supply', withCode(inv.placeOfSupply.state, inv.placeOfSupply.code)], ['Reverse charge', 'No'],
  ];
  const cw = W / meta.length;
  const metaH = 34;
  doc.rect(L, y, W, metaH).lineWidth(0.6).strokeColor(LINE).stroke();
  meta.forEach(([k, v], i) => {
    const x = L + i * cw;
    if (i) doc.moveTo(x, y).lineTo(x, y + metaH).lineWidth(0.6).strokeColor(LINE).stroke();
    label(k, x + 7, y + 7, cw - 12);
    t(v, x + 7, y + 18, { w: cw - 12, size: 7.8, font: i === 0 ? 'B' : 'R' });
  });
  y += metaH + 12;

  // 3. sold by / bill to / ship to
  const gap = 16;
  const colW = (W - 2 * gap) / 3;
  const s = inv.seller;
  const soldBy = [
    { text: sellerName.toUpperCase(), font: 'B' as const },
    ...(s.tradeName ? [{ text: `Legal name: ${s.legalName}` }] : []),
    { text: s.address },
    { text: `GSTIN: ${s.gstin}` },
    { text: `PAN: ${s.pan}` },
    { text: `State: ${withCode(s.state, s.stateCode)}` },
    ...([s.supportEmail, s.supportPhone].filter(Boolean).length ? [{ text: [s.supportEmail, s.supportPhone].filter(Boolean).join(' · '), color: SMOKE }] : []),
  ];
  const b = inv.buyer;
  const billTo = [
    { text: b.name, font: 'B' as const }, { text: addressLines(b.billing) }, { text: `State: ${withCode(b.billing.state)}` },
    { text: [b.phone, b.email].filter(Boolean).join(' · '), color: SMOKE },
  ];
  const shipTo = [
    { text: b.shipping.name || b.name, font: 'B' as const }, { text: addressLines(b.shipping) }, { text: `State: ${withCode(b.shipping.state)}` },
    { text: igst ? 'Inter-state supply: IGST' : 'Intra-state supply: CGST + SGST', color: SMOKE },
  ];
  const blockH = (rows: { text: string; font?: 'R' | 'B' }[]) => 12 + rows.reduce((a, r) => a + h(r.text, colW, 7.8, r.font ?? 'R') + 2, 0);
  const partiesH = Math.max(blockH(soldBy), blockH(billTo), blockH(shipTo));
  ([['Sold by', soldBy], ['Bill to', billTo], ['Ship to', shipTo]] as const).forEach(([k, rows], i) => {
    const x = L + i * (colW + gap);
    label(k, x, y);
    let yy = y + 12;
    for (const r of rows as readonly { text: string; font?: 'R' | 'B'; color?: string }[]) {
      t(r.text, x, yy, { w: colW, size: 7.8, font: r.font ?? 'R', color: r.color ?? INK });
      yy += h(r.text, colW, 7.8, r.font ?? 'R') + 2;
    }
  });
  y += partiesH + 10;
  hr(y);
  y += 12;

  // 4. line items
  type Col = { key: string; title: string; w: number; align: 'left' | 'right' };
  const fixed: Col[] = [
    { key: 'n', title: '#', w: 14, align: 'left' },
    { key: 'item', title: 'Item', w: 0, align: 'left' },
    { key: 'hsn', title: 'HSN', w: 32, align: 'left' },
    { key: 'qty', title: 'Qty', w: 32, align: 'right' },
    { key: 'rate', title: 'Rate', w: 46, align: 'right' },
    { key: 'disc', title: 'Discount', w: 42, align: 'right' },
    { key: 'taxable', title: 'Taxable value', w: 56, align: 'right' },
    { key: 'gst', title: 'GST', w: 24, align: 'right' },
    ...(igst ? [{ key: 'igst', title: 'IGST', w: 50, align: 'right' as const }] : [{ key: 'cgst', title: 'CGST', w: 44, align: 'right' as const }, { key: 'sgst', title: 'SGST', w: 44, align: 'right' as const }]),
    { key: 'amt', title: 'Amount', w: 50, align: 'right' },
  ];
  fixed[1].w = W - fixed.reduce((a, c) => a + c.w, 0);
  const xs: number[] = [];
  fixed.reduce((x, c) => { xs.push(x); return x + c.w; }, L);
  const PAD = 3;
  const headH = 6 + Math.max(...fixed.map((c) => doc.font('B').fontSize(5.8).heightOfString(c.title.toUpperCase(), { width: c.w - 2 * PAD, characterSpacing: 0.5, lineGap: 1 }))) + 5;
  const headRow = () => {
    doc.rect(L, y, W, headH).fill(CREAM);
    hr(y, L, R, INK, 0.8);
    fixed.forEach((c, i) => doc.font('B').fontSize(5.8).fillColor(INK).text(c.title.toUpperCase(), xs[i] + PAD, y + 6, { width: c.w - 2 * PAD, align: c.align, characterSpacing: 0.5, lineGap: 1 }));
    y += headH;
    hr(y, L, R, LINE);
  };
  headRow();
  const half = (r: number) => `${Number.isInteger(r / 2) ? r / 2 : (r / 2).toFixed(1)}%`;
  const row = (l: InvoiceLine, idx: number | null, charge: boolean) => {
    const itemW = fixed[1].w - 2 * PAD;
    const descH = h(l.description, itemW, 7.4, charge ? 'R' : 'B');
    const rowH = Math.max(descH + (l.sku ? 10 : 0), 18) + 8;
    if (y + rowH > BOTTOM - 40) { doc.addPage(); y = 36; headRow(); }
    const top = y + 5;
    const cell = (key: string, text: string, o: { font?: 'R' | 'B'; color?: string; sub?: string } = {}) => {
      const i = fixed.findIndex((c) => c.key === key);
      t(text, xs[i] + PAD, top, { w: fixed[i].w - 2 * PAD, align: fixed[i].align, size: 7.4, font: o.font ?? 'R', color: o.color ?? INK });
      if (o.sub) t(o.sub, xs[i] + PAD, top + 10, { w: fixed[i].w - 2 * PAD, align: fixed[i].align, size: 6, color: SMOKE });
    };
    if (idx !== null) cell('n', String(idx));
    t(l.description, xs[1] + PAD, top, { w: itemW, size: 7.4, font: charge ? 'R' : 'B', color: charge ? SMOKE : INK });
    if (l.sku) t(`SKU ${l.sku}`, xs[1] + PAD, top + descH + 1, { w: itemW, size: 6.2, color: SMOKE });
    cell('hsn', l.hsn || (charge ? '' : '—'));
    cell('qty', charge ? String(l.qty) : `${l.qty} PCS`);
    cell('rate', formatINR(l.unitPrice));
    cell('disc', l.discount ? `−${formatINR(l.discount)}` : '—');
    cell('taxable', formatINR(l.taxable));
    cell('gst', `${l.rate}%`);
    if (igst) cell('igst', formatINR(l.igst));
    else { cell('cgst', formatINR(l.cgst), { sub: half(l.rate) }); cell('sgst', formatINR(l.sgst), { sub: half(l.rate) }); }
    cell('amt', formatINR(l.total), { font: 'B' });
    y += rowH;
    hr(y);
  };
  inv.lines.forEach((l, i) => row(l, i + 1, false));
  inv.charges.forEach((c) => row(c, null, true));
  // totals row
  ensure(20);
  const pcs = inv.lines.reduce((a, l) => a + l.qty, 0);
  const tot = inv.totals;
  const tcell = (key: string, text: string) => { const i = fixed.findIndex((c) => c.key === key); t(text, xs[i] + PAD, y + 6, { w: fixed[i].w - 2 * PAD, align: fixed[i].align, size: 7.4, font: 'B' }); };
  t('Total', xs[1] + PAD, y + 6, { size: 7.4, font: 'B' });
  tcell('qty', `${pcs} PCS`);
  tcell('disc', tot.discount ? `−${formatINR(tot.discount)}` : '—');
  tcell('taxable', formatINR(tot.taxable));
  if (igst) tcell('igst', formatINR(tot.igst)); else { tcell('cgst', formatINR(tot.cgst)); tcell('sgst', formatINR(tot.sgst)); }
  tcell('amt', formatINR(tot.total));
  y += 20;
  hr(y, L, R, INK, 0.8);
  y += 14;

  // 5. HSN-wise summary (left) + totals box (right)
  const { groups, total: hs } = hsnSummary(inv);
  const boxW = 190;
  const sumW = W - boxW - 22;
  const sumCols = igst
    ? [{ t: 'HSN', w: 0.2, a: 'left' }, { t: 'Taxable value', w: 0.3, a: 'right' }, { t: 'IGST', w: 0.25, a: 'right' }, { t: 'Total tax', w: 0.25, a: 'right' }] as const
    : [{ t: 'HSN', w: 0.16, a: 'left' }, { t: 'Taxable value', w: 0.24, a: 'right' }, { t: 'CGST', w: 0.2, a: 'right' }, { t: 'SGST', w: 0.2, a: 'right' }, { t: 'Total tax', w: 0.2, a: 'right' }] as const;
  const sumRowsH = 12 + 15 + groups.length * 21 + 16 + 24;
  const totalsRows: [string, string, boolean?][] = [
    ['Items (incl. GST)', formatINR(tot.gross - inv.charges.reduce((a, c) => a + c.gross, 0))],
    ...(tot.discount ? [['Discount', `−${formatINR(tot.discount)}`] as [string, string]] : []),
    ...inv.charges.map((c) => [c.description, formatINR(c.total)] as [string, string]),
  ];
  const taxRows: [string, string][] = [
    ['Taxable value', formatINR(tot.taxable)],
    ...(igst ? [['IGST', formatINR(tot.igst)] as [string, string]] : [['CGST', formatINR(tot.cgst)] as [string, string], ['SGST', formatINR(tot.sgst)] as [string, string]]),
    ['Total GST', formatINR(tot.cgst + tot.sgst + tot.igst)],
  ];
  const boxH = 14 + totalsRows.length * 13 + 8 + taxRows.length * 13 + 10 + 24;
  ensure(Math.max(sumRowsH, boxH) + 6);
  const top5 = y;
  label('HSN-wise tax summary', L, y);
  y += 12;
  let sx = L;
  const sumXs = sumCols.map((c) => { const x = sx; sx += c.w * sumW; return x; });
  doc.rect(L, y, sumW, 15).fill(CREAM);
  hr(y, L, L + sumW);
  sumCols.forEach((c, i) => t(c.t.toUpperCase(), sumXs[i] + PAD, y + 4.8, { w: c.w * sumW - 2 * PAD, align: c.a, size: 5.8, font: 'B', spacing: 0.5 }));
  y += 15;
  hr(y, L, L + sumW);
  const sumCell = (i: number, text: string, yy: number, o: { font?: 'R' | 'B'; sub?: string } = {}) => {
    const c = sumCols[i];
    t(text, sumXs[i] + PAD, yy, { w: c.w * sumW - 2 * PAD, align: c.a, size: 7.2, font: o.font ?? 'R' });
    if (o.sub) t(o.sub, sumXs[i] + PAD, yy + 9.5, { w: c.w * sumW - 2 * PAD, align: c.a, size: 5.8, color: SMOKE });
  };
  for (const g of groups) {
    sumCell(0, g.hsn || '—', y + 5);
    sumCell(1, formatINR(g.taxable), y + 5);
    if (igst) { sumCell(2, formatINR(g.igst), y + 5, { sub: `${g.rate}%` }); sumCell(3, formatINR(g.igst), y + 5); }
    else { sumCell(2, formatINR(g.cgst), y + 5, { sub: half(g.rate) }); sumCell(3, formatINR(g.sgst), y + 5, { sub: half(g.rate) }); sumCell(4, formatINR(g.cgst + g.sgst), y + 5); }
    y += 21;
    hr(y, L, L + sumW);
  }
  sumCell(0, 'Total', y + 4, { font: 'B' });
  sumCell(1, formatINR(hs.taxable), y + 4, { font: 'B' });
  if (igst) { sumCell(2, formatINR(hs.igst), y + 4, { font: 'B' }); sumCell(3, formatINR(hs.igst), y + 4, { font: 'B' }); }
  else { sumCell(2, formatINR(hs.cgst), y + 4, { font: 'B' }); sumCell(3, formatINR(hs.sgst), y + 4, { font: 'B' }); sumCell(4, formatINR(hs.cgst + hs.sgst), y + 4, { font: 'B' }); }
  y += 16;
  hr(y, L, L + sumW, INK, 0.6);
  if (inv.charges.length) {
    t('Shipping and cash-on-delivery charges are part of the supply of the goods and are taxed with them.', L, y + 6, { w: sumW, size: 6.4, color: SMOKE });
  }
  const leftEnd = y + (inv.charges.length ? 22 : 8);
  // totals box
  const bx = R - boxW;
  let by = top5;
  doc.roundedRect(bx, by, boxW, boxH, 8).fill(CREAM);
  by += 12;
  const kv = (k: string, v: string, o: { color?: string; font?: 'R' | 'B'; size?: number } = {}) => {
    t(k, bx + 12, by, { w: boxW - 24, size: o.size ?? 7.6, color: o.color ?? INK, font: o.font ?? 'R' });
    t(v, bx + 12, by, { w: boxW - 24, align: 'right', size: o.size ?? 7.6, color: o.color ?? INK, font: o.font ?? 'R' });
  };
  for (const [k, v] of totalsRows) { kv(k, v); by += 13; }
  hr(by + 1, bx + 12, R - 12);
  by += 8;
  for (const [k, v] of taxRows) { kv(k, v, { color: SMOKE }); by += 13; }
  hr(by + 2, bx + 12, R - 12, INK, 0.6);
  by += 10;
  kv('Grand total', formatINR(tot.total), { font: 'B', size: 11 });
  y = Math.max(leftEnd, top5 + boxH) + 10;
  hr(y);
  y += 10;

  // 6. amount in words + payment
  ensure(44);
  const halfW = (W - gap) / 2;
  label('Amount in words', L, y);
  t(inv.amountInWords, L, y + 11, { w: halfW, size: 7.8, font: 'B' });
  label('Payment', L + halfW + gap, y);
  t(`${inv.payment.method === 'cod' ? 'Cash on Delivery' : 'Paid online (Razorpay)'} · ${PAYMENT_LABEL[inv.payment.status] ?? inv.payment.status}`, L + halfW + gap, y + 11, { w: halfW, size: 7.8 });
  if (inv.payment.reference) t(`Payment reference ${inv.payment.reference}`, L + halfW + gap, y + 22, { w: halfW, size: 7, color: SMOKE });
  y += Math.max(h(inv.amountInWords, halfW, 7.8, 'B') + 11, inv.payment.reference ? 32 : 22) + 8;
  hr(y);
  y += 10;

  // 7. declaration, terms + signatory
  ensure(96);
  const declW = W - 190;
  label('Declaration', L, y);
  const decl = 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.';
  t(decl, L, y + 11, { w: declW, size: 7.4, color: SMOKE });
  let dy = y + 11 + h(decl, declW, 7.4) + 6;
  for (const term of ['Prices include GST. Tax payable on reverse charge: No.', 'Supply to an unregistered buyer (B2C).', 'This is a computer-generated invoice. E. & O.E.']) {
    doc.circle(L + 2.5, dy + 3.6, 1.1).fill(SMOKE);
    t(term, L + 9, dy, { w: declW - 9, size: 6.9, color: SMOKE });
    dy += 11;
  }
  t(`For ${sellerName}`, R - 180, y, { w: 180, align: 'right', size: 7.8, font: 'B' });
  hr(y + 46, R - 150, R, INK, 0.6);
  t('Authorised signatory', R - 180, y + 52, { w: 180, align: 'right', size: 7.4, font: 'B' });
  if (s.signatory) t(s.signatory, R - 180, y + 63, { w: 180, align: 'right', size: 7.2, color: SMOKE });
  y = Math.max(dy, y + 74) + 6;

  // 8. thank-you strip
  ensure(22);
  doc.rect(L, y, W, 20).fill(CREAM);
  t('THANK YOU FOR SHOPPING WITH DATES', L, y + 6.5, { w: W, align: 'center', size: 6.6, color: SMOKE, spacing: 2, font: 'B' });

  doc.end();
  return done;
}
