// GST tax invoices: the invoice maths (shared/invoice.ts) and the server functions that store the seller's details
// and issue numbered invoices (src/invoice.ts). Business details here are made up for the test (valid formats,
// check digit computed), never the store's real ones.
import { describe, it, expect, afterAll } from 'vitest';
import { doc, getDoc } from 'firebase/firestore';
import { SMTPServer } from 'smtp-server';
import type { AddressInfo } from 'node:net';
import { newClient, cleanup, makeProduct, address, key, orderDoc, adb, simulatePay, eventually, devJob } from './helpers';
import { invoicePdfName, renderInvoicePdf } from '../../src/lib/invoicePdf';
import { smtpFrom, smtpSend } from '../../src/lib/email';
import {
  allocate, amountInWords, buildInvoice, financialYear, gstinCheckDigit, gstinValid, invoiceSettingsMissing, parseBusinessDetails, stateCodeFor, stateForGstin, suggestedHsn,
  DEFAULT_INVOICE_SETTINGS, type InvoiceSettings,
} from '../../../../shared/invoice';
import type { Order } from '../../../../shared/types';

afterAll(async () => {
  await adb.doc('adminConfig/invoice').delete();
  await cleanup();
});

const PAN = 'ABCDE1234F';
const gstinFor = (code: string) => { const b = `${code}${PAN}1Z`; return b + gstinCheckDigit(b); };
const SELLER: InvoiceSettings = {
  ...DEFAULT_INVOICE_SETTINGS,
  legalName: 'Test Proprietor', tradeName: 'Test Traders', address: '1 Test Street, Ludhiana', state: 'Punjab', stateCode: '03',
  pan: PAN, gstin: gstinFor('03'), supportEmail: 'help@test.dates', supportPhone: '0000000000', signatory: 'Proprietor', invoicePrefix: 'TT',
  hsnByCategory: { 'men-t-shirts': '6109' }, defaultHsn: '6211', confirmed: true,
};

function order(over: Record<string, unknown> = {}): Order {
  const items = [
    { productId: 'p1', variantId: 'v1', sku: 'S1', name: 'Tee', size: 'M', colour: 'Black', image: '', categoryId: 'men-t-shirts', unitPrice: 149900, qty: 2, lineTotal: 299800 },
    { productId: 'p2', variantId: 'v2', sku: 'S2', name: 'Coat', size: 'L', colour: 'Camel', image: '', categoryId: 'women-coats', unitPrice: 899900, qty: 1, lineTotal: 899900 },
  ];
  const subtotal = 299800 + 899900;
  const discount = 50000;
  const pricing = { subtotal, discount, shipping: 0, codFee: 4900, total: subtotal - discount + 4900 };
  return {
    id: 'o1', orderNumber: 'DT000001-ABCDE', userId: 'u', email: 'b@test.dates', phone: '9876543210', items, pricing,
    coupon: { code: 'X', discount }, shippingAddress: { ...address }, shippingMethod: 'standard', paymentMethod: 'cod',
    paymentStatus: 'cod_pending', status: 'cod_confirmed', statusHistory: [], createdAt: Date.UTC(2026, 6, 1), ...over,
  } as unknown as Order;
}

