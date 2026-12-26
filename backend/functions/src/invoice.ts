// GST tax invoices.
//
// - The seller's business and tax details live in adminConfig/invoice. Admins can read them (Firestore rules); only
//   the store owner can change them, through adminSaveInvoiceSettings. Customers never read this document: they
//   only see the copy printed on their own invoice.
// - issueInvoice gives an order its invoice the first time the customer (or an admin) opens it: a number from an
//   unbroken series per financial year (counters/invoice-<FY>, e.g. DI/26-27/00001), with the seller details and every
//   line's tax worked out, all stored on the order. Issuing is idempotent: an issued invoice never changes, and
//   later edits to the settings only apply to new invoices.
// - The customer gets the invoice by email as a PDF when the order ships (deliverInvoice, called from onOrderWritten
//   and, on the Spark local backend, from devTools?job=notify). Admins can email it again from the order page, and
//   anyone who can open the invoice can download the same PDF (invoicePdf).
// - Until the details are complete and confirmed, no number is used: the caller gets status "pending" and the page
//   shows an order summary with the missing details marked "Pending".
// - Order totals are never recalculated: the invoice splits what the customer paid (prices include GST) into taxable
//   value and tax, and buildInvoice refuses to produce lines that do not add up to the order total.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { REGION, EMAIL_SECRETS, SITE_URL, cfg, db, parse, requireAdmin, requireAuth, rateLimit, logger } from './lib/core';
import { ordersCol } from './lib/orders';
import { esc, layout, sendMessage } from './lib/email';
import { invoicePdfName, renderInvoicePdf } from './lib/invoicePdf';
import {
  DEFAULT_INVOICE_SETTINGS, GST_STATE_CODES, PAN_RE, buildInvoice, financialYear, formatINR, formatInvoiceNumber, gstinValid,
  invoiceSettingsMissing, type Coupon, type Invoice, type InvoiceSettings, type Order, type OrderStatus,
} from '../../../shared';

const settingsRef = () => db.doc('adminConfig/invoice');

/** Orders that never became a sale get no tax invoice. (An invoice already issued stays, whatever happens later.) */
const NO_INVOICE: OrderStatus[] = ['placed', 'payment_failed', 'cancelled', 'rto'];

async function readSettings(tx?: FirebaseFirestore.Transaction): Promise<InvoiceSettings | null> {
  const s = tx ? await tx.get(settingsRef()) : await settingsRef().get();
  if (!s.exists) return null;
  const d = s.data() as Partial<InvoiceSettings>;
  return { ...DEFAULT_INVOICE_SETTINGS, ...d, gst: { ...DEFAULT_INVOICE_SETTINGS.gst, ...(d.gst ?? {}) }, hsnByCategory: d.hsnByCategory ?? {} };
}

async function isAdminCaller(req: Parameters<typeof requireAuth>[0]) {
  if (req.auth?.token.admin !== true) return false;
  return (await db.collection('adminUsers').doc(req.auth.uid).get()).exists;
}

const text = (max: number) => z.string().trim().max(max);
const hsn = z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})?$/, 'HSN codes are 4, 6 or 8 digits.');

const SettingsInput = z.object({
  legalName: text(120),
  tradeName: text(120),
  address: text(400),
  state: z.string().trim().refine((v) => v === '' || v in GST_STATE_CODES, 'Choose a state from the list.'),
  pan: z.string().trim().toUpperCase().refine((v) => v === '' || PAN_RE.test(v), 'PAN is 10 characters: 5 letters, 4 digits, 1 letter.'),
  gstin: z.string().trim().toUpperCase().refine((v) => v === '' || gstinValid(v), 'This GSTIN is not valid (check each character).'),
  supportEmail: z.union([z.literal(''), z.string().trim().email().max(120)]),
  supportPhone: text(20),
  signatory: text(80),
  invoicePrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,4}$/, 'Use 1 to 4 letters or digits.'),
  gst: z.object({
    lowRate: z.number().min(0).max(28),
    highRate: z.number().min(0).max(40),
    threshold: z.number().int().min(0).max(100_000_00),
  }),
  defaultHsn: hsn,
  hsnByCategory: z.record(z.string().max(64), hsn).refine((r) => Object.keys(r).length <= 100, 'Too many categories.'),
  confirmed: z.boolean(),
});

/** Admin: read the invoice settings (also readable directly by admins through the rules). */
export const adminGetInvoiceSettings = onCall({ region: REGION }, async (req) => {
  await requireAdmin(req);
  const s = await readSettings();
  return { settings: s ?? DEFAULT_INVOICE_SETTINGS, missing: invoiceSettingsMissing(s) };
});

