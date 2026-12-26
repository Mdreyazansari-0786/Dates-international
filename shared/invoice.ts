// GST tax invoice for an order: the seller's business details (configured by the store owner in Admin → Settings →
// Invoice & business details), the invoice maths and the amount in words. Pure functions, shared by the server (which
// issues and stores the invoice on the order) and the browser (which only displays what the server stored).
//
// The order total never changes here: DATES prices are GST-inclusive, so the invoice only splits each amount the
// customer paid into taxable value and tax. Lines always add up exactly to order.pricing.total (all amounts in paise).
//
// Nothing statutory is invented: no seller details ship with the code. Until the owner enters and confirms them, no tax
// invoice is issued and the page shows an order summary with the missing details listed instead.

import type { Address, Order } from './types';

/** GST state codes (first two digits of a GSTIN), keyed by the state names used in the address form. */
export const GST_STATE_CODES: Record<string, string> = {
  'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', Punjab: '03', Chandigarh: '04', Uttarakhand: '05', Haryana: '06',
  Delhi: '07', Rajasthan: '08', 'Uttar Pradesh': '09', Bihar: '10', Sikkim: '11', 'Arunachal Pradesh': '12', Nagaland: '13',
  Manipur: '14', Mizoram: '15', Tripura: '16', Meghalaya: '17', Assam: '18', 'West Bengal': '19', Jharkhand: '20',
  Odisha: '21', Chhattisgarh: '22', 'Madhya Pradesh': '23', Gujarat: '24', 'Dadra and Nagar Haveli and Daman and Diu': '26',
  Maharashtra: '27', Karnataka: '29', Goa: '30', Lakshadweep: '31', Kerala: '32', 'Tamil Nadu': '33', Puducherry: '34',
  'Andaman and Nicobar Islands': '35', Telangana: '36', 'Andhra Pradesh': '37', Ladakh: '38',
};

export const stateCodeFor = (state: string | null | undefined): string | null => {
  if (!state) return null;
  const k = state.trim().toLowerCase().replace(/\s*&\s*/g, ' and ').replace(/\s+/g, ' ');
  const hit = Object.entries(GST_STATE_CODES).find(([name]) => name.toLowerCase() === k);
  return hit ? hit[1] : null;
};

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** GSTIN check digit (the 15th character), from the first 14 characters. */
export function gstinCheckDigit(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36];
}

/** Format and check digit. Catches typing mistakes; it cannot tell whether the GSTIN is registered to this business. */
export const gstinValid = (g: string) => GSTIN_RE.test(g) && gstinCheckDigit(g.slice(0, 14)) === g[14];

export interface InvoiceSettings {
  /** Legal name exactly as on the GST registration certificate (for a proprietorship: the proprietor's name). */
  legalName: string;
  /** Trade name / brand on the certificate, e.g. the shop name. Optional. */
  tradeName: string;
  /** Registered (principal place of business) address, as on the certificate. */
  address: string;
  state: string;
  stateCode: string;
  pan: string;
  gstin: string;
  supportEmail: string;
  supportPhone: string;
  /** Printed under "Authorised signatory", e.g. "Proprietor". Optional. */
  signatory: string;
  /** 1–4 letters or digits; invoice numbers look like PREFIX/26-27/00001 (16 characters at most, as GST requires). */
  invoicePrefix: string;
  /** GST on apparel by value per piece before tax. Defaults: 5 % up to ₹2,500, 18 % above (rates from 22 Sep 2025). */
  gst: { lowRate: number; highRate: number; threshold: number };
  /** HSN code printed when a product's category has none of its own. Empty: not printed. */
  defaultHsn: string;
  /** HSN code per category id. */
  hsnByCategory: Record<string, string>;
  /** The owner has checked these details against the GST certificate. No tax invoice is issued until this is true. */
  confirmed: boolean;
  updatedAt?: number;
  updatedBy?: string | null;
}

export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  legalName: '', tradeName: '', address: '', state: '', stateCode: '', pan: '', gstin: '',
  supportEmail: '', supportPhone: '', signatory: '', invoicePrefix: 'DI',
  gst: { lowRate: 5, highRate: 18, threshold: 250000 },
  defaultHsn: '', hsnByCategory: {}, confirmed: false,
};

