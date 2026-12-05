// LOCAL TEST DOUBLES for Razorpay (port 7071) and Shiprocket (port 7072).
// Used only with the Firebase emulator: backend/functions/.env.demo-dates points the functions here for the
// automated tests, and the Spark local backend (npm run backend:local) uses the Shiprocket one as its dummy API.
// This proves our integration code paths (signatures, webhooks, idempotency, state changes);
// it does NOT prove the real gateways work — that needs real test-mode credentials.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';

// Sign with the same secrets the emulated functions use (backend/functions/.secret.local), so the local tests
// keep passing whatever is in that file — including real Razorpay test-mode keys for the Spark local backend.
// The values never leave this computer: the mock listens on 127.0.0.1 only.
function localSecrets() {
  try {
    const text = readFileSync(new URL('../functions/.secret.local', import.meta.url), 'utf8');
    return Object.fromEntries(text.split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1).trim().replace(/^(['"])(.*)\1$/, '$2')];
    }));
  } catch { return {}; }
}
const local = localSecrets();
const KEY_SECRET = process.env.MOCK_RAZORPAY_KEY_SECRET || local.RAZORPAY_KEY_SECRET || 'emulator_key_secret';
const WEBHOOK_SECRET = process.env.MOCK_RAZORPAY_WEBHOOK_SECRET || local.RAZORPAY_WEBHOOK_SECRET || 'emulator_webhook_secret';
const FUNCTIONS_BASE = process.env.FUNCTIONS_BASE || 'http://127.0.0.1:5001/demo-dates/asia-south1';
const SR_WEBHOOK_TOKEN = process.env.MOCK_SHIPROCKET_WEBHOOK_TOKEN || local.SHIPROCKET_WEBHOOK_TOKEN || 'emulator_shiprocket_token';

const id = (p) => `${p}_mock${randomBytes(6).toString('hex')}`;
const rzp = { orders: new Map(), payments: new Map(), refunds: new Map() };
const sr = { orders: new Map(), shipments: new Map() };

const json = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });
  res.end(JSON.stringify(body));
};
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b ? JSON.parse(b) : {})); });

