import { Link } from 'react-router';
import { Logo } from './Header';
import { useSite } from '@/context/Settings';
import { IconInstagram, IconFacebook, IconYoutube, IconChevron } from './Icons';
import { CookieSettingsLink } from './ConsentBanner';
import { openChat } from './ChatWidget';

const PAYMENTS = ['Razorpay', 'UPI', 'Cards', 'Net banking', 'Cash on Delivery'];

export function Footer() {
  const { settings } = useSite();
  const cols = [
    { title: 'Shop', links: [['Women', '/shop/women'], ['Men', '/shop/men'], ['Kids', '/shop/kids'], ['New arrivals', '/collections/new'], ['Best sellers', '/collections/bestsellers'], ['Sale', '/collections/sale']] },
    { title: 'Help', links: [['Track your order', '/account/orders'], ['Shipping & delivery', '/help/shipping'], ['Returns & refunds', '/help/returns'], ['Size guide', '/help/size-guide'], ['FAQ', '/help/faq'], ['Contact us', '/help/contact']] },
    { title: 'DATES', links: [['Our story', '/about'], ['My account', '/account'], ['Wishlist', '/account/wishlist'], ['Privacy policy', '/help/privacy'], ['Terms of service', '/help/terms']] },
  ];
  const social = ([['instagram', 'Instagram', IconInstagram], ['facebook', 'Facebook', IconFacebook], ['youtube', 'YouTube', IconYoutube]] as const)
    .filter(([k]) => /^https:\/\//.test(settings.social?.[k] ?? ''));
  const toTop = () => window.scrollTo({ top: 0 });

  return (
    <footer className="relative overflow-hidden bg-ink text-white">
      {/* champagne hairline and a soft emerald glow: the two brand colours from the campaign film */}
      <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-champagne/70 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute -left-40 top-0 h-[420px] w-[620px] rounded-full bg-emerald/25 blur-[120px]" />

      <div className="container-x relative grid gap-14 pb-16 pt-20 lg:grid-cols-[1.3fr_2fr] lg:gap-20">
        <div className="space-y-7">
          <Link to="/" aria-label="DATES home" className="inline-block"><Logo light /></Link>
          <p className="display text-[32px] leading-none text-champagne md:text-[40px]"><em>Feel free.</em></p>
          <p className="max-w-sm text-[14px] leading-relaxed text-white/65">Premium, modern fashion for men, women and kids. Designed in Ludhiana, made for everywhere.</p>
          <div className="space-y-2 text-[13px] text-white/70">
            <p><a className="hover-line hover:text-white" href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a></p>
            <p>{settings.supportPhone}</p>
          </div>
          {/* Only profiles the store has entered in Admin → Content are shown; no placeholder links. */}
          {social.length > 0 && (
            <div className="flex gap-3">
              {social.map(([k, label, Icon]) => (
                <a key={k} href={settings.social[k]} target="_blank" rel="noreferrer noopener" aria-label={`DATES on ${label}`}
                  className="grid h-11 w-11 place-items-center rounded-full border border-white/20 text-white/80 transition-[color,border-color,transform] duration-300 ease-luxe hover:-translate-y-0.5 hover:border-champagne hover:text-champagne">
                  <Icon size={19} />
                </a>
              ))}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
          {cols.map((c) => (
            <div key={c.title}>
              <p className="mb-6 flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.26em] text-champagne">
                <span aria-hidden className="inline-block h-1 w-1 rotate-45 bg-champagne" />{c.title}
              </p>
              <ul className="space-y-3.5 text-[14px] text-white/70">
                {c.links.map(([label, href]) => <li key={href}><Link to={href} className="hover-line hover:text-white">{label}</Link></li>)}
                {c.title === 'Help' && <li><button type="button" onClick={openChat} className="hover-line text-left hover:text-white">Chat with us</button></li>}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="relative border-t border-white/10">
        {/* Right padding keeps the floating help-chat button clear of this row's text. */}
        <div className="container-x flex flex-col gap-5 pb-24 pt-7 text-[12px] text-white/50 sm:pb-7 lg:flex-row lg:items-center lg:justify-between lg:pr-28">
          <p>© {new Date().getFullYear()} DATES. All rights reserved. <CookieSettingsLink className="ml-3 underline underline-offset-4 hover:text-white" /></p>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Payment methods">
            <span className="mr-1">Secure payments by</span>
            {PAYMENTS.map((m) => <span key={m} className="border border-white/15 px-2.5 py-1 text-[11px] tracking-wide text-white/70">{m}</span>)}
          </div>
          <button type="button" onClick={toTop} className="group inline-flex items-center gap-2 self-start text-[11px] font-semibold uppercase tracking-[0.22em] text-white/70 transition-colors hover:text-white lg:self-auto">
            Back to top
            <span className="grid h-8 w-8 place-items-center rounded-full border border-white/25 transition-[transform,border-color] duration-300 ease-luxe group-hover:-translate-y-0.5 group-hover:border-champagne"><IconChevron dir="up" size={14} /></span>
          </button>
        </div>
      </div>
    </footer>
  );
}
