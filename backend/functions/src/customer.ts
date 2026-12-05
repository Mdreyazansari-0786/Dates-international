import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { REGION, EMAIL_SECRETS, ADMIN_ALERT_EMAIL, db, parse, rateLimit, clientKey, requireAuth, getSettings, SITE_URL, cfg, logger } from './lib/core';
import { sendMessage, layout, esc } from './lib/email';
import { EMAIL_RE, ORDER_STATUS_LABEL, formatINR, effectivePrice, type Order, type Product, type ProductVariant } from '../../../shared';

/** Create the customer profile document on first sign-in and send a welcome email once. */
export const ensureProfile = onCall({ region: REGION, secrets: EMAIL_SECRETS }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`profile_${auth.uid}`, 10, 60);
  const d = parse(z.object({
    // nullish: the callable SDK sends undefined fields as null (e.g. Google or phone sign-in with no pending signup name)
    name: z.string().trim().max(80).nullish(),
    marketingConsent: z.boolean().nullish(),
  }), req.data ?? {});
  const ref = db.collection('users').doc(auth.uid);
  const email = (auth.token.email as string | undefined) ?? null;
  const created = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.exists) return false;
    tx.set(ref, {
      name: d.name || (auth.token.name as string | undefined) || '',
      email,
      phone: (auth.token.phone_number as string | undefined) ?? null,
      addresses: [],
      marketingConsent: d.marketingConsent ?? false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return true;
  });
  if (created && email) {
    const site = cfg(SITE_URL);
    await sendMessage({
      to: email, userId: auth.uid, template: 'welcome', dedupeKey: `welcome_${auth.uid}`,
      subject: 'Welcome to DATES',
      html: layout('Welcome to DATES', `<p style="font-size:14px;line-height:1.6">Your account is ready. Save addresses, track orders and keep a wishlist of the pieces you love.</p><p><a href="${site}/shop/women" style="color:#111">Explore the collection →</a></p>`),
    });
  }
  return { created };
});

export const subscribeNewsletter = onCall({ region: REGION }, async (req) => {
  await rateLimit(`news_${clientKey(req)}`, 5, 3600);
  const { email, consent } = parse(z.object({ email: z.string().trim().toLowerCase().regex(EMAIL_RE), consent: z.literal(true) }), req.data);
  const id = createHash('sha256').update(email).digest('hex').slice(0, 32);
  await db.collection('newsletter').doc(id).set({ email, consent, source: 'footer', uid: req.auth?.uid ?? null, createdAt: Date.now() }, { merge: true });
  return { ok: true };
});

/** Reviews are moderated; "verified purchase" only when the reviewer has a delivered order containing the product. */
export const submitReview = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  await rateLimit(`review_${auth.uid}`, 10, 3600);
  const d = parse(z.object({
    productId: z.string().min(1).max(120),
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().min(2).max(80),
    body: z.string().trim().min(10).max(2000),
  }), req.data);
  const product = await db.collection('products').doc(d.productId).get();
  if (!product.exists) throw new HttpsError('not-found', 'Product not found.');
  const ref = db.collection('reviews').doc(`${d.productId}_${auth.uid}`);
  if ((await ref.get()).exists) throw new HttpsError('already-exists', 'You have already reviewed this product.');
  const orders = await db.collection('orders').where('userId', '==', auth.uid).where('status', 'in', ['delivered', 'return_requested', 'return_approved', 'return_picked_up', 'refund_initiated', 'refunded']).get();
  const verified = orders.docs.some((o) => (o.data() as Order).items.some((i) => i.productId === d.productId));
  const profile = await db.collection('users').doc(auth.uid).get();
  const name = ((profile.data()?.name as string) || (auth.token.name as string) || 'DATES customer').split(' ')[0];
  await ref.set({ ...d, userId: auth.uid, userName: name, verifiedPurchase: verified, status: 'pending', createdAt: Date.now() });
  return { ok: true, verifiedPurchase: verified, status: 'pending' };
});