/** Store owner: save the seller's business and tax details printed on invoices. */
export const adminSaveInvoiceSettings = onCall({ region: REGION }, async (req) => {
  const a = await requireAdmin(req);
  if (a.token.owner !== true) throw new HttpsError('permission-denied', 'Only the store owner can change the business and tax details.');
  const input = parse(SettingsInput, req.data);
  const stateCode = input.state ? GST_STATE_CODES[input.state] : '';
  const next: InvoiceSettings = { ...input, stateCode, updatedAt: Date.now(), updatedBy: a.token.email ?? a.uid };
  const problems = invoiceSettingsMissing({ ...next, confirmed: true });
  // The confirmation only counts when everything it confirms is there and consistent.
  if (next.confirmed && problems.length) throw new HttpsError('failed-precondition', `Before confirming, fix: ${problems.join(', ')}.`);
  await settingsRef().set(next);
  logger.info('invoice settings saved', { by: next.updatedBy, confirmed: next.confirmed });
  return { ok: true, missing: invoiceSettingsMissing(next) };
});

type IssueResult = { status: 'issued'; invoice: Invoice } | { status: 'pending'; missing: string[]; preview: Invoice | null };

/**
 * The order's invoice, issuing it now if it has none and the business details are complete and confirmed.
 * `admin` adds what is missing and a draft preview to a pending result. Callers check NO_INVOICE first.
 */
async function ensureInvoice(o: Order, admin: boolean): Promise<IssueResult> {
  if (o.invoice) return { status: 'issued', invoice: o.invoice };
  const ref = ordersCol().doc(o.id);

  // which lines the coupon applied to (its category / product scope), to share the discount across those lines only
  let eligible: boolean[] | undefined;
  if (o.coupon?.code && o.pricing.discount > 0) {
    const c = await db.collection('coupons').doc(o.coupon.code.toUpperCase()).get();
    if (c.exists) {
      const cp = c.data() as Coupon;
      eligible = o.items.map((it) => (!cp.categoryIds?.length || cp.categoryIds.includes(it.categoryId)) && (!cp.productIds?.length || cp.productIds.includes(it.productId)));
    }
  }

  let fresh = false;
  const result = await db.runTransaction(async (tx): Promise<IssueResult> => {
    fresh = false;
    const snap = await tx.get(ref);
    const order = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } as Order;
    if (order.invoice) return { status: 'issued', invoice: order.invoice };
    const settings = await readSettings(tx);
    const missing = invoiceSettingsMissing(settings);
    if (missing.length) {
      let preview: Invoice | null = null;
      if (admin) {
        try { preview = buildInvoice(order, settings ?? DEFAULT_INVOICE_SETTINGS, { number: '', issuedAt: Date.now(), eligible }); } catch { preview = null; }
      }
      return { status: 'pending', missing: admin ? missing : [], preview };
    }
    const now = Date.now();
    const fy = financialYear(now);
    const cRef = db.doc(`counters/invoice-${fy}`);
    const c = await tx.get(cRef);
    const seq = ((c.exists ? (c.data()!.next as number) : 0) || 0) + 1;
    const invoice = buildInvoice(order, settings!, { number: formatInvoiceNumber(settings!.invoicePrefix, fy, seq), issuedAt: now, eligible });
    tx.set(cRef, { next: seq, updatedAt: now });
    tx.update(ref, { invoice });
    fresh = true;
    return { status: 'issued', invoice };
  });
  if (fresh && result.status === 'issued') logger.info('invoice issued', { orderId: o.id, number: result.invoice.number });
  return result;
}

async function readOrderFor(req: Parameters<typeof requireAuth>[0], orderId: string) {
  const auth = requireAuth(req);
  const admin = await isAdminCaller(req);
  const snap = await ordersCol().doc(orderId).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Order not found.');
  const o = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } as Order;
  if (!admin && o.userId !== auth.uid) throw new HttpsError('not-found', 'Order not found.');
  return { o, admin };
}

/**
 * Customer (own order) or admin: the order's tax invoice. Issues it on first call once the business details are
 * complete and confirmed. Returns { status: 'issued', invoice } or { status: 'pending', missing, preview }; `missing`
 * and `preview` (a draft built from the details entered so far, no number used) are for admins only.
 */
export const issueInvoice = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`invoice_${auth.uid}`, 30, 60);
  const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.data);
  const { o, admin } = await readOrderFor(req, orderId);
  if (o.invoice) return { status: 'issued' as const, invoice: o.invoice };
  if (NO_INVOICE.includes(o.status)) throw new HttpsError('failed-precondition', 'An invoice is available once the order is confirmed.');
  return ensureInvoice(o, admin);
});

