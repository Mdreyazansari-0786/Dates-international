import { db, cfg, EMAIL_API_KEY, EMAIL_FROM, EMAIL_PROVIDER, SITE_URL, logger } from './core';
import { formatINR, ORDER_STATUS_LABEL, type Order } from '../../../../shared';

export type Channel = 'email' | 'sms' | 'whatsapp';

export interface OutboundMessage {
  to: string;
  subject: string;
  html: string;
  template: string;
  userId?: string | null;
  orderId?: string | null;
  dedupeKey?: string; // prevents sending the same message twice
  /** Marketing email only: one-click unsubscribe link (also sent as the List-Unsubscribe header). */
  unsubscribeUrl?: string;
}

interface ProviderResult {
  status: 'sent' | 'failed' | 'skipped';
  providerMessageId?: string;
  error?: string;
}

// Provider abstraction: add SMS / WhatsApp providers by implementing this interface.
interface MessageProvider {
  channel: Channel;
  send(msg: OutboundMessage): Promise<ProviderResult>;
}

const resend: MessageProvider = {
  channel: 'email',
  async send(msg) {
    const key = cfg(EMAIL_API_KEY);
    if (!key) return { status: 'skipped', error: 'EMAIL_API_KEY is not configured' };
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: cfg(EMAIL_FROM), to: [msg.to], subject: msg.subject, html: msg.html,
        ...(msg.unsubscribeUrl ? { headers: { 'List-Unsubscribe': `<${msg.unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    // Only a 2xx with an id from the provider counts as "sent" (accepted by the provider).
    if (res.ok && body.id) return { status: 'sent', providerMessageId: body.id };
    return { status: 'failed', error: body.message || `HTTP ${res.status}` };
  },
};

// Development provider: records the message but never claims it was delivered.
const logOnly: MessageProvider = {
  channel: 'email',
  async send(msg) {
    logger.info('[email:log] not sent (EMAIL_PROVIDER=log)', { to: msg.to, subject: msg.subject });
    return { status: 'skipped', error: 'EMAIL_PROVIDER=log (development): message recorded, not sent' };
  },
};

function provider(): MessageProvider {
  return cfg(EMAIL_PROVIDER) === 'resend' ? resend : logOnly;
}

export async function sendMessage(msg: OutboundMessage): Promise<ProviderResult> {
  const col = db.collection('notifications');
  const ref = msg.dedupeKey ? col.doc(msg.dedupeKey.replace(/[\/]/g, '_')) : col.doc();
  if (msg.dedupeKey) {
    const created = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (s.exists) return false;
      tx.set(ref, { ...base(msg), status: 'queued' });
      return true;
    });
    if (!created) return { status: 'skipped', error: 'duplicate' };
  } else {
    await ref.set({ ...base(msg), status: 'queued' });
  }
  let result: ProviderResult;
  try {
    result = await provider().send(msg);
  } catch (e) {
    result = { status: 'failed', error: (e as Error).message };
  }
  await ref.update({ status: result.status, providerMessageId: result.providerMessageId ?? null, error: result.error ?? null, updatedAt: Date.now() });
  return result;
}

function base(msg: OutboundMessage) {
  return {
    channel: 'email',
    to: msg.to,
    subject: msg.subject,
    template: msg.template,
    userId: msg.userId ?? null,
    orderId: msg.orderId ?? null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

// ---------- templates ----------
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Make an image or link absolute for email clients (site paths get the site URL; Storage URLs are already absolute). */
export const absUrl = (u: string) => (/^https?:\/\//.test(u) ? u : `${cfg(SITE_URL)}${u.startsWith('/') ? '' : '/'}${u}`);

export function layout(title: string, inner: string) {
  const site = cfg(SITE_URL);
  return `<!doctype html><html><body style="margin:0;background:#f4f2ee;font-family:Helvetica,Arial,sans-serif;color:#111">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
  <table width="560" cellpadding="0" cellspacing="0" style="background:#fff;max-width:560px">
  <tr><td style="background:#0b0b0b;padding:22px 32px;text-align:center"><img src="${site}/brand/dates-badge-128.png" width="56" height="56" alt="DATES" style="vertical-align:middle"/>
  <div style="color:#d8c3a0;letter-spacing:6px;font-size:13px;margin-top:8px">DATES</div></td></tr>
  <tr><td style="padding:32px"><h1 style="font-weight:400;font-size:24px;margin:0 0 16px">${esc(title)}</h1>${inner}</td></tr>
  <tr><td style="padding:20px 32px;border-top:1px solid #eee;font-size:11px;color:#777">DATES · Ludhiana, Punjab, India · <a href="${site}" style="color:#777">${site.replace(/^https?:\/\//, '')}</a></td></tr>
  </table></td></tr></table></body></html>`;
}

export function orderSummaryHtml(order: Order) {
  const site = cfg(SITE_URL);
  const rows = order.items
    .map((i) => `<tr><td style="padding:6px 0;font-size:13px">${esc(i.name)} <span style="color:#777">· ${esc(i.colour)} / ${esc(i.size)} × ${i.qty}</span></td><td align="right" style="font-size:13px">${formatINR(i.lineTotal)}</td></tr>`)
    .join('');
  const p = order.pricing;
  return `<table width="100%" style="border-top:1px solid #eee;margin-top:12px">${rows}
    <tr><td style="padding-top:10px;font-size:13px;color:#777">Subtotal</td><td align="right" style="padding-top:10px;font-size:13px">${formatINR(p.subtotal)}</td></tr>
    ${p.discount ? `<tr><td style="font-size:13px;color:#777">Discount</td><td align="right" style="font-size:13px">−${formatINR(p.discount)}</td></tr>` : ''}
    <tr><td style="font-size:13px;color:#777">Shipping</td><td align="right" style="font-size:13px">${p.shipping ? formatINR(p.shipping) : 'Free'}</td></tr>
    ${p.codFee ? `<tr><td style="font-size:13px;color:#777">COD fee</td><td align="right" style="font-size:13px">${formatINR(p.codFee)}</td></tr>` : ''}
    <tr><td style="padding-top:8px;font-size:15px"><b>Total</b></td><td align="right" style="padding-top:8px;font-size:15px"><b>${formatINR(p.total)}</b></td></tr></table>
    <p style="margin-top:24px"><a href="${site}/account/orders/${order.id}" style="background:#0b0b0b;color:#fff;padding:12px 22px;text-decoration:none;font-size:13px;letter-spacing:1px">VIEW ORDER</a></p>`;
}

const STATUS_COPY: Partial<Record<Order['status'], [string, string]>> = {
  payment_confirmed: ['Your order is confirmed', 'Thank you — we have received your payment and your order is confirmed.'],
  cod_confirmed: ['Your order is confirmed', 'Thank you — your Cash on Delivery order is confirmed. Please keep the exact amount ready at delivery.'],
  payment_failed: ['Payment unsuccessful', 'We could not confirm your payment, so the order was not placed and any reserved items were released. If money was debited, it will be refunded automatically by your bank or Razorpay.'],
  packed: ['Your order is packed', 'Your pieces are packed and ready to hand over to our courier partner.'],
  shipped: ['Your order has shipped', 'Your order is on its way.'],
  out_for_delivery: ['Out for delivery', 'Your order is out for delivery today.'],
  delivered: ['Delivered', 'Your order has been delivered. We hope you love it.'],
  cancelled: ['Your order was cancelled', 'Your order has been cancelled. If you paid online, any refund due will be processed to your original payment method.'],
  return_requested: ['Return request received', 'We have received your return request and will review it shortly.'],
  return_approved: ['Return approved', 'Your return is approved. We will email you the courier pickup details shortly.'],
  return_picked_up: ['Return picked up', 'Your return has been picked up. We will refund you once it reaches us and passes inspection.'],
  // Refunds get their own email with the amount (see onRefundWritten), including partial refunds that do not change the order status.
  rto: ['Delivery unsuccessful', 'The courier could not deliver your order and it is being returned to us. Our team will contact you.'],
};

export function statusEmail(order: Order) {
  const copy = STATUS_COPY[order.status];
  if (!copy) return null;
  const [subject, line] = copy;
  const tracking = order.shipment?.awb
    ? `<p style="font-size:13px">Courier: ${esc(order.shipment.courierName || '')} · AWB <b>${esc(order.shipment.awb)}</b>${order.shipment.trackingUrl && /^https:\/\//.test(order.shipment.trackingUrl) ? ` · <a href="${esc(order.shipment.trackingUrl)}">Track</a>` : ''}</p>`
    : '';
  return {
    subject: `${subject} · ${order.orderNumber}`,
    html: layout(subject, `<p style="font-size:14px;line-height:1.6">${line}</p><p style="font-size:13px;color:#777">Order ${order.orderNumber} · ${ORDER_STATUS_LABEL[order.status]}</p>${tracking}${orderSummaryHtml(order)}`),
  };
}

/** One-click unsubscribe link for marketing email. The token maps to the user only on the server. */
export async function unsubscribeUrl(uid: string) {
  const existing = await db.collection('unsubscribeTokens').where('uid', '==', uid).limit(1).get();
  let token = existing.docs[0]?.id;
  if (!token) {
    token = (await import('node:crypto')).randomBytes(24).toString('base64url');
    await db.collection('unsubscribeTokens').doc(token).set({ uid, createdAt: Date.now() });
  }
  return `${cfg(SITE_URL)}/unsubscribe?t=${token}`;
}