export const contactSupport = onCall({ region: REGION, secrets: EMAIL_SECRETS }, async (req) => {
  await rateLimit(`support_${clientKey(req)}`, 5, 3600);
  const d = parse(z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().regex(EMAIL_RE),
    orderNumber: z.string().trim().max(40).nullish(),
    message: z.string().trim().min(5).max(3000),
    transcript: z.array(z.object({ from: z.enum(['user', 'bot']), text: z.string().max(2000) })).max(40).nullish(),
  }), req.data);
  const ref = await db.collection('supportTickets').add({ ...d, uid: req.auth?.uid ?? null, status: 'open', createdAt: Date.now() });
  const ref6 = ref.id.slice(0, 6).toUpperCase();
  const quoted = `<blockquote style="border-left:3px solid #ddd;margin:12px 0;padding:4px 12px;font-size:13px;color:#555;white-space:pre-wrap">${esc(d.message)}</blockquote>`;
  // Tell the team (so tickets are not only found by opening the inbox) and confirm receipt to the customer.
  const team = cfg(ADMIN_ALERT_EMAIL);
  const mails = [
    sendMessage({
      to: d.email, userId: req.auth?.uid ?? null, template: 'support_received', dedupeKey: `support_ack_${ref.id}`,
      subject: `We have your message · ref ${ref6}`,
      html: layout('We have your message', `<p style="font-size:14px;line-height:1.6">Hi ${esc(d.name.split(' ')[0])}, thanks for writing to DATES. Our team replies by email, usually within one working day.</p>${quoted}<p style="font-size:12px;color:#777">Reference ${ref6}${d.orderNumber ? ` · Order ${esc(d.orderNumber)}` : ''}</p>`),
    }),
    ...(team ? [sendMessage({
      to: team, template: 'admin_support', dedupeKey: `support_team_${ref.id}`,
      subject: `Support: ${d.name}${d.orderNumber ? ` · ${d.orderNumber}` : ''} · ref ${ref6}`,
      html: layout('New support message', `<p style="font-size:14px">${esc(d.name)} · ${esc(d.email)}${d.orderNumber ? ` · Order ${esc(d.orderNumber)}` : ''}</p>${quoted}${d.transcript?.length ? '<p style="font-size:12px;color:#777">Includes a chat transcript.</p>' : ''}<p><a href="${cfg(SITE_URL)}/admin/support">Open the support inbox →</a></p>`),
    })] : []),
  ];
  await Promise.all(mails.map((m) => m.catch((e) => logger.warn('support email failed', e))));
  return { ok: true, ticketId: ref.id, reference: ref6 };
});

// ---------------- support chatbot ----------------
type Reply = { text: string; products?: { slug: string; name: string; price: number; image: string; sizes: string[] }[]; orders?: { id: string; orderNumber: string; status: string; label: string }[]; actions?: { label: string; value: string }[] };

const has = (t: string, ...words: string[]) => words.some((w) => t.includes(w));