/** What is still missing before a tax invoice can be issued (empty list = ready). */
export function invoiceSettingsMissing(settings: InvoiceSettings | null | undefined): string[] {
  const s = settings ?? DEFAULT_INVOICE_SETTINGS;
  const m: string[] = [];
  if (!s.legalName.trim()) m.push('Legal name');
  if (!s.address.trim()) m.push('Registered address');
  if (!s.state || !s.stateCode) m.push('State and state code');
  if (!PAN_RE.test(s.pan)) m.push('PAN');
  if (!gstinValid(s.gstin)) m.push('GSTIN');
  if (s.gstin && s.pan && s.gstin.slice(2, 12) !== s.pan) m.push('GSTIN does not contain the PAN');
  if (s.gstin && s.stateCode && s.gstin.slice(0, 2) !== s.stateCode) m.push('GSTIN state code does not match the state');
  if (!s.confirmed) m.push('Confirmation that the details match the GST certificate');
  return m;
}

// ---------------------------------------------------------------- pasting the business details
// Admin → Settings → Invoice & business details has a "Paste details" box, so the owner can fill the form in one go
// from a "Label: value" list or from text copied out of the GST registration certificate (Form GST REG-06). Nothing
// is saved by this: the owner checks the filled form, ticks the confirmation and saves it as usual.

const STATE_BY_CODE: Record<string, string> = Object.fromEntries(Object.entries(GST_STATE_CODES).map(([s, c]) => [c, s]));
/** The state a valid GSTIN is registered in (its first two digits), or ''. */
export const stateForGstin = (g: string) => (gstinValid(g) ? STATE_BY_CODE[g.slice(0, 2)] ?? '' : '');

export type PastedBusinessDetails = Partial<Pick<InvoiceSettings,
  'legalName' | 'tradeName' | 'address' | 'state' | 'pan' | 'gstin' | 'signatory' | 'supportEmail' | 'supportPhone' | 'invoicePrefix'>>;
type PasteField = keyof PastedBusinessDetails;

const OPT_NOTE = String.raw`(?:\s*\([^)]*\))?`; // "(optional)", "(as on the GST certificate)"
const PASTE_LABELS: [PasteField, RegExp][] = ([
  ['legalName', String.raw`legal\s+name`],
  ['tradeName', String.raw`trade\s+name(?:\s*,?\s*if\s+any)?`],
  ['address', String.raw`(?:registered\s+address|address\s+of\s+(?:the\s+)?principal\s+place\s+of(?:\s+business)?|principal\s+place\s+of\s+business|business\s+address|address)`],
  ['state', String.raw`state(?!\s+code)`],
  ['pan', String.raw`pan(?:\s+(?:no\.?|number))?`],
  ['gstin', String.raw`(?:gstin(?:\s+(?:no\.?|number))?|gst\s*(?:no\.?|number)|registration\s+number)`],
  ['signatory', String.raw`(?:authori[sz]ed\s+)?signatory`],
  ['supportEmail', String.raw`(?:contact\s+)?e-?mail(?:\s+(?:id|address))?(?:\s+on\s+invoices)?`],
  ['supportPhone', String.raw`(?:contact\s+)?(?:phone|mobile|mob\.?|telephone|tel\.?)(?:\s+(?:no\.?|number))?(?:\s+on\s+invoices)?`],
  ['invoicePrefix', String.raw`invoice\s+(?:number\s+)?prefix`],
] as [PasteField, string][]).map(([f, re]) => [f, new RegExp(`^${re}${OPT_NOTE}(?=\\s|:|-|–|=|$)`, 'i')]);
/** Certificate lines that end an address running over several lines. */
const PASTE_STOP = /^(?:constitution|date\s+of|type\s+of|annexure|details\s+of|particulars|signature|designation|jurisdictional|note\b|total\s+number)/i;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const GSTIN_ANYWHERE = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;

/**
 * Reads the seller's details out of pasted text. Returns only what it found; PAN and state are worked out from a
 * valid GSTIN when the text does not give them.
 */