describe('invoice maths (shared/invoice.ts)', () => {
  it('writes amounts in words in the Indian system', () => {
    expect(amountInWords(125050)).toBe('Rupees One Thousand Two Hundred Fifty and Fifty Paise Only');
    expect(amountInWords(10_00_00_000 * 100)).toBe('Rupees Ten Crore Only');
    expect(amountInWords(1_23_45_678 * 100 + 1)).toBe('Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight and One Paise Only');
    expect(amountInWords(0)).toBe('Rupees Zero Only');
  });

  it('checks GSTIN check digits, PAN inside the GSTIN and the state code', () => {
    expect(gstinValid(gstinFor('03'))).toBe(true);
    const g = gstinFor('03');
    expect(gstinValid(g.slice(0, 14) + (g[14] === 'A' ? 'B' : 'A'))).toBe(false); // one wrong character
    expect(invoiceSettingsMissing(SELLER)).toEqual([]);
    expect(invoiceSettingsMissing({ ...SELLER, gstin: gstinFor('07') })).toContain('GSTIN state code does not match the state');
    expect(invoiceSettingsMissing({ ...SELLER, pan: 'ZZZZZ9999Z' })).toContain('GSTIN does not contain the PAN');
    expect(invoiceSettingsMissing({ ...SELLER, confirmed: false })).toEqual(['Confirmation that the details match the GST certificate']);
    expect(invoiceSettingsMissing(null)).toEqual(['Legal name', 'Registered address', 'State and state code', 'PAN', 'GSTIN', 'Confirmation that the details match the GST certificate']);
    expect(stateCodeFor('Punjab')).toBe('03');
    expect(stateCodeFor('jammu & kashmir')).toBe('01');
  });

  it('numbers by Indian financial year (April to March, IST)', () => {
    expect(financialYear(Date.UTC(2027, 2, 31, 18, 0))).toBe('26-27'); // 31 Mar 23:30 IST
    expect(financialYear(Date.UTC(2027, 2, 31, 18, 31))).toBe('27-28'); // 1 Apr 00:01 IST
  });

  it('shares a discount in exact paise', () => {
    expect(allocate(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(allocate(50000, [299800, 899900]).reduce((a, b) => a + b, 0)).toBe(50000);
  });

  it('splits GST-inclusive prices without changing the order total (intra-state: CGST + SGST)', () => {
    const o = order();
    const inv = buildInvoice(o, SELLER, { number: 'TT/26-27/00001', issuedAt: Date.UTC(2026, 6, 2) });
    expect(inv.totals.total).toBe(o.pricing.total);
    expect(inv.interState).toBe(false);
    for (const l of [...inv.lines, ...inv.charges]) {
      expect(l.taxable + l.cgst + l.sgst + l.igst).toBe(l.total);
      expect(l.igst).toBe(0);
    }
    const [tee, coat] = inv.lines;
    expect(tee.rate).toBe(5); // ₹1,499 a piece
    expect(coat.rate).toBe(18); // ₹8,999 a piece, above ₹2,500
    expect(tee.hsn).toBe('6109');
    expect(coat.hsn).toBe('6211'); // default HSN
    expect(inv.charges[0]).toMatchObject({ description: 'Cash on delivery fee', rate: 18, total: 4900 });
    expect(inv.totals.discount).toBe(50000);
    expect(inv.amountInWords).toMatch(/^Rupees .* Only$/);
  });

  it('uses IGST for another state, and only discounts the lines the coupon applied to', () => {
    const o = order({ shippingAddress: { ...address, state: 'Delhi' } });
    const inv = buildInvoice(o, SELLER, { number: 'x', issuedAt: Date.now(), eligible: [false, true] });
    expect(inv.interState).toBe(true);
    expect(inv.placeOfSupply).toEqual({ state: 'Delhi', code: '07' });
    expect(inv.lines[0].discount).toBe(0);
    expect(inv.lines[1].discount).toBe(50000);
    expect(inv.totals.cgst + inv.totals.sgst).toBe(0);
    expect(inv.totals.total).toBe(o.pricing.total);
  });

  it('suggests HSN headings by product type and gender (unisex kids wear under the girls heading)', () => {
    expect(suggestedHsn('men-jackets')?.code).toBe('6201');
    expect(suggestedHsn('men-windcheaters')?.code).toBe('6201');
    expect(suggestedHsn('women-coats')?.code).toBe('6202');
    expect(suggestedHsn('kids-jackets')?.code).toBe('6202');
    expect(suggestedHsn('women-hoodies')?.code).toBe('6110');
    expect(suggestedHsn('kids-sweatshirts')?.code).toBe('6110');
    expect(suggestedHsn('men-knitwear')?.code).toBe('6110');
    expect(suggestedHsn('men-t-shirts')?.code).toBe('6109');
    expect(suggestedHsn('men-jeans')?.code).toBe('6203');
    expect(suggestedHsn('women-cord-sets')?.code).toBe('6204');
    expect(suggestedHsn('men-shirts')?.code).toBe('6205');
    expect(suggestedHsn('women-caps')?.code).toBe('6505');
    expect(suggestedHsn('men')).toBeNull();
    expect(suggestedHsn('women-sarees')).toBeNull();
  });

  it('reads pasted business details: a labelled list, or the text of the GST certificate', () => {
    const g = gstinFor('03');
    expect(parseBusinessDetails([
      'Legal name (as on the GST certificate): Test Proprietor', 'Trade name: Test Traders',
      'Registered address: 1 Test Street, Ludhiana, Punjab 141001', 'State: Punjab (code 03)', `PAN: ${PAN}`, `GSTIN: ${g}`,
      'Authorised signatory: Test Proprietor (Proprietor)', 'Contact email: owner@test.dates', 'Contact phone: +91 90000 00000', 'Invoice prefix: tt',
    ].join('\n'))).toEqual({
      legalName: 'Test Proprietor', tradeName: 'Test Traders', address: '1 Test Street, Ludhiana, Punjab 141001', state: 'Punjab', pan: PAN,
      gstin: g, signatory: 'Test Proprietor (Proprietor)', supportEmail: 'owner@test.dates', supportPhone: '+91 90000 00000', invoicePrefix: 'TT',
    });
    // Form GST REG-06 as copied out of the PDF: numbered items, a label that wraps, an address over two lines
    const cert = [
      'Form GST REG-06', `Registration Number :${g}`, '1. Legal Name Test Proprietor', '2. Trade Name, if any Test Traders',
      '3. Constitution of Business Proprietorship', '4. Address of Principal Place of', 'Business', '1 Test Street, Model Town, New',
      'Colony, Ludhiana, Punjab, 141001', '5. Date of Liability', '6. Date of Validity From 01/04/2020 To Not Applicable',
    ].join('\n');
    expect(parseBusinessDetails(cert)).toEqual({
      gstin: g, legalName: 'Test Proprietor', tradeName: 'Test Traders', address: '1 Test Street, Model Town, New Colony, Ludhiana, Punjab, 141001',
      pan: PAN, state: 'Punjab', // both worked out from the GSTIN
    });
    // the same certificate laid out in columns
    expect(parseBusinessDetails('1.     Legal Name                    Test Proprietor\n4.     Address of Principal Place of      1 Test Street, New\n       Business                      Colony, Ludhiana, Punjab, 141001\n\n5. Date of Liability').address)
      .toBe('1 Test Street, New Colony, Ludhiana, Punjab, 141001');
    expect(parseBusinessDetails('GSTIN: 03ABCDE1234F1ZX')).toEqual({}); // wrong check digit: ignored
    expect(parseBusinessDetails('hello')).toEqual({});
    expect(stateForGstin(gstinFor('27'))).toBe('Maharashtra');
  });

  it('refuses to produce an invoice that does not reconcile', () => {
    const o = order();
    expect(() => buildInvoice({ ...o, pricing: { ...o.pricing, total: o.pricing.total + 1 } }, SELLER, { number: 'x', issuedAt: Date.now() })).toThrow(/does not match/);
  });
});

const codOrder = (productId: string, variantId: string) => ({ items: [{ productId, variantId, qty: 1 }], address, email: 'b@test.dates', phone: '9876543210', shippingMethod: 'standard', paymentMethod: 'cod', idempotencyKey: key() });
const toInput = (s: InvoiceSettings) => { const { stateCode: _c, updatedAt: _u, updatedBy: _b, ...rest } = s; return rest; };

describe('invoice settings are admin-only; only the owner can change them', () => {
  it('customers cannot read or save them; admins can read; only the owner can save', async () => {
    await adb.doc('adminConfig/invoice').delete();
    const c = await newClient();
    const a = await newClient({ admin: true });
    const o = await newClient({ owner: true });
    await expect(getDoc(doc(c.db, 'adminConfig', 'invoice'))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(c.call('adminGetInvoiceSettings')).rejects.toThrow(/Admin/);
    await expect(c.call('adminSaveInvoiceSettings', toInput(SELLER))).rejects.toThrow(/Admin/);
    await expect(a.call('adminSaveInvoiceSettings', toInput(SELLER))).rejects.toThrow(/store owner/);
    // confirming details that are wrong is refused
    await expect(o.call('adminSaveInvoiceSettings', toInput({ ...SELLER, gstin: gstinFor('07') }))).rejects.toThrow(/fix: GSTIN state code/);
    await expect(o.call('adminSaveInvoiceSettings', toInput({ ...SELLER, pan: 'abc' }))).rejects.toThrow(/PAN/);
    const saved = await o.call<any>('adminSaveInvoiceSettings', toInput({ ...SELLER, confirmed: false }));
    expect(saved.missing).toEqual(['Confirmation that the details match the GST certificate']);
    const read = await a.call<any>('adminGetInvoiceSettings');
    expect(read.settings).toMatchObject({ legalName: 'Test Proprietor', stateCode: '03', confirmed: false });
    expect((await getDoc(doc(a.db, 'adminConfig', 'invoice'))).exists()).toBe(true);
    await expect(getDoc(doc(c.db, 'counters', 'invoice-26-27'))).rejects.toMatchObject({ code: 'permission-denied' });
  });
});

describe('issuing invoices', () => {
  it('pending (no number used) until confirmed; then numbered in sequence, stored once, and never changed', async () => {
    const owner = await newClient({ owner: true });
    await owner.call('adminSaveInvoiceSettings', toInput({ ...SELLER, confirmed: false }));
    const c = await newClient();
    const stranger = await newClient();
    const p = await makeProduct({ price: 149900, stock: [5, 5] });
    const r1 = await c.call<any>('createOrder', codOrder(p.id, p.variants[0]));
    const r2 = await c.call<any>('createOrder', codOrder(p.id, p.variants[1]));

    const pend = await c.call<any>('issueInvoice', { orderId: r1.orderId });
    expect(pend).toMatchObject({ status: 'pending', missing: [], preview: null }); // customers see no settings
    const adminPend = await owner.call<any>('issueInvoice', { orderId: r1.orderId });
    expect(adminPend.missing).toEqual(['Confirmation that the details match the GST certificate']);
    expect(adminPend.preview.number).toBe('');
    expect(adminPend.preview.totals.total).toBe((await orderDoc(r1.orderId)).pricing.total);
    expect((await orderDoc(r1.orderId)).invoice).toBeUndefined();

    await owner.call('adminSaveInvoiceSettings', toInput(SELLER));
    await expect(stranger.call('issueInvoice', { orderId: r1.orderId })).rejects.toThrow(/not found/i);
    const a = await c.call<any>('issueInvoice', { orderId: r1.orderId });
    const b = await owner.call<any>('issueInvoice', { orderId: r2.orderId });
    expect(a.status).toBe('issued');
    expect(a.invoice.number).toMatch(/^TT\/\d\d-\d\d\/\d{5}$/);
    expect(a.invoice.number.length).toBeLessThanOrEqual(16);
    const seq = (n: string) => Number(n.split('/')[2]);
    expect(seq(b.invoice.number)).toBe(seq(a.invoice.number) + 1);
    expect(a.invoice.seller).toMatchObject({ legalName: 'Test Proprietor', gstin: SELLER.gstin, pan: PAN });
    const o1 = await orderDoc(r1.orderId);
    expect(o1.invoice.number).toBe(a.invoice.number);
    expect(o1.invoice.totals.total).toBe(o1.pricing.total);
    expect(o1.invoice.interState).toBe(false);

    // idempotent, and later changes to the settings do not touch an issued invoice
    await owner.call('adminSaveInvoiceSettings', toInput({ ...SELLER, legalName: 'Someone Else' }));
    const again = await c.call<any>('issueInvoice', { orderId: r1.orderId });
    expect(again.invoice.number).toBe(a.invoice.number);
    expect(again.invoice.seller.legalName).toBe('Test Proprietor');
  });

  it('no invoice for an unpaid online order; one is issued once it is paid', async () => {
    const owner = await newClient({ owner: true });
    await owner.call('adminSaveInvoiceSettings', toInput(SELLER));
    const c = await newClient();
    const p = await makeProduct({ price: 300000, stock: [3] });
    const r = await c.call<any>('createOrder', { ...codOrder(p.id, p.variants[0]), paymentMethod: 'razorpay' });
    await expect(c.call('issueInvoice', { orderId: r.orderId })).rejects.toThrow(/once the order is confirmed/);
    const pay = await simulatePay(r.razorpay.orderId);
    await c.call('verifyPayment', { orderId: r.orderId, ...pay });
    const inv = await c.call<any>('issueInvoice', { orderId: r.orderId });
    expect(inv.status).toBe('issued');
    expect(inv.invoice.payment).toMatchObject({ method: 'razorpay', status: 'paid', reference: pay.razorpay_payment_id });
    expect(inv.invoice.lines[0].rate).toBe(18); // ₹3,000 a piece
  });
});

describe('invoice PDF and email', () => {
  const pageCount = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length;

  it('draws the issued invoice as a one-page A4 PDF with its fonts embedded', async () => {
    const inv = buildInvoice(order(), SELLER, { number: 'TT/26-27/00007', issuedAt: Date.UTC(2026, 6, 2) });
    const pdf = await renderInvoicePdf(inv);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(1);
    expect(pdf.toString('latin1')).toMatch(/\/MediaBox \[0 0 595\.28 841\.89\]/); // A4
    expect(pdf.toString('latin1')).toMatch(/Inter/); // embedded font with the ₹ sign
    expect(pdf.length).toBeLessThan(150_000);
    expect(invoicePdfName(inv)).toBe('DATES-invoice-TT-26-27-00007.pdf');
    await expect(renderInvoicePdf({ ...inv, number: '' })).rejects.toThrow(/issued invoice/);
  });

  it('sends through an SMTP mailbox (Gmail settings) with the PDF attached, and refuses a wrong password', async () => {
    const received: string[] = [];
    const logins: string[] = [];
    const server = new SMTPServer({
      secure: false, authOptional: false, allowInsecureAuth: true, disabledCommands: ['STARTTLS'], logger: false,
      onAuth(auth, _session, cb) {
        logins.push(auth.username ?? '');
        if (auth.username === 'shop@test.dates' && auth.password === 'abcdefghijklmnop') cb(null, { user: auth.username });
        else cb(Object.assign(new Error('Invalid login'), { responseCode: 535 }));
      },
      onData(stream, _session, cb) {
        let raw = '';
        stream.on('data', (c: Buffer) => { raw += c.toString('latin1'); });
        stream.on('end', () => { received.push(raw); cb(); });
      },
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const port = (server.server.address() as AddressInfo).port;
    try {
      const inv = buildInvoice(order(), SELLER, { number: 'TT/26-27/00008', issuedAt: Date.UTC(2026, 6, 2) });
      const pdf = await renderInvoicePdf(inv);
      const msg = { to: 'b@test.dates', subject: 'Tax invoice TT/26-27/00008', html: '<p>Your invoice</p>', template: 'invoice', attachments: [{ filename: invoicePdfName(inv), content: pdf, contentType: 'application/pdf' }] };
      const opts = { host: '127.0.0.1', port, secure: false, user: 'shop@test.dates', pass: 'abcdefghijklmnop', from: smtpFrom('DATES <orders@dates.example>', 'shop@test.dates') };
      const r = await smtpSend(msg, opts);
      expect(r.status).toBe('sent');
      expect(logins).toEqual(['shop@test.dates']);
      expect(received).toHaveLength(1);
      const raw = received[0];
      expect(raw).toMatch(/^From: DATES <shop@test\.dates>/m);
      expect(raw).toMatch(/^To: b@test\.dates/m);
      expect(raw).toMatch(/Content-Type: application\/pdf; name=DATES-invoice-TT-26-27-00008\.pdf/);
      expect(raw).toMatch(/Content-Disposition: attachment; filename=DATES-invoice-TT-26-27-00008\.pdf/);
      const b64 = raw.split('filename=DATES-invoice-TT-26-27-00008.pdf')[1].split(/\r?\n\r?\n/)[1].split(/\r?\n--/)[0].replace(/\s+/g, '');
      expect(Buffer.from(b64, 'base64').equals(pdf)).toBe(true); // the attachment is the PDF, byte for byte
      await expect(smtpSend(msg, { ...opts, pass: 'wrong-password' })).rejects.toThrow(/Invalid login|535/);
      expect(received).toHaveLength(1);
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('uses the Gmail address as the sender unless a real From address is set', () => {
    expect(smtpFrom('DATES <orders@dates.example>', 'shop@gmail.com')).toBe('DATES <shop@gmail.com>');
    expect(smtpFrom('', 'shop@gmail.com')).toBe('DATES <shop@gmail.com>');
    expect(smtpFrom('"DATES Store" <orders@dates.example>', 'shop@gmail.com')).toBe('DATES Store <shop@gmail.com>');
    expect(smtpFrom('DATES <orders@shop.example>', 'shop@gmail.com')).toBe('DATES <orders@shop.example>');
  });

  const invoiceMails = async (orderId: string) => (await adb.collection('notifications').where('orderId', '==', orderId).where('template', '==', 'invoice').get()).docs.map((d) => ({ id: d.id, ...d.data() } as any));
  const shipIt = async (admin: Awaited<ReturnType<typeof newClient>>, orderId: string) => {
    for (const status of ['processing', 'packed', 'shipped']) await admin.call('adminUpdateOrderStatus', { orderId, status });
  };

  it('admins email it on demand (PDF attached); customers and admins download the same PDF; nobody else can', async () => {
    const owner = await newClient({ owner: true });
    await owner.call('adminSaveInvoiceSettings', toInput(SELLER));
    const c = await newClient();
    const stranger = await newClient();
    const p = await makeProduct({ price: 149900, stock: [3] });
    const r = await c.call<any>('createOrder', codOrder(p.id, p.variants[0]));

    await expect(c.call('adminSendInvoice', { orderId: r.orderId })).rejects.toThrow(/Admin/);
    await expect(c.call('invoicePdf', { orderId: r.orderId })).rejects.toThrow(/not been issued/);

    const sent = await owner.call<any>('adminSendInvoice', { orderId: r.orderId });
    // The emulator uses EMAIL_PROVIDER=log: the email is recorded with its attachment, never sent or claimed as sent.
    expect(sent).toMatchObject({ status: 'skipped', to: 'b@test.dates' });
    expect(sent.number).toMatch(/^TT\/\d\d-\d\d\/\d{5}$/);
    expect((await orderDoc(r.orderId)).invoice.number).toBe(sent.number);
    const mails = await invoiceMails(r.orderId);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ id: `invoice_${r.orderId}`, to: 'b@test.dates', userId: c.uid, status: 'skipped', attachments: [invoicePdfName({ number: sent.number })] });
    expect(mails[0].subject).toBe(`Tax invoice ${sent.number} · Order ${(await orderDoc(r.orderId)).orderNumber}`);

    const mine = await c.call<any>('invoicePdf', { orderId: r.orderId });
    expect(mine.filename).toBe(invoicePdfName({ number: sent.number }));
    const bytes = Buffer.from(mine.pdf, 'base64');
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(bytes)).toBe(1);
    expect((await owner.call<any>('invoicePdf', { orderId: r.orderId })).filename).toBe(mine.filename);
    await expect(stranger.call('invoicePdf', { orderId: r.orderId })).rejects.toThrow(/not found/i);

    // pressing it again sends again (a new record); shipping later does not send a third copy
    await owner.call('adminSendInvoice', { orderId: r.orderId });
    expect(await invoiceMails(r.orderId)).toHaveLength(2);
    await shipIt(owner, r.orderId);
    await eventually(() => adb.collection('notifications').doc(`order_${r.orderId}_shipped`).get(), (d) => d.exists);
    await devJob('notify', { since: Date.now() - 60_000 });
    expect(await invoiceMails(r.orderId)).toHaveLength(2);
  });

  it('the customer is emailed the invoice once when the order ships, also through the local backend job; never for an unconfirmed order', async () => {
    const owner = await newClient({ owner: true });
    await owner.call('adminSaveInvoiceSettings', toInput(SELLER));
    const c = await newClient();
    const p = await makeProduct({ price: 349900, stock: [3, 3] });
    const r = await c.call<any>('createOrder', codOrder(p.id, p.variants[0]));
    await owner.call('adminUpdateOrderStatus', { orderId: r.orderId, status: 'processing' });
    await devJob('notify', { since: Date.now() - 60_000 });
    expect(await invoiceMails(r.orderId)).toHaveLength(0); // not shipped yet
    expect((await orderDoc(r.orderId)).invoice).toBeUndefined();

    await owner.call('adminUpdateOrderStatus', { orderId: r.orderId, status: 'packed' });
    await owner.call('adminUpdateOrderStatus', { orderId: r.orderId, status: 'shipped' });
    const mails = await eventually(() => invoiceMails(r.orderId), (m) => m.length === 1);
    expect(mails).toHaveLength(1);
    const o = await orderDoc(r.orderId);
    expect(o.invoice.number).toMatch(/^TT\//); // issued when it shipped
    expect(mails[0]).toMatchObject({ id: `invoice_${r.orderId}`, attachments: [invoicePdfName(o.invoice)] });
    // later statuses and repeated local-backend polls send nothing new
    await owner.call('adminUpdateOrderStatus', { orderId: r.orderId, status: 'delivered' });
    await eventually(() => adb.collection('notifications').doc(`order_${r.orderId}_delivered`).get(), (d) => d.exists);
    for (let i = 0; i < 2; i++) expect(await devJob('notify', { since: Date.now() - 120_000 })).toMatchObject({ orders: expect.any(Number) });
    expect(await invoiceMails(r.orderId)).toHaveLength(1);

    // an order that never shipped: cancelled, no invoice
    const r2 = await c.call<any>('createOrder', codOrder(p.id, p.variants[1]));
    await owner.call('adminUpdateOrderStatus', { orderId: r2.orderId, status: 'cancelled' });
    await devJob('notify', { since: Date.now() - 60_000 });
    await expect(owner.call('adminSendInvoice', { orderId: r2.orderId })).rejects.toThrow(/once the order is confirmed/);
    expect(await invoiceMails(r2.orderId)).toHaveLength(0);
  });

  it('nothing is emailed or issued while the business details are not confirmed', async () => {
    const owner = await newClient({ owner: true });
    await owner.call('adminSaveInvoiceSettings', toInput({ ...SELLER, confirmed: false }));
    const c = await newClient();
    const p = await makeProduct({ price: 99900, stock: [2] });
    const r = await c.call<any>('createOrder', codOrder(p.id, p.variants[0]));
    await expect(owner.call('adminSendInvoice', { orderId: r.orderId })).rejects.toThrow(/Invoice settings/);
    await shipIt(owner, r.orderId);
    await eventually(() => adb.collection('notifications').doc(`order_${r.orderId}_shipped`).get(), (d) => d.exists);
    await devJob('notify', { since: Date.now() - 60_000 });
    expect(await invoiceMails(r.orderId)).toHaveLength(0);
    expect((await orderDoc(r.orderId)).invoice).toBeUndefined();
  });
});