export const supportChat = onCall({ region: REGION }, async (req): Promise<Reply> => {
  await rateLimit(`chat_${clientKey(req)}`, 40, 600);
  const { message } = parse(z.object({ message: z.string().trim().min(1).max(500) }), req.data);
  const t = message.toLowerCase();
  const settings = await getSettings();

  // 1) order tracking — only ever the signed-in customer's own orders
  const orderNo = message.toUpperCase().match(/DT\d{6}-[A-Z0-9]{5}/)?.[0];
  if (orderNo || has(t, 'track', 'where is my order', 'order status', 'my order', 'delivery status')) {
    if (!req.auth) return { text: 'Please sign in so I can look up your orders securely. For privacy I can only show orders on your own account.', actions: [{ label: 'Sign in', value: '/login' }] };
    let q = db.collection('orders').where('userId', '==', req.auth.uid);
    if (orderNo) q = q.where('orderNumber', '==', orderNo);
    const snap = await q.orderBy('createdAt', 'desc').limit(3).get();
    if (snap.empty) return { text: orderNo ? `I could not find order ${orderNo} on your account.` : 'I could not find any orders on your account yet.' };
    const orders = snap.docs.map((d) => {
      const o = d.data() as Order;
      return { id: d.id, orderNumber: o.orderNumber, status: o.status, label: `${ORDER_STATUS_LABEL[o.status]}${o.shipment?.awb ? ` · AWB ${o.shipment.awb}` : ''}` };
    });
    return { text: orders.length === 1 ? `Order ${orders[0].orderNumber}: ${orders[0].label}.` : 'Here are your most recent orders:', orders };
  }
  if (has(t, 'return', 'exchange')) {
    return { text: `You can return unworn items with tags within ${settings.returnWindowDays} days of delivery. Go to Account → Orders, open the order and choose "Request return". We arrange the pickup, and the refund goes to your original payment method once the items reach us (COD refunds are paid by bank transfer or UPI).`, actions: [{ label: 'My orders', value: '/account/orders' }, { label: 'Returns policy', value: '/help/returns' }] };
  }
  if (has(t, 'refund')) {
    return { text: 'Refunds start once a cancellation is confirmed or a return reaches our warehouse. Online payments go back to the original method, usually in 5–7 working days. COD orders are refunded by bank transfer or UPI.', actions: [{ label: 'Refund policy', value: '/help/returns' }] };
  }
  if (has(t, 'shipping', 'delivery', 'deliver', 'courier', 'same day', 'next day', 'cod', 'cash on delivery')) {
    return { text: `We ship from Ludhiana, Punjab. Standard delivery is free above ${formatINR(settings.freeShippingThreshold)} (otherwise ${formatINR(settings.standardShipping)}) and usually takes 3–7 working days. Express (${formatINR(settings.expressShipping)}) appears at checkout only when a courier can deliver to your PIN code the same or next day. Cash on Delivery is available up to ${formatINR(settings.codMaxOrderValue)}, with a ${formatINR(settings.codFee)} handling fee.`, actions: [{ label: 'Shipping info', value: '/help/shipping' }] };
  }
  if (has(t, 'size', 'fit', 'measurement')) {
    const sizeOnly = !has(t, 'available', 'stock', 'in ');
    if (sizeOnly) return { text: 'Our apparel runs true to size with a relaxed fit. If you are between sizes, size down for a closer fit. Every product page has a size guide with chest, waist and length measurements.', actions: [{ label: 'Size guide', value: '/help/size-guide' }] };
  }
  if (has(t, 'human', 'agent', 'person', 'call', 'contact', 'complain', 'talk to')) {
    return { text: `I'll connect you with our team. Leave a message and we'll reply by email, usually within one working day. You can also reach us at ${settings.supportEmail}.`, actions: [{ label: 'Contact support', value: 'contact' }] };
  }

  // 2) product search with live size/colour availability
  const tokens = t.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['the', 'for', 'and', 'have', 'you', 'any', 'show', 'with', 'what', 'available', 'size', 'colour', 'color', 'stock', 'need', 'want', 'looking'].includes(w));
  const synonyms: Record<string, string> = { tee: 't-shirts', tees: 't-shirts', tshirt: 't-shirts', tshirts: 't-shirts', jean: 'jeans', denim: 'jeans', hoodie: 'hoodies', sweatshirt: 'sweatshirts', jacket: 'jackets', shirt: 'shirts', dress: 'dresses', cap: 'caps', trouser: 'trousers', pants: 'trousers', skirt: 'bottomwear', top: 'tops', woman: 'women', womens: 'women', man: 'men', mens: 'men', kid: 'kids', children: 'kids' };
  const terms = [...new Set(tokens.map((w) => synonyms[w] ?? w))].slice(0, 10);
  if (terms.length) {
    const snap = await db.collection('products').where('published', '==', true).where('tags', 'array-contains-any', terms).limit(30).get();
    const scored = snap.docs.map((d) => ({ p: { id: d.id, ...(d.data() as Omit<Product, 'id'>) } as Product }))
      .map(({ p }) => ({ p, score: terms.filter((x) => p.tags.includes(x) || p.name.toLowerCase().includes(x)).length }))
      .sort((a, b) => b.score - a.score).slice(0, 3);
    if (scored.length) {
      const products = await Promise.all(scored.map(async ({ p }) => {
        const vs = await db.collection('productVariants').where('productId', '==', p.id).get();
        const inStock = vs.docs.map((v) => v.data() as ProductVariant).filter((v) => v.stock > 0 && v.active);
        const colourWanted = p.colours.find((c) => t.includes(c.name.toLowerCase()));
        const sizes = [...new Set(inStock.filter((v) => !colourWanted || v.colour === colourWanted.name).map((v) => v.size))];
        return { slug: p.slug, name: p.name, price: effectivePrice(p), image: p.images[0]?.url ?? '', sizes };
      }));
      const lines = products.map((p) => `${p.name} — ${formatINR(p.price)} · ${p.sizes.length ? `in stock: ${p.sizes.join(', ')}` : 'currently sold out'}`);
      return { text: `Here's what I found:\n${lines.join('\n')}`, products };
    }
  }
  return {
    text: 'I can help with order tracking, sizes and stock, shipping, returns and refunds. What would you like to know?',
    actions: [{ label: 'Track my order', value: 'Track my order' }, { label: 'Shipping & COD', value: 'Shipping and COD' }, { label: 'Returns', value: 'How do returns work?' }, { label: 'Talk to a human', value: 'Talk to a human' }],
  };
});