export function parseBusinessDetails(text: string): PastedBusinessDetails {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/\u00a0/g, ' ').trim().replace(/^\d{1,2}\s*[.)]\s*/, ''));
  const labelOf = (l: string) => {
    for (const [f, re] of PASTE_LABELS) { const m = re.exec(l); if (m) return { f, label: m[0] }; }
    return null;
  };
  const clean = (v: string) => v.replace(/^\s*[:\-–=]\s*/, '').replace(/\s{2,}/g, ' ').trim();
  const out: PastedBusinessDetails = {};
  for (let i = 0; i < lines.length; i += 1) {
    const hit = labelOf(lines[i]);
    if (!hit || out[hit.f] !== undefined) continue;
    let value = clean(lines[i].slice(hit.label.length));
    if (hit.f === 'address') {
      // the certificate wraps its label ("Address of Principal Place of" / "Business") and the address itself
      const wrappedLabel = /of$/i.test(hit.label);
      for (let j = i + 1; j < lines.length; j += 1) {
        let next = lines[j];
        if (wrappedLabel && j === i + 1) next = next.replace(/^business\b\s*/i, '');
        if (!next) { if (value) break; continue; }
        if (labelOf(next) || PASTE_STOP.test(next) || /^\d{1,2}\s*[.)]\s/.test(lines[j])) break;
        value = value ? `${value}${/,$/.test(value) ? '\n' : ' '}${clean(next)}` : clean(next);
      }
    } else if (!value) {
      const next = lines.slice(i + 1).find((l) => l);
      if (next && !labelOf(next) && !PASTE_STOP.test(next)) value = clean(next);
    }
    if (!value) continue;
    if (hit.f === 'gstin') { const g = value.toUpperCase().replace(/\s/g, ''); if (gstinValid(g)) out.gstin = g; continue; }
    if (hit.f === 'pan') { const p = value.toUpperCase().replace(/\s/g, ''); if (PAN_RE.test(p)) out.pan = p; continue; }
    if (hit.f === 'state') {
      const name = Object.keys(GST_STATE_CODES).sort((a, b) => b.length - a.length).find((s) => value.toLowerCase().includes(s.toLowerCase()));
      if (name) out.state = name;
      continue;
    }
    if (hit.f === 'supportEmail') { const m = EMAIL_RE.exec(value); if (m) out.supportEmail = m[0]; continue; }
    if (hit.f === 'supportPhone') { if (value.replace(/\D/g, '').length >= 10) out.supportPhone = value; continue; }
    if (hit.f === 'invoicePrefix') { const p = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); if (p) out.invoicePrefix = p; continue; }
    out[hit.f] = value;
  }
  if (!out.gstin) out.gstin = (text.toUpperCase().match(GSTIN_ANYWHERE) ?? []).find(gstinValid);
  if (!out.gstin) delete out.gstin;
  if (out.gstin) {
    if (!out.pan) out.pan = out.gstin.slice(2, 12);
    if (!out.state) out.state = stateForGstin(out.gstin);
  }
  if (!out.supportEmail) { const m = EMAIL_RE.exec(text); if (m) out.supportEmail = m[0]; }
  return out;
}

// ---------------------------------------------------------------- suggested HSN codes
// Suggestions only: Admin → Settings → Invoice & business details offers to fill them in, and the owner saves them
// (they can change any of them). 4-digit headings, which GST requires on invoices for a turnover up to ₹5 crore.
// Garments that cannot be told apart as men's or women's (unisex kids' wear) go under the women's or girls' heading
// (Note 9 to Chapters 61 and 62 of the customs tariff). Leather garments belong under 4203 and blazers under 6203 /
// 6204; put those in their own category if the store sells them. The owner should confirm the codes with their CA.

/** HSN headings used by the suggestions, with what each covers. */
export const HSN_HEADINGS: Record<string, string> = {
  '6109': 'T-shirts, knitted',
  '6110': 'Hoodies, sweatshirts, sweaters and cardigans, knitted',
  '6201': "Men's or boys' coats, jackets and windcheaters",
  '6202': "Women's or girls' coats, jackets and windcheaters",
  '6203': "Men's or boys' trousers and jeans",
  '6204': "Women's or girls' trousers, jeans and co-ord sets",
  '6205': "Men's or boys' shirts",
  '6206': "Women's or girls' shirts and blouses",
  '6505': 'Caps and hats',
};

type ByGender = { men: string; women: string; kids: string };
const same = (code: string): ByGender => ({ men: code, women: code, kids: code });
const outer: ByGender = { men: '6201', women: '6202', kids: '6202' };
const bottoms: ByGender = { men: '6203', women: '6204', kids: '6204' };
const SUGGESTED_BY_TYPE: Record<string, ByGender> = {
  jackets: outer, coats: outer, windcheaters: outer, parkas: outer, puffers: outer,
  hoodies: same('6110'), sweatshirts: same('6110'), knitwear: same('6110'), sweaters: same('6110'), cardigans: same('6110'),
  't-shirts': same('6109'), shirts: { men: '6205', women: '6206', kids: '6206' },
  jeans: bottoms, pants: bottoms, trousers: bottoms, capri: bottoms, 'cord-sets': bottoms,
  caps: same('6505'),
};

