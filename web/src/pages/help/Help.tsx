import { useState } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { EMAIL_RE } from '@shared';
import { Seo } from '@/components/Seo';
import { SizeGuide } from '@/components/SizeGuide';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/context/Auth';
import { useSite } from '@/context/Settings';
import { cx } from '@/lib/util';
import NotFound from '../NotFound';

const PAGES: Record<string, { title: string; description: string }> = {
  shipping: { title: 'Shipping & delivery', description: 'Delivery times, charges and same-day options for DATES orders.' },
  returns: { title: 'Returns & refunds', description: 'How to return an item and when you will receive your refund.' },
  'size-guide': { title: 'Size guide', description: 'Measurements for DATES men, women and kids sizes.' },
  faq: { title: 'Frequently asked questions', description: 'Answers to common questions about orders, payments and delivery.' },
  contact: { title: 'Contact us', description: 'Get in touch with DATES customer care.' },
  privacy: { title: 'Privacy policy', description: 'How DATES collects, uses and protects your personal data.' },
  terms: { title: 'Terms of service', description: 'Terms that apply when you shop with DATES.' },
};

export default function Help() {
  const { page = '' } = useParams();
  const meta = PAGES[page];
  if (!meta) return <NotFound />;
  return (
    <div className="container-x grid gap-10 py-12 md:py-16 lg:grid-cols-[220px_1fr]">
      <Seo title={meta.title} description={meta.description} path={`/help/${page}`} />
      <nav aria-label="Help" className="hide-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:px-0">
        <p className="eyebrow mb-4 hidden lg:block">Help</p>
        {Object.entries(PAGES).map(([k, v]) => <NavLink key={k} to={`/help/${k}`} className={({ isActive }) => cx('shrink-0 px-3 py-2 text-[14px] lg:px-0', isActive ? 'font-semibold' : 'text-smoke hover:text-ink')}>{v.title}</NavLink>)}
      </nav>
      <article className="max-w-3xl">
        <h1 className="display mb-8 text-4xl md:text-5xl">{meta.title}</h1>
        <div className="prose-dates space-y-5 text-[15px] leading-relaxed text-neutral-700">{CONTENT[page]?.()}</div>
      </article>
      <style>{`.prose-dates h2{font-family:var(--font-display);font-size:1.6rem;color:var(--color-ink);margin-top:2.2rem}.prose-dates ul{list-style:disc;padding-left:1.25rem}.prose-dates li{margin:.35rem 0}.prose-dates a{text-decoration:underline;text-underline-offset:4px}`}</style>
    </div>
  );
}