/**
 * One-click unsubscribe from marketing email (abandoned-cart reminders and newsletters). GET shows a confirmation
 * page; POST (the List-Unsubscribe-Post one-click standard, or the page's button) turns marketing consent off.
 */
export const unsubscribe = onRequest({ region: REGION }, async (req, res) => {
  const token = String(req.query.t ?? '').slice(0, 64);
  const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · DATES</title></head><body style="font-family:Helvetica,Arial,sans-serif;max-width:480px;margin:80px auto;padding:0 20px;color:#111"><p style="letter-spacing:6px;font-size:13px">DATES</p><h1 style="font-weight:400">${title}</h1>${body}<p><a href="/" style="color:#111">Back to the shop</a></p></body></html>`;
  const tok = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await db.collection('unsubscribeTokens').doc(token).get() : null;
  if (!tok?.exists) { res.status(404).send(page('Link not recognised', '<p>This unsubscribe link is invalid or has expired. You can change email preferences in your account.</p>')); return; }
  if (req.method === 'POST') {
    const uid = tok.data()!.uid as string;
    const user = await db.collection('users').doc(uid).get();
    await db.collection('users').doc(uid).set({ marketingConsent: false, updatedAt: Date.now() }, { merge: true });
    const email = user.data()?.email as string | undefined;
    if (email) {
      const id = createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 32);
      const n = await db.collection('newsletter').doc(id).get();
      if (n.exists) await n.ref.update({ consent: false, unsubscribedAt: Date.now() });
    }
    res.status(200).send(page('You are unsubscribed', '<p>You will no longer receive marketing emails from DATES. Order and delivery updates will still be sent.</p>'));
    return;
  }
  res.status(200).send(page('Unsubscribe from DATES emails?', `<form method="post"><p>You will stop receiving marketing emails such as bag reminders. Order and delivery updates are not affected.</p><button style="background:#111;color:#fff;border:0;padding:12px 22px;font-size:13px;letter-spacing:1px;cursor:pointer">UNSUBSCRIBE</button></form>`));
});