/** Suggested HSN heading for a category id such as "men-jackets" (gender-type), or null when there is none. */
export function suggestedHsn(categoryId: string): { code: string; covers: string } | null {
  const m = /^(men|women|kids)-(.+)$/.exec(categoryId);
  const byGender = m ? SUGGESTED_BY_TYPE[m[2]] : undefined;
  if (!m || !byGender) return null;
  const code = byGender[m[1] as keyof ByGender];
  return { code, covers: HSN_HEADINGS[code] };
}

export interface InvoiceLine {
  description: string;
  sku: string;
  hsn: string;
  qty: number;
  /** Price per piece the customer saw (GST inclusive), before the coupon. */
  unitPrice: number;
  /** qty × unitPrice */
  gross: number;
  /** Coupon discount on this line. */
  discount: number;
  /** gross − discount − tax */
  taxable: number;
  /** GST % */
  rate: number;
  cgst: number;
  sgst: number;
  igst: number;
  /** gross − discount (what the customer paid for this line, tax included) */
  total: number;
}

export interface Invoice {
  number: string;
  issuedAt: number;
  financialYear: string;
  orderNumber: string;
  orderDate: number;
  seller: Pick<InvoiceSettings, 'legalName' | 'tradeName' | 'address' | 'state' | 'stateCode' | 'pan' | 'gstin' | 'supportEmail' | 'supportPhone' | 'signatory'>;
  buyer: { name: string; phone: string; email: string; billing: Address; shipping: Address };
  placeOfSupply: { state: string; code: string };
  interState: boolean;
  lines: InvoiceLine[];
  /** Shipping and the cash-on-delivery fee, taxed with the goods they are part of (composite supply). */
  charges: InvoiceLine[];
  totals: { gross: number; discount: number; taxable: number; cgst: number; sgst: number; igst: number; total: number };
  amountInWords: string;
  payment: { method: Order['paymentMethod']; status: Order['paymentStatus']; reference: string | null };
}

/** HSN-wise tax summary: lines grouped by HSN and rate; shipping / COD charges count with the goods taxed at their rate. */
export function hsnSummary(inv: Pick<Invoice, 'lines' | 'charges'>) {
  const groups: { hsn: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number }[] = [];
  const add = (hsn: string, l: InvoiceLine) => {
    let g = groups.find((x) => x.hsn === hsn && x.rate === l.rate);
    if (!g) groups.push((g = { hsn, rate: l.rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 }));
    g.taxable += l.taxable; g.cgst += l.cgst; g.sgst += l.sgst; g.igst += l.igst;
  };
  inv.lines.forEach((l) => add(l.hsn, l));
  inv.charges.forEach((c) => add(inv.lines.find((l) => l.rate === c.rate)?.hsn ?? '', c));
  const total = groups.reduce((a, g) => ({ taxable: a.taxable + g.taxable, cgst: a.cgst + g.cgst, sgst: a.sgst + g.sgst, igst: a.igst + g.igst }), { taxable: 0, cgst: 0, sgst: 0, igst: 0 });
  return { groups, total };
}

/** Indian financial year (April–March) of a date, as "26-27". */
export function financialYear(ms: number): string {
  const d = new Date(ms + 5.5 * 3600 * 1000); // IST
  const y = d.getUTCFullYear();
  const start = d.getUTCMonth() >= 3 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export const formatInvoiceNumber = (prefix: string, fy: string, seq: number) => `${prefix}/${fy}/${String(seq).padStart(5, '0')}`;

/** Splits `amount` across `weights` in proportion, in whole paise, so the parts add up exactly (largest remainder). */
export function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((s, w) => s + w, 0);
  if (amount <= 0 || total <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (amount * w) / total);
  const out = raw.map(Math.floor);
  let left = amount - out.reduce((s, v) => s + v, 0);
  raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i] += 1; left -= 1; } });
  return out;
}

/** GST rate for a garment from its GST-inclusive price per piece (after discount): low rate if its value before tax
 *  at the low rate is within the threshold, otherwise the high rate. */
export function apparelRate(inclusivePerPiece: number, gst: InvoiceSettings['gst']): number {
  return inclusivePerPiece * 100 / (100 + gst.lowRate) <= gst.threshold ? gst.lowRate : gst.highRate;
}