async function fireRazorpayWebhook(event, payload, eventId = id('evt'), opts = {}) {
  const body = JSON.stringify({ event, payload, created_at: Math.floor(Date.now() / 1000) });
  const sig = createHmac('sha256', opts.badSignature ? 'wrong_secret' : WEBHOOK_SECRET).update(body).digest('hex');
  try {
    const r = await fetch(`${FUNCTIONS_BASE}/razorpayWebhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': sig, 'X-Razorpay-Event-Id': eventId }, body });
    return { status: r.status, text: await r.text(), eventId };
  } catch (e) { return { status: String(e), eventId }; }
}

// ---------------- Razorpay ----------------
http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const body = req.method === 'POST' ? await readBody(req) : {};
  let m;
  if (req.method === 'POST' && p === '/v1/orders') {
    const o = { id: id('order'), entity: 'order', amount: body.amount, currency: body.currency, receipt: body.receipt, notes: body.notes, status: 'created' };
    rzp.orders.set(o.id, o);
    return json(res, 200, o);
  }
  if (req.method === 'GET' && (m = p.match(/^\/v1\/payments\/([^/]+)$/))) {
    const pay = rzp.payments.get(m[1]);
    return pay ? json(res, 200, pay) : json(res, 404, { error: { description: 'payment not found' } });
  }
  if (req.method === 'GET' && (m = p.match(/^\/v1\/orders\/([^/]+)\/payments$/))) {
    return json(res, 200, { items: [...rzp.payments.values()].filter((x) => x.order_id === m[1]) });
  }
  if (req.method === 'POST' && (m = p.match(/^\/v1\/payments\/([^/]+)\/capture$/))) {
    const pay = rzp.payments.get(m[1]);
    if (!pay) return json(res, 400, { error: { description: 'payment not found' } });
    if (pay.status !== 'authorized') return json(res, 400, { error: { description: 'This payment has already been captured' } });
    if (body.amount !== pay.amount) return json(res, 400, { error: { description: 'Capture amount must be equal to the amount authorized' } });
    Object.assign(pay, { status: 'captured', captured: true });
    return json(res, 200, pay);
  }
  if (req.method === 'POST' && (m = p.match(/^\/v1\/payments\/([^/]+)\/refund$/))) {
    const pay = rzp.payments.get(m[1]);
    if (!pay || pay.status !== 'captured') return json(res, 400, { error: { description: 'payment not found or not captured' } });
    const r = { id: id('rfnd'), payment_id: pay.id, amount: body.amount, status: 'processed' };
    rzp.refunds.set(r.id, r);
    return json(res, 200, r);
  }
  // --- simulator (stands in for the customer completing Razorpay Checkout) ---
  // body: order_id, outcome ('success' | 'failure'), capture (false = authorized only, like a manual-capture account),
  // webhook (false = browser-only, no webhook), tamper (bad checkout signature), amount, method, paymentNotes.
  // Like Razorpay, a captured payment sends payment.captured and order.paid as separate events with their own ids.
  if (req.method === 'POST' && p === '/simulate/pay') {
    const o = rzp.orders.get(body.order_id);
    if (!o) return json(res, 404, { error: 'unknown order' });
    const failed = body.outcome === 'failure';
    const status = failed ? 'failed' : body.capture === false ? 'authorized' : 'captured';
    const pay = { id: id('pay'), entity: 'payment', order_id: o.id, amount: body.amount ?? o.amount, currency: 'INR', method: body.method || 'upi', status, captured: status === 'captured', notes: body.paymentNotes ?? {}, error_description: failed ? 'Payment declined by bank (simulated)' : undefined };
    rzp.payments.set(pay.id, pay);
    const webhooks = [];
    if (body.webhook !== false) {
      const entity = { payment: { entity: { ...pay } } };
      if (failed) webhooks.push(await fireRazorpayWebhook('payment.failed', entity));
      else if (status === 'authorized') webhooks.push(await fireRazorpayWebhook('payment.authorized', entity));
      else {
        webhooks.push(await fireRazorpayWebhook('payment.captured', entity));
        webhooks.push(await fireRazorpayWebhook('order.paid', { ...entity, order: { entity: { ...o, status: 'paid' } } }));
      }
    }
    const webhook = webhooks[0]?.status ?? null;
    if (failed) return json(res, 200, { failed: true, error: pay.error_description, payment_id: pay.id, webhook, webhooks });
    const signature = createHmac('sha256', KEY_SECRET).update(`${o.id}|${pay.id}`).digest('hex');
    return json(res, 200, { razorpay_order_id: o.id, razorpay_payment_id: pay.id, razorpay_signature: body.tamper ? (signature[0] === '0' ? '1' : '0') + signature.slice(1) : signature, webhook, webhooks });
  }
  // Deliver one webhook exactly as given (same event id = a replay), optionally with a wrong signature.
  if (req.method === 'POST' && p === '/simulate/webhook') {
    return json(res, 200, await fireRazorpayWebhook(body.event, body.payload, body.eventId || id('evt'), { badSignature: body.badSignature }));
  }
  // Look up a mock payment (tests use it to build exact webhook payloads).
  if (req.method === 'GET' && (m = p.match(/^\/simulate\/payments\/([^/]+)$/))) {
    const pay = rzp.payments.get(m[1]);
    return pay ? json(res, 200, pay) : json(res, 404, {});
  }
  json(res, 404, { error: { description: `mock: no route ${req.method} ${p}` } });
}).listen(7071, '127.0.0.1', () => console.log('mock Razorpay  → http://127.0.0.1:7071/v1'));

// ---------------- Shiprocket ----------------
// Simulated PIN codes: 141xxx local (next-day courier, prepaid only), 99xxxx not serviceable, 98xxxx prepaid only (no COD),
// 97xxxx makes the courier API fail. Everything else: two couriers, both with COD.
const COURIERS = { 10: 'Delhivery Surface', 20: 'Xpressbees', 30: 'Local Same Day' };
const srStats = { created: 0, cancelled: 0, awb: 0 };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const body = req.method === 'POST' ? await readBody(req) : {};
  let m;
  if (p === '/auth/login') return body.email ? json(res, 200, { token: 'mock-shiprocket-token' }) : json(res, 400, { message: 'invalid' });
  if (p === '/simulate/track') {
    const payload = { awb: body.awb, current_status: body.status, order_id: body.orderNumber, is_return: body.isReturn ? 1 : 0, scans: [{ date: '2026-12-03 12:00:00', activity: body.status, location: 'Ludhiana Hub', 'sr-status-label': body.status }] };
    const r = await fetch(`${FUNCTIONS_BASE}/courierWebhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': body.token ?? SR_WEBHOOK_TOKEN }, body: JSON.stringify(payload) });
    return json(res, 200, { webhookStatus: r.status, text: await r.text() });
  }
  if (p === '/simulate/stats') return json(res, 200, srStats);
  if ((m = p.match(/^\/simulate\/orders\/(.+)$/))) {
    const o = [...sr.orders.values()].find((x) => x.channel_order_id === decodeURIComponent(m[1]));
    return o ? json(res, 200, o) : json(res, 404, {});
  }
  if ((m = p.match(/^\/simulate\/set-track\/(.+)$/))) { // what GET /courier/track/awb returns next
    sr.track = sr.track ?? new Map(); sr.track.set(m[1], body.status); return json(res, 200, { ok: true });
  }
  if (req.headers.authorization !== 'Bearer mock-shiprocket-token') return json(res, 401, { message: 'Unauthenticated' });
  if (p === '/settings/company/pickup') {
    return json(res, 200, { data: { shipping_address: [{ pickup_location: 'Ludhiana Warehouse', name: 'DATES Warehouse', email: 'warehouse@dates.test', phone: '9800000000', address: 'Plot 12, Focal Point', address_2: 'Phase 8', pin_code: '141008', city: 'Ludhiana', state: 'Punjab', status: 2 }] } });
  }
  if (p === '/courier/serviceability/' || p === '/courier/serviceability') {
    const pin = url.searchParams.get('delivery_postcode');
    if (pin.startsWith('97')) return json(res, 500, { message: 'Courier partner API timeout (simulated)' });
    if (pin.startsWith('99')) return json(res, 200, { status: 404, data: { available_courier_companies: [] } });
    const local = pin.startsWith('141');
    const noCod = pin.startsWith('98');
    const w = Number(url.searchParams.get('weight') || 0.5);
    const couriers = [
      { courier_company_id: 10, courier_name: COURIERS[10], rate: Math.round(72 * Math.max(1, w * 2)), estimated_delivery_days: local ? '2' : '5', etd: 'in 5 days', cod: noCod ? 0 : 1 },
      { courier_company_id: 20, courier_name: COURIERS[20], rate: Math.round(81 * Math.max(1, w * 2)), estimated_delivery_days: local ? '2' : '4', etd: 'in 4 days', cod: noCod ? 0 : 1 },
      ...(local ? [{ courier_company_id: 30, courier_name: COURIERS[30], rate: 120, estimated_delivery_days: '1', etd: 'tomorrow', cod: 0 }] : []),
    ];
    return json(res, 200, { status: 200, data: { available_courier_companies: couriers, recommended_courier_company_id: 20 } });
  }
  if (p === '/orders/create/adhoc') {
    if ([...sr.orders.values()].some((x) => x.channel_order_id === body.order_id && x.status !== 'CANCELED')) return json(res, 422, { message: 'Order Id already exists' });
    const o = { order_id: Math.floor(Math.random() * 1e8), shipment_id: Math.floor(Math.random() * 1e8), status: 'NEW', channel_order_id: body.order_id, payment_method: body.payment_method, payload: body };
    sr.orders.set(String(o.order_id), o); sr.shipments.set(String(o.shipment_id), { ...o, awb: null });
    srStats.created++;
    return json(res, 200, { order_id: o.order_id, shipment_id: o.shipment_id, status: o.status });
  }
  // Reverse pickup (customer return): picked up from the customer, delivered to our warehouse.
  if (p === '/orders/create/return') {
    if (!body.pickup_pincode || !body.shipping_pincode || !body.order_items?.length || !body.shipping_address) return json(res, 422, { message: 'pickup and shipping address and order_items are required' });
    if ([...sr.orders.values()].some((x) => x.channel_order_id === body.order_id && x.status !== 'CANCELED')) return json(res, 422, { message: 'Order Id already exists' });
    if (String(body.pickup_pincode).startsWith('97')) return json(res, 500, { message: 'Reverse pickup API timeout (simulated)' });
    const o = { order_id: Math.floor(Math.random() * 1e8), shipment_id: Math.floor(Math.random() * 1e8), status: 'RETURN PENDING', channel_order_id: body.order_id, isReturn: true, payload: body };
    sr.orders.set(String(o.order_id), o); sr.shipments.set(String(o.shipment_id), { ...o, awb: null });
    srStats.returns = (srStats.returns ?? 0) + 1;
    return json(res, 200, { order_id: o.order_id, shipment_id: o.shipment_id, status: o.status });
  }
  if (p === '/courier/assign/awb') {
    const s = sr.shipments.get(String(body.shipment_id));
    if (!s) return json(res, 400, { message: 'shipment not found' });
    if (s.status === 'CANCELED') return json(res, 400, { message: 'Shipment is cancelled' });
    const cid = body.courier_id ?? 20;
    if (!COURIERS[cid]) return json(res, 400, { message: 'Selected courier is not serviceable' });
    if (s.isReturn && !body.is_return) return json(res, 400, { message: 'is_return is required for a return shipment' });
    s.awb = s.awb ?? `${s.isReturn ? 'MOCKRET' : 'MOCKAWB'}${Math.floor(Math.random() * 1e9)}`;
    srStats.awb++;
    return json(res, 200, { awb_assign_status: 1, response: { data: { awb_code: s.awb, courier_name: COURIERS[cid], courier_company_id: cid } } });
  }
  if (p === '/courier/generate/label') return json(res, 200, { label_created: 1, label_url: 'http://127.0.0.1:7072/files/label.pdf' });
  if (p === '/manifests/generate') return json(res, 200, { status: 1, manifest_url: 'http://127.0.0.1:7072/files/manifest.pdf' });
  if (p === '/courier/generate/pickup') return json(res, 200, { pickup_status: 1 });
  if ((m = p.match(/^\/courier\/track\/awb\/(.+)$/))) {
    const st = sr.track?.get(m[1]) ?? 'IN TRANSIT';
    return json(res, 200, { tracking_data: { track_status: 1, shipment_track: [{ current_status: st }], shipment_track_activities: [{ date: '2026-12-03 10:00:00', activity: st, location: 'Ludhiana', 'sr-status-label': st }], track_url: `https://shiprocket.co/tracking/${m[1]}` } });
  }
  if (p === '/orders/cancel') {
    for (const id of body.ids ?? []) {
      const o = sr.orders.get(String(id));
      if (o) { o.status = 'CANCELED'; const s = sr.shipments.get(String(o.shipment_id)); if (s) s.status = 'CANCELED'; srStats.cancelled++; }
    }
    return json(res, 200, { status: 200, message: 'Order cancelled' });
  }
  json(res, 404, { message: `mock: no route ${p}` });
}).listen(7072, '127.0.0.1', () => console.log('mock Shiprocket → http://127.0.0.1:7072'));