function Shipping() {
  const { settings } = useSite();
  return (<>
    <p>Every order is packed at our warehouse in Ludhiana, Punjab (PIN 141008), usually within one working day.</p>
    <h2>Delivery options</h2>
    <ul>
      <li><strong>Standard:</strong> 3–7 working days across India. ₹{settings.standardShipping / 100} — free on orders over ₹{(settings.freeShippingThreshold / 100).toLocaleString('en-IN')}.</li>
      <li><strong>Express (same/next day):</strong> ₹{settings.expressShipping / 100}. Offered at checkout only when a courier partner confirms same- or next-day service for your PIN code, parcel weight and payment type — this is most often available within Ludhiana and nearby cities.</li>
    </ul>
    <h2>Cash on Delivery</h2>
    <p>COD is available on orders up to ₹{(settings.codMaxOrderValue / 100).toLocaleString('en-IN')} where our courier partners accept cash. A ₹{settings.codFee / 100} handling fee applies.</p>
    <h2>Tracking</h2>
    <p>Once your order ships we email you the courier name and AWB number. You can follow every scan from <Link to="/account/orders">My orders</Link>.</p>
    <h2>Failed deliveries</h2>
    <p>If the courier cannot reach you after its attempts, the parcel returns to us (Return to Origin). Prepaid orders are then refunded in full; for repeated COD refusals we may restrict COD on future orders.</p>
  </>);
}
function Returns() {
  const { settings } = useSite();
  return (<>
    <p>Changed your mind? You can return unworn, unwashed items with tags attached within <strong>{settings.returnWindowDays} days of delivery</strong>.</p>
    <h2>How to return</h2>
    <ul><li>Go to <Link to="/account/orders">My orders</Link>, open the order and choose <em>Request return</em>.</li><li>Select the items and a reason. We confirm by email and arrange a courier pickup.</li><li>Pack the items securely in the original packaging if possible.</li></ul>
    <h2>Refunds</h2>
    <ul><li>Refunds are processed once the items reach our warehouse and pass a quality check.</li><li>Online payments are refunded to the original payment method via Razorpay — banks usually take 5–7 working days to show it.</li><li>COD orders are refunded by bank transfer or UPI; our team will contact you for details.</li><li>Shipping and COD fees are non-refundable unless the item was damaged, defective or incorrect.</li></ul>
    <h2>Cancellations</h2>
    <p>You can cancel from your order page any time before it is packed. Prepaid cancellations are refunded automatically.</p>
    <h2>Damaged or wrong item?</h2>
    <p>Contact us within 48 hours of delivery with photos and we will make it right at no cost.</p>
  </>);
}
function Faq() {
  const qs: [string, string][] = [
    ['Which payment methods do you accept?', 'UPI, debit and credit cards, net banking and popular wallets through Razorpay, plus Cash on Delivery on eligible orders.'],
    ['Is it safe to pay online?', 'Yes. Payments are processed by Razorpay; we never see or store your card details. Every payment is verified on our server before your order is confirmed.'],
    ['Can I change my order after placing it?', 'We cannot edit an order once placed, but you can cancel it from your order page before it is packed and place a new one.'],
    ['How do I know my size?', 'Each product page has a size guide with measurements. Our fits are relaxed; if you are between sizes, size down for a closer fit.'],
    ['Do you ship outside India?', 'Not yet — we currently deliver within India only.'],
    ['Where is DATES based?', 'Our studio and warehouse are in Ludhiana, Punjab.'],
  ];
  return <div className="divide-y divide-line border-y border-line">{qs.map(([q, a]) => <details key={q} className="group py-4"><summary className="cursor-pointer list-none font-medium text-ink">{q}</summary><p className="mt-3">{a}</p></details>)}</div>;
}
function Contact() {
  const { settings } = useSite();
  const { user, profile } = useAuth();
  const [f, setF] = useState({ name: profile?.name ?? '', email: user?.email ?? '', orderNumber: '', message: '' });
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [ref, setRef] = useState('');
  const [err, setErr] = useState('');
  if (state === 'done') return <p className="bg-bone p-6">Thank you, we have received your message (reference <strong>{ref}</strong>) and will reply by email within one working day. A confirmation has been sent to {f.email}.</p>;
  return (<>
    <p>Email <a href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a> or call {settings.supportPhone} (Mon–Sat, 10am–7pm IST). Or send us a message:</p>
    <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault(); setErr('');
      if (f.name.trim().length < 2 || !EMAIL_RE.test(f.email.trim()) || f.message.trim().length < 5) return setErr('Please fill in your name, a valid email and your message.');
      setState('busy');
      try { const r = await api.contactSupport({ name: f.name.trim(), email: f.email.trim(), orderNumber: f.orderNumber.trim() || undefined, message: f.message.trim() }); setRef(r.reference); setState('done'); }
      catch (e2) { setErr(errorMessage(e2)); setState('idle'); }
    }}>
      <div><label className="label" htmlFor="ct-name">Name</label><input id="ct-name" className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div><label className="label" htmlFor="ct-email">Email</label><input id="ct-email" type="email" className="field" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="ct-order">Order number (optional)</label><input id="ct-order" className="field" value={f.orderNumber} onChange={(e) => setF({ ...f, orderNumber: e.target.value })} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="ct-msg">Message</label><textarea id="ct-msg" rows={5} className="field-area" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} maxLength={3000} /></div>
      {err && <p role="alert" className="text-[13px] text-sale sm:col-span-2">{err}</p>}
      <div><button className="btn-dark" disabled={state === 'busy'} aria-busy={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Send message'}</button></div>
    </form>
  </>);
}
function Privacy() {
  return (<>
    <p><em>This policy is a starting template and must be reviewed by the business and its legal adviser before launch.</em></p>
    <h2>What we collect</h2><ul><li>Account details: name, email, mobile number and saved addresses.</li><li>Order details: items, delivery address, payment status (we never receive or store card numbers — payments are handled by Razorpay).</li><li>Technical data needed to run the site securely.</li></ul>
    <h2>How we use it</h2><ul><li>To process, deliver and support your orders (shared with our courier partners via Shiprocket only as needed for delivery).</li><li>To send order and delivery updates.</li><li>To send marketing emails and bag reminders <strong>only if you opt in</strong>. You can opt out from your profile or any email.</li></ul>
    <h2>Cookies and analytics</h2><p>The site stores your bag, wishlist and sign-in on your device so they work. If you allow it, we also use <strong>Google Analytics</strong> cookies to understand which pages and products are viewed and how checkout performs (no advertising cookies, IP addresses anonymised). Analytics loads only after you choose “Allow analytics”, and you can change your choice any time with “Cookie settings” at the bottom of every page.</p>
    <h2>Your choices</h2><p>You can view and update your details in your account, and ask us to export or delete your data by contacting customer care.</p>
    <h2>Security</h2><p>Data is stored in Google Firebase with access rules that let you see only your own orders and details.</p>
  </>);
}
function Terms() {
  return (<>
    <p><em>This is a starting template and must be reviewed by the business and its legal adviser before launch.</em></p>
    <h2>Orders</h2><p>An order is accepted once payment is verified (prepaid) or confirmed (COD). Prices are in Indian Rupees and include GST. We may cancel orders affected by pricing errors or stock issues and refund any payment in full.</p>
    <h2>Payments</h2><p>Online payments are processed by Razorpay. COD is offered at our discretion on eligible orders.</p>
    <h2>Delivery, returns and refunds</h2><p>See <Link to="/help/shipping">Shipping</Link> and <Link to="/help/returns">Returns</Link>.</p>
    <h2>Contact</h2><p>DATES, Ludhiana, Punjab 141008, India.</p>
  </>);
}

const CONTENT: Record<string, () => React.ReactNode> = {
  shipping: () => <Shipping />, returns: () => <Returns />, 'size-guide': () => <SizeGuide />, faq: () => <Faq />, contact: () => <Contact />, privacy: () => <Privacy />, terms: () => <Terms />,
};