function taxLine(base: Omit<InvoiceLine, 'taxable' | 'cgst' | 'sgst' | 'igst' | 'total'>, interState: boolean): InvoiceLine {
  const total = base.gross - base.discount;
  const taxable = Math.round((total * 100) / (100 + base.rate));
  const tax = total - taxable;
  const cgst = interState ? 0 : Math.round(tax / 2);
  return { ...base, taxable, total, cgst, sgst: interState ? 0 : tax - cgst, igst: interState ? tax : 0 };
}

/**
 * Builds the invoice for an order. `eligible` marks the lines the coupon applied to (from the coupon's category and
 * product scope); the discount is shared across those lines in proportion to their value.
 */
export function buildInvoice(order: Order, s: InvoiceSettings, opts: { number: string; issuedAt: number; eligible?: boolean[] }): Invoice {
  const posState = order.shippingAddress.state;
  const posCode = stateCodeFor(posState) ?? '';
  const interState = posCode !== s.stateCode;
  const eligible = opts.eligible ?? order.items.map(() => true);
  const weights = order.items.map((it, i) => (eligible[i] ? it.lineTotal : 0));
  const share = allocate(order.pricing.discount, weights.some((w) => w > 0) ? weights : order.items.map((it) => it.lineTotal));

  const lines = order.items.map((it, i) => {
    const perPiece = (it.lineTotal - share[i]) / it.qty;
    return taxLine({
      description: `${it.name} (${it.colour}, ${it.size})`, sku: it.sku,
      hsn: s.hsnByCategory[it.categoryId] || s.defaultHsn || '',
      qty: it.qty, unitPrice: it.unitPrice, gross: it.lineTotal, discount: share[i], rate: apparelRate(perPiece, s.gst),
    }, interState);
  });
  // Shipping and COD fees are part of the supply of the goods (composite supply): taxed at the principal supply's rate,
  // taken here as the highest rate among the garments.
  const principal = lines.reduce((r, l) => Math.max(r, l.rate), 0);
  const charges: InvoiceLine[] = [];
  const charge = (description: string, amount: number) => {
    if (amount > 0) charges.push(taxLine({ description, sku: '', hsn: '', qty: 1, unitPrice: amount, gross: amount, discount: 0, rate: principal }, interState));
  };
  charge(order.shippingMethod === 'express' ? 'Express shipping' : 'Shipping', order.pricing.shipping);
  charge('Cash on delivery fee', order.pricing.codFee);

  const all = [...lines, ...charges];
  const sum = (k: keyof Pick<InvoiceLine, 'gross' | 'discount' | 'taxable' | 'cgst' | 'sgst' | 'igst' | 'total'>) => all.reduce((t, l) => t + l[k], 0);
  const totals = { gross: sum('gross'), discount: sum('discount'), taxable: sum('taxable'), cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'), total: sum('total') };
  if (totals.total !== order.pricing.total) throw new Error(`Invoice total ${totals.total} does not match the order total ${order.pricing.total}.`);

  return {
    number: opts.number,
    issuedAt: opts.issuedAt,
    financialYear: financialYear(opts.issuedAt),
    orderNumber: order.orderNumber,
    orderDate: order.createdAt,
    seller: {
      legalName: s.legalName, tradeName: s.tradeName, address: s.address, state: s.state, stateCode: s.stateCode,
      pan: s.pan, gstin: s.gstin, supportEmail: s.supportEmail, supportPhone: s.supportPhone, signatory: s.signatory,
    },
    buyer: { name: order.shippingAddress.name, phone: order.phone, email: order.email, billing: order.shippingAddress, shipping: order.shippingAddress },
    placeOfSupply: { state: posState, code: posCode },
    interState,
    lines,
    charges,
    totals,
    amountInWords: amountInWords(totals.total),
    payment: { method: order.paymentMethod, status: order.paymentStatus, reference: order.razorpayPaymentId ?? null },
  };
}

// ---------------------------------------------------------------- amount in words (Indian numbering)
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const three = (n: number) => {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? two(r) : ''].filter(Boolean).join(' ');
};
function words(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor((n % 1e7) / 1e5);
  const thousand = Math.floor((n % 1e5) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${words(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (rest) parts.push(three(rest));
  return parts.join(' ');
}

/** "Rupees One Thousand Two Hundred Fifty and Fifty Paise Only" */
export function amountInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  return `Rupees ${words(rupees)}${p ? ` and ${two(p)} Paise` : ''} Only`;
}
