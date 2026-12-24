// GST tax invoices.
//
// - The seller's business and tax details live in adminConfig/invoice. Admins can read them (Firestore rules); only
//   the store owner can change them, through adminSaveInvoiceSettings. Customers never read this document: they
//   only see the copy printed on their own invoice.
// - issueInvoice gives an order its invoice the first time the customer (or an admin) opens it: a number from an
//   unbroken series per financial year (counters/invoice-<FY>, e.g. DI/26-27/00001), with the seller details and every
//   line's tax worked out, all stored on the order. Issuing is idempotent: an issued invoice never changes, and
//   later edits to the settings only apply to new invoices.
// - Until the details are complete and confirmed, no number is used: the caller gets status "pending" and the page
//   shows an order summary with the missing details marked "Pending".
// - Order totals are never recalculated: the invoice splits what the customer paid (prices include GST) into taxable
//   value and tax, and buildInvoice refuses to produce lines that do not add up to the order total.

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { REGION, db, parse, requireAdmin, requireAuth, rateLimit, logger } from './lib/core';
import { ordersCol } from './lib/orders';
import {
  DEFAULT_INVOICE_SETTINGS, GST_STATE_CODES, PAN_RE, buildInvoice, financialYear, formatInvoiceNumber, gstinValid,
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

/**
 * Customer (own order) or admin: the order's tax invoice. Issues it on first call once the business details are
 * complete and confirmed. Returns { status: 'issued', invoice } or { status: 'pending', missing, preview }; `missing`
 * and `preview` (a draft built from the details entered so far, no number used) are for admins only.
 */
export const issueInvoice = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`invoice_${auth.uid}`, 30, 60);
  const { orderId } = parse(z.object({ orderId: z.string().min(1).max(64) }), req.data);
  const admin = await isAdminCaller(req);
  const ref = ordersCol().doc(orderId);

  const first = await ref.get();
  if (!first.exists) throw new HttpsError('not-found', 'Order not found.');
  const o = { id: first.id, ...(first.data() as Omit<Order, 'id'>) } as Order;
  if (!admin && o.userId !== auth.uid) throw new HttpsError('not-found', 'Order not found.');
  if (o.invoice) return { status: 'issued' as const, invoice: o.invoice };
  if (NO_INVOICE.includes(o.status)) throw new HttpsError('failed-precondition', 'An invoice is available once the order is confirmed.');

  // which lines the coupon applied to (its category / product scope), to share the discount across those lines only
  let eligible: boolean[] | undefined;
  if (o.coupon?.code && o.pricing.discount > 0) {
    const c = await db.collection('coupons').doc(o.coupon.code.toUpperCase()).get();
    if (c.exists) {
      const cp = c.data() as Coupon;
      eligible = o.items.map((it) => (!cp.categoryIds?.length || cp.categoryIds.includes(it.categoryId)) && (!cp.productIds?.length || cp.productIds.includes(it.productId)));
    }
  }

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const order = { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } as Order;
    if (order.invoice) return { status: 'issued' as const, invoice: order.invoice };
    const settings = await readSettings(tx);
    const missing = invoiceSettingsMissing(settings);
    if (missing.length) {
      let preview: Invoice | null = null;
      if (admin) {
        try { preview = buildInvoice(order, settings ?? DEFAULT_INVOICE_SETTINGS, { number: '', issuedAt: Date.now(), eligible }); } catch { preview = null; }
      }
      return { status: 'pending' as const, missing: admin ? missing : [], preview };
    }
    const now = Date.now();
    const fy = financialYear(now);
    const cRef = db.doc(`counters/invoice-${fy}`);
    const c = await tx.get(cRef);
    const seq = ((c.exists ? (c.data()!.next as number) : 0) || 0) + 1;
    const invoice = buildInvoice(order, settings!, { number: formatInvoiceNumber(settings!.invoicePrefix, fy, seq), issuedAt: now, eligible });
    tx.set(cRef, { next: seq, updatedAt: now });
    tx.update(ref, { invoice });
    return { status: 'issued' as const, invoice };
  });
  if (result.status === 'issued' && !o.invoice) logger.info('invoice issued', { orderId, number: result.invoice.number });
  return result;
});