/** Customer (own order) or admin: the issued invoice as an A4 PDF, the same file the invoice email carries. */
export const invoicePdf = onCall({ region: REGION, memory: '512MiB' }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`invoice_pdf_${auth.uid}`, 20, 60);
  const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.data);
  const { o } = await readOrderFor(req, orderId);
  if (!o.invoice) throw new HttpsError('failed-precondition', 'The invoice has not been issued yet.');
  const pdf = await renderInvoicePdf(o.invoice);
  return { filename: invoicePdfName(o.invoice), pdf: pdf.toString('base64') };
});

/** Orders that have left the warehouse: the point at which the customer is emailed their invoice. */
export const INVOICE_EMAIL_STATUSES: OrderStatus[] = ['shipped', 'out_for_delivery', 'delivered'];

export type InvoiceDelivery = { status: 'sent' | 'failed' | 'skipped' | 'pending' | 'already'; to?: string; number?: string; error?: string };

function invoiceEmailHtml(o: Order, inv: Invoice) {
  const site = cfg(SITE_URL);
  const first = (inv.buyer.name || '').trim().split(/\s+/)[0];
  const date = new Date(inv.issuedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  return layout('Your tax invoice', `<p style="font-size:14px;line-height:1.6">${first ? `Hi ${esc(first)}, thank` : 'Thank'} you for shopping with DATES. Your tax invoice <b>${esc(inv.number)}</b> for order <b>${esc(o.orderNumber)}</b> is attached to this email as a PDF.</p>
    <p style="font-size:13px;color:#777">Invoice date ${date} · Total ${formatINR(inv.totals.total)} (GST included)</p>
    <p style="margin-top:24px"><a href="${site}/account/orders/${o.id}/invoice" style="background:#0b0b0b;color:#fff;padding:12px 22px;text-decoration:none;font-size:13px;letter-spacing:1px">VIEW INVOICE ONLINE</a></p>
    <p style="font-size:12px;color:#777;margin-top:20px">Keep this invoice for returns, exchanges and warranty claims.</p>`);
}

/**
 * Emails the customer their tax invoice as a PDF, issuing it first if needed. `auto` (the order shipped): at most
 * once per order, whatever happens later. Not auto (an admin pressed "Email invoice"): always sends again.
 * Returns 'pending' without sending when the business details are not complete yet.
 */
export async function deliverInvoice(orderId: string, opts: { auto: boolean }): Promise<InvoiceDelivery> {
  const snap = await ordersCol().doc(orderId).get();
  if (!snap.exists) return { status: 'skipped', error: 'Order not found' };
  const o = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } as Order;
  if (!o.invoice && NO_INVOICE.includes(o.status)) return { status: 'skipped', error: 'An invoice is available once the order is confirmed.' };
  const firstKey = `invoice_${o.id}`;
  const earlier = await db.collection('notifications').doc(firstKey).get();
  if (opts.auto && earlier.exists) return { status: 'already' };
  const issued = await ensureInvoice(o, false);
  if (issued.status !== 'issued') {
    if (opts.auto) logger.warn('invoice not emailed: the business details in Invoice settings are not complete', { orderId });
    return { status: 'pending' };
  }
  const inv = issued.invoice;
  const pdf = await renderInvoicePdf(inv);
  const r = await sendMessage({
    to: o.email, userId: o.userId, orderId: o.id, template: 'invoice',
    dedupeKey: earlier.exists ? `${firstKey}_${Date.now()}` : firstKey,
    subject: `Tax invoice ${inv.number} · Order ${o.orderNumber}`,
    html: invoiceEmailHtml(o, inv),
    attachments: [{ filename: invoicePdfName(inv), content: pdf, contentType: 'application/pdf' }],
  });
  const status = r.status === 'skipped' && r.error === 'duplicate' ? 'already' : r.status;
  return { status, to: o.email, number: inv.number, ...(r.error ? { error: r.error } : {}) };
}

/** Admin: email the customer their tax invoice (PDF attached) now, again if it was sent before. */
export const adminSendInvoice = onCall({ region: REGION, secrets: EMAIL_SECRETS, memory: '512MiB' }, async (req) => {
  const a = await requireAdmin(req);
  await rateLimit(`invoice_send_${a.uid}`, 30, 3600);
  const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.data);
  const snap = await ordersCol().doc(orderId).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Order not found.');
  const o = snap.data() as Order;
  if (!o.invoice && NO_INVOICE.includes(o.status)) throw new HttpsError('failed-precondition', 'An invoice is available once the order is confirmed.');
  const r = await deliverInvoice(orderId, { auto: false });
  if (r.status === 'pending') throw new HttpsError('failed-precondition', 'The invoice cannot be issued yet: finish and confirm the business details in Invoice settings first.');
  logger.info('invoice email requested', { orderId, by: a.uid, status: r.status });
  return r;
});
