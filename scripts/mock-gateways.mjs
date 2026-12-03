// LOCAL TEST DOUBLES for Razorpay (port 7071) and Shiprocket (port 7072).
// Used only with the Firebase emulator (functions/.env.demo-dates points the functions here).
// This proves our integration code paths (signatures, webhooks, idempotency, state changes);
// it does NOT prove the real gateways work — that needs real test-mode credentials.
import http from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';

const KEY_SECRET = process.env.MOCK_RAZORPAY_KEY_SECRET || 'emulator_key_secret';
const WEBHOOK_SECRET = process.env.MOCK_RAZORPAY_WEBHOOK_SECRET || 'emulator_webhook_secret';
const FUNCTIONS_BASE = process.env.FUNCTIONS_BASE || 'http://127.0.0.1:5001/demo-dates/asia-south1';
const SR_WEBHOOK_TOKEN = process.env.MOCK_SHIPROCKET_WEBHOOK_TOKEN || 'emulator_shiprocket_token';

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
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const body = req.method === 'POST' ? await readBody(req) : {};
  let m;
  if (p === '/auth/login') return body.email ? json(res, 200, { token: 'mock-shiprocket-token' }) : json(res, 400, { message: 'invalid' });
  if (p === '/simulate/track') {
    const r = await fetch(`${FUNCTIONS_BASE}/shiprocketWebhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': body.token ?? SR_WEBHOOK_TOKEN }, body: JSON.stringify({ awb: body.awb, current_status: body.status, order_id: body.orderNumber, scans: [{ date: '2026-12-03 12:00:00', activity: body.status, location: 'Ludhiana Hub', 'sr-status-label': body.status }] }) });
    return json(res, 200, { webhookStatus: r.status });
  }
  if (req.headers.authorization !== 'Bearer mock-shiprocket-token') return json(res, 401, { message: 'Unauthenticated' });
  if (p === '/courier/serviceability/' || p === '/courier/serviceability') {
    const pin = url.searchParams.get('delivery_postcode');
    if (pin.startsWith('99')) return json(res, 200, { status: 404, data: { available_courier_companies: [] } });
    const local = pin.startsWith('141');
    const couriers = [
      { courier_company_id: 10, courier_name: 'Delhivery Surface', rate: 72, estimated_delivery_days: local ? '2' : '5', etd: 'in 5 days', cod: 1 },
      { courier_company_id: 20, courier_name: 'Xpressbees', rate: 81, estimated_delivery_days: local ? '2' : '4', etd: 'in 4 days', cod: 1 },
      ...(local ? [{ courier_company_id: 30, courier_name: 'Local Same Day', rate: 120, estimated_delivery_days: '1', etd: 'today', cod: 0 }] : []),
    ];
    return json(res, 200, { status: 200, data: { available_courier_companies: couriers, recommended_courier_company_id: couriers[0].courier_company_id } });
  }
  if (p === '/orders/create/adhoc') {
    const o = { order_id: Math.floor(Math.random() * 1e8), shipment_id: Math.floor(Math.random() * 1e8), status: 'NEW', channel_order_id: body.order_id, payment_method: body.payment_method };
    sr.orders.set(String(o.order_id), o); sr.shipments.set(String(o.shipment_id), { ...o, awb: null });
    return json(res, 200, o);
  }
  if (p === '/courier/assign/awb') {
    const s = sr.shipments.get(String(body.shipment_id));
    if (!s) return json(res, 400, { message: 'shipment not found' });
    s.awb = `MOCKAWB${Math.floor(Math.random() * 1e9)}`;
    return json(res, 200, { awb_assign_status: 1, response: { data: { awb_code: s.awb, courier_name: 'Delhivery Surface', courier_company_id: 10 } } });
  }
  if (p === '/courier/generate/label') return json(res, 200, { label_created: 1, label_url: 'http://127.0.0.1:7072/files/label.pdf' });
  if (p === '/manifests/generate') return json(res, 200, { status: 1, manifest_url: 'http://127.0.0.1:7072/files/manifest.pdf' });
  if (p === '/courier/generate/pickup') return json(res, 200, { pickup_status: 1 });
  if ((m = p.match(/^\/courier\/track\/awb\/(.+)$/))) {
    return json(res, 200, { tracking_data: { track_status: 1, shipment_track: [{ current_status: 'IN TRANSIT' }], shipment_track_activities: [{ date: '2026-12-03 10:00:00', activity: 'Shipment picked up', location: 'Ludhiana', 'sr-status-label': 'PICKED UP' }], track_url: `https://shiprocket.co/tracking/${m[1]}` } });
  }
  if (p === '/orders/cancel') return json(res, 200, { status: 200, message: 'Order cancelled' });
  // --- simulator: push a tracking update to our webhook ---
  json(res, 404, { message: `mock: no route ${p}` });
}).listen(7072, '127.0.0.1', () => console.log('mock Shiprocket → http://127.0.0.1:7072'));
